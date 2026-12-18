import { app, BrowserWindow, dialog, globalShortcut, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import os from 'node:os'
import { inputs, type Output, type DesktopEvent } from '../shared/bridge'
import { ask } from '../shared/models'
import { Processes, Storage } from './local'
import { Surfaces } from './browser'
import { nativeWindows } from './windows'
import type { z } from 'zod'
const index = pathToFileURL(join(__dirname, '../dist/index.html')).href
const jobs = new Processes(),
  requests = new Map<string, AbortController>()
const icon = join(__dirname, '../dist/icon.png')
async function start() {
  const db = new Storage(join(app.getPath('userData'), 'interlay.sqlite'))
  const win = new BrowserWindow({
    title: 'Interlay',
    icon,
    width: 1470,
    height: 950,
    minWidth: 740,
    minHeight: 540,
    backgroundColor: '#101015',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
    },
  })
  const emit = (e: DesktopEvent) => {
    if (!win.isDestroyed()) win.webContents.send('event', e)
  }
  const surfaces = new Surfaces(win, emit)
  const trusted = win.webContents
  trusted.setWindowOpenHandler(() => ({ action: 'deny' }))
  trusted.on('will-navigate', (e) => e.preventDefault())
  trusted.on('will-attach-webview', (e) => e.preventDefault())
  const policy =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src blob:; frame-src blob:; object-src 'none'; connect-src 'self'; base-uri 'none'; form-action 'none'"
  trusted.session.webRequest.onHeadersReceived((details, callback) =>
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [policy] } }),
  )
  trusted.session.setPermissionCheckHandler((wc, permission) => wc === trusted && permission === 'media')
  trusted.session.setPermissionRequestHandler((wc, permission, cb, details) => {
    if (
      wc !== trusted ||
      permission !== 'media' ||
      !('mediaTypes' in details) ||
      details.mediaTypes?.includes('video')
    )
      return cb(false)
    void approve(
      'Use your microphone for transcription?',
      'Recording stops when you finish or cancel.',
    ).then(cb)
  })
  async function approve(message: string, detail: string) {
    const result = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Cancel', 'Allow once'],
      defaultId: 0,
      cancelId: 0,
      message,
      detail,
      noLink: true,
    })
    return result.response === 1
  }
  async function requireApproval(message: string, detail: string) {
    if (!(await approve(message, detail))) throw Error('Permission declined.')
  }
  type Services = { [K in keyof typeof inputs]: (a: z.output<(typeof inputs)[K]>) => Promise<Output[K]> }
  let readyToClose = false
  let requested = false
  win.on('close', (event) => {
    if (readyToClose || trusted.isCrashed()) return
    event.preventDefault()
    if (requested) return
    requested = true
    emit({ type: 'closing' })
    setTimeout(async () => {
      if (win.isDestroyed() || readyToClose) return
      requested = false
      if (
        await approve(
          'Close without saving?',
          'Interlay could not confirm that all changes were stored.',
        )
      ) {
        readyToClose = true
        win.close()
      }
    }, 3500).unref()
  })
  const actions: Services = {
    closed: async () => {
      if (requested) {
        readyToClose = true
        setImmediate(() => win.close())
      }
    },
    load: async () => db.load(),
    save: async (s) => db.save(s),
    choose: async () => {
      const chosen = await dialog.showOpenDialog(win, {
        title: 'Allow Interlay to read this folder',
        properties: ['openDirectory'],
      })
      return chosen.canceled ? null : db.grant(chosen.filePaths[0])
    },
    revoke: async (a) => db.revoke(a.token),
    forget: async (a) => surfaces.forget(a.space),
    list: (a) => db.list(a.token, a.path),
    read: (a) => db.file(a.token, a.path),
    write: async (a) => {
      const file = await db.path(a.token, a.path)
      await requireApproval('Replace this file?', file)
      return (await db.file(a.token, a.path, a)).revision
    },
    git: (a) => db.git(a.token),
    start: async (a) => {
      const cwd = await db.path(a.token)
      return jobs.start(
        a.id,
        cwd,
        a.command,
        () =>
          approve(
            'Run this command with your account permissions?',
            cwd +
              '\n\n' +
              a.command +
              '\n\nCommands can access files outside the project and use the network.',
          ),
        emit,
      )
    },
    stop: async (a) => {
      requests.get(a.id)?.abort()
      jobs.stop(a.id)
    },
    stdin: async (a) => {
      const job = jobs.jobs.get(a.id)
      if (!job) throw Error('Command is no longer running.')
      job.stdin?.write(a.line + '\n')
    },
    browse: (a) => surfaces.handle(a),
    external: async (a) => {
      await requireApproval('Open in your default browser?', a.url)
      await shell.openExternal(a.url)
    },
    system: async () => {
      const processes = app.getAppMetrics()
      return {
        platform: os.platform(),
        cpu: os.cpus()[0]?.model || os.arch(),
        memory: os.totalmem(),
        free: os.freemem(),
        version: app.getVersion(),
        key: !!db.value('api'),
        processMB: Math.round(processes.reduce((sum, p) => sum + p.memory.workingSetSize, 0) / 1024),
        cpuPercent: processes.reduce((sum, p) => sum + p.cpu.percentCPUUsage, 0),
      }
    },
    key: async (a) => {
      if (!a.value) {
        db.put('api', '')
        return
      }
      if (
        !safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
      )
        throw Error('Secure OS credential storage unavailable.')
      db.put('api', safeStorage.encryptString(a.value).toString('base64'))
    },
    ask: async (a) => {
      if (requests.size >= 4) throw Error('Too many model requests.')
      const ctrl = new AbortController()
      requests.set(a.id, ctrl)
      try {
        let key
        if (a.provider === 'OpenAI') {
          await requireApproval('Send this request to OpenAI?', a.question + '\n\nContext\n' + a.context)
          if (db.value('api')) key = safeStorage.decryptString(Buffer.from(db.value('api')!, 'base64'))
        }
        return await ask(a, AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)]), key)
      } finally {
        requests.delete(a.id)
      }
    },
    speech: async (a) => {
      const body = new FormData()
      body.set('file', new Blob([new Uint8Array(a.audio)], { type: 'audio/wav' }), 'audio.wav')
      body.set('response_format', 'json')
      const res = await fetch('http://127.0.0.1:8080/inference', {
        method: 'POST',
        redirect: 'error',
        body,
        signal: AbortSignal.timeout(90000),
      })
      if (!res.ok) throw Error('Whisper server returned ' + res.status)
      const data = await res.json()
      if (typeof data.text !== 'string') throw Error('No transcript returned.')
      return data.text
    },
    shortcut: async (a) => {
      globalShortcut.unregisterAll()
      return globalShortcut.register('CommandOrControl+Shift+' + a.key, () => {
        win.show()
        win.focus()
        emit({ type: 'palette' })
      })
    },
    windows: async (a) => {
      if (process.platform !== 'win32') throw Error('Requires Windows.')
      if (a.action === 'launch') {
        const result = await dialog.showOpenDialog(win, {
          properties: ['openFile'],
          filters: [{ name: 'Windows application', extensions: ['exe'] }],
        })
        if (!result.canceled) {
          const file = result.filePaths[0]
          if (!/\.exe$/i.test(file)) throw Error('Choose an executable.')
          await requireApproval('Launch external application?', file)
          const err = await shell.openPath(file)
          if (err) throw Error(err)
        }
        return nativeWindows('list')
      }
      if (a.action !== 'list')
        await requireApproval('Manage external window?', a.action + ' · ' + a.handle)
      return nativeWindows(a.action, a.handle)
    },
  }
  ipcMain.handle('request', async (event, key: keyof Services, arg: unknown) => {
    if (
      event.sender !== trusted ||
      event.senderFrame !== trusted.mainFrame ||
      event.senderFrame.url !== index ||
      !Object.hasOwn(inputs, key)
    )
      throw Error('Invalid request origin or capability.')
    const parsed = inputs[key].safeParse(arg)
    if (!parsed.success) throw Error('Invalid ' + key + ' request.')
    return actions[key](parsed.data as never)
  })
  win.on('closed', () => {
    surfaces.close()
    globalShortcut.unregisterAll()
    ipcMain.removeHandler('request')
    db.db.close()
  })
  await win.loadURL(index)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    w?.show()
    w?.focus()
  })
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      dialog.showErrorBox('Interlay failed to start', e.message)
      app.quit()
    })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    for (const id of jobs.jobs.keys()) jobs.stop(id)
    for (const c of requests.values()) c.abort()
  })
}

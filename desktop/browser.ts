import { WebContentsView, session, dialog, type BrowserWindow } from 'electron'
import type { DesktopEvent, inputs } from '../shared/bridge'
import { safeURL } from '../shared/domain'
import type { z } from 'zod'
export class Surfaces {
  views = new Map<string, WebContentsView>()
  async forget(space: string) {
    const partition = 'persist:space-' + space
    const ses = session.fromPartition(partition)
    for (const [id, view] of this.views)
      if (view.webContents.session === ses) {
        await this.handle({ id, space, action: 'close' })
      }
    await ses.clearData()
  }
  partitions = new Set<string>()
  constructor(
    private win: BrowserWindow,
    private emit: (e: DesktopEvent) => void,
  ) {}
  async handle({ id, space, action, bounds, url }: z.infer<typeof inputs.browse>) {
    let view = this.views.get(id)
    if (action === 'close' || action === 'hide') {
      if (view) {
        view.setVisible(false)
        if (action === 'close') {
          this.win.contentView.removeChildView(view)
          view.webContents.close()
          this.views.delete(id)
        }
      }
      return
    }
    if (!view) {
      if (action !== 'show' || !url) return
      const partition = 'persist:space-' + space
      if (!this.partitions.has(partition)) {
        const ses = session.fromPartition(partition)
        ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false))
        ses.setPermissionCheckHandler(() => false)
        ses.on('will-download', (_e, item) => {
          item.pause()
          void dialog
            .showMessageBox(this.win, {
              type: 'question',
              message: 'Download ' + item.getFilename() + '?',
              buttons: ['Cancel', 'Save as…'],
              cancelId: 0,
            })
            .then((r) => {
              if (r.response === 1) item.resume()
              else item.cancel()
            })
        })
        this.partitions.add(partition)
      }
      view = new WebContentsView({
        webPreferences: {
          partition,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      })
      const wc = view.webContents
      this.views.set(id, view)
      this.win.contentView.addChildView(view)
      view.setVisible(false)
      wc.setWindowOpenHandler(() => ({ action: 'deny' }))
      const guard = (e: Electron.Event, dest: string) => {
        if (!safeURL(dest)) e.preventDefault()
      }
      wc.on('will-navigate', guard)
      wc.on('will-redirect', guard)
      const notify = (error?: string) => {
        if (!wc.isDestroyed())
          this.emit({ type: 'browser', id, url: wc.getURL(), loading: wc.isLoading(), error })
      }
      wc.on('did-start-loading', () => notify())
      wc.on('did-stop-loading', () => notify())
      wc.on('did-navigate-in-page', () => notify())
      wc.on('did-fail-load', (_, code, desc, _url, main) => {
        if (main && code !== -3) notify(desc)
      })
    }
    const wc = view.webContents
    if (action === 'show' && bounds) {
      const { width, height } = this.win.getContentBounds()
      if (bounds.x + bounds.width > width + 1 || bounds.y + bounds.height > height + 1)
        throw Error('Panel outside window')
      view.setBounds(bounds)
      view.setVisible(true)
    }
    if (url && url !== wc.getURL())
      void wc.loadURL(url).catch((e) => {
        if (e.code !== 'ERR_ABORTED')
          this.emit({ type: 'browser', id, url, loading: false, error: e.message })
      })
    if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
    if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
    if (action === 'reload') wc.reload()
    if (action === 'inspect') {
      const code = `Array.from(document.querySelectorAll('button,a[href],input,textarea,select,[role]')).slice(0,100).map(x=>[x.getAttribute('role')||x.tagName.toLowerCase(),x.getAttribute('aria-label')||x.getAttribute('placeholder')||(x.innerText||'').slice(0,80),x.id?'#'+x.id:''].join(' · ').slice(0,180))`
      const result = await wc.executeJavaScriptInIsolatedWorld(999, [{ code }])
      return Array.isArray(result)
        ? result.filter((v: unknown) => typeof v === 'string').slice(0, 100)
        : []
    }
  }
  close() {
    for (const view of this.views.values()) view.webContents.close()
    this.views.clear()
  }
}

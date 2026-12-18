import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, relative, resolve, basename } from 'node:path'
import { realpath, readdir, lstat, open, stat } from 'node:fs/promises'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { stateSchema, type State } from '../shared/domain.ts'
import type { DesktopEvent } from '../shared/bridge.ts'
export class Storage {
  db: DatabaseSync
  private linked = new Set<string>()
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;')
    const version = Number(this.db.prepare('PRAGMA user_version').get()?.user_version)
    if (version > 1) throw Error('This profile requires a newer version of Interlay.')
    if (!version)
      this.db.exec(
        'BEGIN;CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT NOT NULL);CREATE TABLE roots(token TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE);PRAGMA user_version=1;COMMIT;',
      )
  }
  value(k: string) {
    return this.db.prepare('SELECT v FROM kv WHERE k=?').get(k)?.v as string | undefined
  }
  put(k: string, v: string) {
    this.db.prepare('INSERT OR REPLACE INTO kv(k,v) VALUES (?,?)').run(k, v)
  }
  save(state: State) {
    const snapshot = stateSchema.parse(state)
    const linked = new Set(snapshot.spaces.flatMap((s) => (s.root ? [s.root.token] : [])))
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const token of this.linked) if (!linked.has(token)) this.revoke(token)
      this.put('workspace', JSON.stringify(snapshot))
      this.db.exec('COMMIT')
      this.linked = linked
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  load() {
    const data = this.value('workspace')
    const snapshot = data ? stateSchema.parse(JSON.parse(data)) : null
    this.linked = new Set(snapshot?.spaces.flatMap((s) => (s.root ? [s.root.token] : [])) || [])
    return snapshot
  }
  async grant(dir: string) {
    const path = await realpath(dir)
    if (!(await stat(path)).isDirectory()) throw Error('Select a directory.')
    this.db.prepare('INSERT OR IGNORE INTO roots VALUES (?,?)').run(randomUUID(), path)
    const token = this.db.prepare('SELECT token FROM roots WHERE path=?').get(path)!.token as string
    return { name: basename(path) || path, token }
  }
  revoke(token: string) {
    this.db.prepare('DELETE FROM roots WHERE token=?').run(token)
  }
  async path(token: string, path = '') {
    const root = this.db.prepare('SELECT path FROM roots WHERE token=?').get(token)?.path as
      string | undefined
    if (!root) throw Error('Folder access expired. Choose a project folder.')
    if (isAbsolute(path) || path.includes(':') || path.includes('\0'))
      throw Error('Invalid relative path.')
    const resolved = resolve(root, path)
    const rel = relative(root, resolved)
    if (rel.split(/[\\/]/)[0] === '..' || isAbsolute(rel) || (await realpath(resolved)) !== resolved)
      throw Error('Path escapes the selected folder or follows a link.')
    return resolved
  }
  async list(token: string, path: string) {
    const files = await readdir(await this.path(token, path), { withFileTypes: true })
    return files
      .filter((x) => x.isDirectory() || x.isFile())
      .map((x) => ({ name: x.name, directory: x.isDirectory() }))
      .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name))
  }
  async file(token: string, path: string, write?: { text: string; revision: string }) {
    const target = await this.path(token, path)
    const pdf = /\.pdf$/i.test(target)
    const info = await lstat(target)
    if (!info.isFile() || info.size > (pdf ? 25_000_000 : 2_000_000))
      throw Error('Select a text file under 2 MB or a PDF under 25 MB.')
    const f = await open(target, write ? 'r+' : 'r')
    try {
      const current = await f.stat()
      if (current.ino !== info.ino || current.dev !== info.dev) throw Error('File changed. Reopen it.')
      const bytes = await f.readFile()
      const revision = hash(bytes)
      if (!pdf && bytes.includes(0)) throw Error('Binary file. Choose a text file.')
      if (write) {
        if (pdf || current.nlink !== 1 || revision !== write.revision)
          throw Error('File changed, linked or read-only. Reload it before saving.')
        const encoded = Buffer.from(write.text)
        if (encoded.length > 2_000_000) throw Error('File exceeds 2 MB.')
        let pos = 0
        while (pos < encoded.length) {
          const { bytesWritten } = await f.write(encoded, pos, encoded.length - pos, pos)
          if (bytesWritten === 0) throw Error('Could not finish writing the file.')
          pos += bytesWritten
        }
        await f.truncate(encoded.length)
        await f.sync()
        return { revision: hash(encoded), data: write.text }
      }
      return {
        revision,
        data: pdf ? bytes.toString('base64') : new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      }
    } finally {
      await f.close()
    }
  }
  async git(token: string) {
    const cwd = await this.path(token)
    const { stdout } = await promisify(execFile)(
      'git',
      [
        '--no-optional-locks',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.hooksPath=/dev/null',
        'status',
        '--ignore-submodules=all',
        '--short',
        '--branch',
      ],
      { cwd, timeout: 10000, windowsHide: true },
    )
    return stdout
  }
}
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex')
export class Processes {
  jobs = new Map<string, ChildProcess>()
  cancelled = new Set<string>()
  approving = new Set<string>()
  async start(
    id: string,
    cwd: string,
    command: string,
    approve: () => Promise<boolean>,
    emit: (e: DesktopEvent) => void,
  ) {
    if (this.jobs.has(id) || this.approving.has(id) || this.jobs.size >= 8)
      throw Error('Duplicate run or too many running commands.')
    this.approving.add(id)
    try {
      if (!(await approve()) || this.cancelled.has(id)) throw Error('Command declined or cancelled.')
    } finally {
      this.approving.delete(id)
      this.cancelled.delete(id)
    }
    const win = process.platform === 'win32'
    const child = spawn(command, {
      shell: true,
      cwd,
      detached: !win,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1' },
    })
    this.jobs.set(id, child)
    const send = (data: string, exit?: number) => emit({ type: 'terminal', data, id, exit })
    let buffer = ''
    const flush = () => {
      if (buffer) {
        send(buffer)
        buffer = ''
      }
    }
    const timer = setInterval(flush, 50)
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding('utf8').on('data', (d) => {
        buffer = (buffer + d).slice(-64000)
      })
    child.stdin.on('error', () => {})
    child.on('error', (e) => send(e.message))
    child.once('close', (code) => {
      clearInterval(timer)
      flush()
      this.jobs.delete(id)
      send('', code ?? -1)
    })
    return child.pid || 0
  }
  stop(id: string) {
    if (this.approving.has(id)) this.cancelled.add(id)
    const child = this.jobs.get(id)
    if (!child?.pid) return
    const pid = child.pid
    if (process.platform === 'win32')
      execFile('taskkill.exe', ['/pid', String(pid), '/t', '/f'], { windowsHide: true }, () => {})
    else {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {}
      setTimeout(() => {
        if (this.jobs.get(id) === child)
          try {
            process.kill(-pid, 'SIGKILL')
          } catch {}
      }, 1500).unref()
    }
  }
}

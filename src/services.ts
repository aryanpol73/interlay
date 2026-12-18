import { useSyncExternalStore } from 'react'
import { type FileItem } from '../shared/bridge'
import { type Space, uid, clean, panels } from '../shared/domain'
import { call, change, desktop, edit, errorText, get, log, report } from './store'
const handles = new Map<string, FileSystemDirectoryHandle>()
export function releaseHandle(token: string) {
  handles.delete(token)
}
const webWindow = window as typeof window & {
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>
}
export async function chooseFolder(a: Space) {
  try {
    let root: Space['root'] | null
    if (desktop) root = await call('choose', {})
    else {
      if (!webWindow.showDirectoryPicker)
        throw Error('Use Interlay Desktop or a browser that supports folder access.')
      const dir = await webWindow.showDirectoryPicker()
      const token = uid()
      handles.set(token, dir)
      root = { token, name: dir.name }
    }
    if (root && a.root && !desktop) releaseHandle(a.root.token)
    if (root) {
      edit(a.id, (s) => {
        s.root = root!
        for (const p of panels(s)) delete p.path
      })
      change((s) => log(s, 'Connected project folder to ' + a.name))
    }
  } catch (e) {
    if ((e as DOMException).name !== 'AbortError') report(e)
  }
}
export const connected = (a: Space) => !!a.root && (!!desktop || handles.has(a.root.token))
async function directory(token: string, path: string) {
  let dir = handles.get(token)
  if (!dir) throw Error('Choose your project folder again.')
  for (const name of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(name)
  return dir
}
export async function list(token: string, path: string): Promise<FileItem[]> {
  if (desktop) return call('list', { token, path })
  const dir = await directory(token, path)
  const entries: FileItem[] = []
  for await (const item of dir.values())
    entries.push({ name: item.name, directory: item.kind === 'directory' })
  return entries.sort(
    (a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name),
  )
}
export async function read(token: string, path: string) {
  if (desktop) return call('read', { token, path })
  const parts = path.split('/'),
    name = parts.pop()!
  const f = await (await (await directory(token, parts.join('/'))).getFileHandle(name)).getFile()
  if (f.size > 2_000_000) throw Error('File too large for browser editor.')
  return { data: await f.text(), revision: '' }
}
type Shell = { output: string; id?: string; last?: string; exit?: number }
const shells = new Map<string, Shell>(),
  listeners = new Set<() => void>()
const blank: Shell = { output: '' }
const completions = new Map<string, { space: string; finish: (code: number) => void }>()
function update(space: string, patch: Partial<Shell>) {
  shells.set(space, { ...shell(space), ...patch })
  listeners.forEach((l) => l())
}
export const shell = (id: string) => shells.get(id) || blank
export function useShell(id: string) {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => shell(id),
  )
}
export function clearShell(id: string) {
  update(id, { output: '' })
}
desktop?.subscribe((e) => {
  if (e.type !== 'terminal') return
  const job = completions.get(e.id)
  if (!job) return
  const output = (shell(job.space).output + e.data).slice(-110000)
  update(job.space, { output })
  if (e.exit !== undefined) {
    update(job.space, { output: output + '\n[exit ' + e.exit + ']\n', id: undefined, exit: e.exit })
    job.finish(e.exit)
    completions.delete(e.id)
  }
})
export async function runCommand(space: Space, command: string, id: string) {
  if (!desktop) throw Error('Run project commands in Interlay Desktop.')
  if (!space.root) throw Error('Choose a project folder in Files first.')
  if (shell(space.id).id) throw Error('Another command is running in this workspace.')
  const done = new Promise<number>((finish) => completions.set(id, { space: space.id, finish }))
  update(space.id, {
    output: shell(space.id).output + '› ' + command + '\n',
    id,
    last: command,
    exit: undefined,
  })
  try {
    await call('start', { id, token: space.root.token, command })
    const exit = await done
    if (exit !== 0) throw Error('Command exited with status ' + exit + '. See Terminal for output.')
    return 'Command completed · exit 0'
  } catch (e) {
    if (completions.delete(id))
      update(space.id, { id: undefined, output: shell(space.id).output + errorText(e) + '\n' })
    throw e
  }
}
export function context(a?: Space) {
  const s = get()
  return clean(
    JSON.stringify({
      workspace: a?.name,
      apps: a?.tree
        ? JSON.stringify(a.tree, (key, v) =>
            ['url', 'path', 'id', 'selected'].includes(key) ? undefined : v,
          )
        : [],
      tasks: a?.tasks.map((t) => (t.done ? 'complete' : 'open')).slice(-20),
      tools: [
        'browser',
        'files',
        'terminal',
        'notes',
        'tasks',
        'calendar',
        'editor',
        'calculator',
        'git',
        'pdf',
        'system',
        'board',
      ],
      missions: s.missions.slice(0, 5).map((m) => m.state),
    }),
  ).slice(0, 4500)
}
export async function model(question: string, id: string, a?: Space) {
  const { provider, model } = get()
  if (provider === 'Offline commands' || !model) throw Error('Choose a model in Settings to use AI.')
  if (!desktop) throw Error('Model connections require Interlay Desktop.')
  return call('ask', {
    id,
    provider,
    model,
    question: clean(question).slice(0, 15000),
    context: context(a),
  })
}

import { useSyncExternalStore } from 'react'
import { produce } from 'immer'
import {
  type State,
  type Space,
  type View,
  type AppID,
  type Edge,
  type Template,
  type Panel,
  initial,
  recover,
  stateSchema,
  uid,
  panels,
  insertPanel,
  makePanel,
  createSpace,
  clean,
  leaves,
} from '../shared/domain.ts'
import type { Bridge } from '../shared/bridge.ts'
export const desktop = window.interlay
export const call: Bridge['call'] = (method, input) =>
  desktop ? desktop.call(method, input) : Promise.reject(new Error('Available in Interlay Desktop.'))
let state: State
const listeners = new Set<() => void>()
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
const refresh = () => listeners.forEach((l) => l())
export const get = () => state
export const useStore = () => useSyncExternalStore(subscribe, get)
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const active = (s = state) => s.spaces.find((a) => a.id === s.active)
export function report(e: unknown) {
  toast(errorText(e))
}
const key = 'interlay-v1'
let dirty = false
let pending: Promise<void> | undefined
export async function load() {
  const data = desktop ? await call('load', {}) : JSON.parse(localStorage.getItem(key) || 'null')
  state = data ? recover(stateSchema.parse(data)) : initial()
  if (!active() && state.view === 'Workspace') state.view = 'Workspace hub'
  if (desktop) {
    void call('shortcut', { key: state.shortcut }).catch(report)
    desktop.subscribe((e) => {
      if (e.type === 'closing')
        void flush()
          .then(() => call('closed', {}))
          .catch(report)
    })
  }
  window.addEventListener('pagehide', () => {
    void flush()
  })
}
export async function flush(): Promise<void> {
  while (pending) await pending
  if (!dirty) return
  dirty = false
  try {
    const s = stateSchema.parse(state)
    if (desktop) {
      pending = call('save', s)
      await pending
    } else localStorage.setItem(key, JSON.stringify(s))
  } catch (e) {
    dirty = true
    toast('Could not save. ' + errorText(e))
    throw e
  } finally {
    pending = undefined
  }
}
let timer: number
export function change(fn: (s: State) => void) {
  state = produce(state, fn)
  refresh()
  dirty = true
  clearTimeout(timer)
  timer = window.setTimeout(() => void flush().catch(() => {}), 160)
}
export function log(s: State, text: string) {
  if (!s.remember) return
  s.history.unshift({ id: uid(), at: Date.now(), text: clean(text).slice(0, 300) })
  s.history.length = Math.min(400, s.history.length)
}
export function edit(id: string, fn: (s: Space) => void) {
  change((s) => {
    const a = s.spaces.find((w) => w.id === id)
    if (a) {
      fn(a)
      a.updated = Date.now()
    }
  })
}
export function panelEdit(id: string, p: string, fn: (p: Panel) => void) {
  edit(id, (s) => {
    const a = panels(s).find((x) => x.id === p)
    if (a) fn(a)
  })
}
export type Overlay =
  | { type: 'space'; id?: string; template?: Template; name?: string }
  | { type: 'apps'; target?: string; edge?: Edge }
  | { type: 'palette' | 'alerts' | 'voice' }
  | { type: 'confirm'; title: string; body: string; ok: string; action: () => void }
  | { type: 'plan'; question: string; steps: string[]; action: () => void }
type UI = {
  modal?: Overlay
  message: string
  mobile: boolean
  focus?: string
  flow?: string
  mission?: string
  pending: boolean
}
let ui: UI = { message: '', mobile: false, pending: false }
export const controls = () => ui
export function setUI(patch: Partial<UI>) {
  ui = { ...ui, ...patch }
  refresh()
}
export const useUI = () => useSyncExternalStore(subscribe, controls)
export function modal(m?: Overlay) {
  setUI({ modal: m, mobile: false })
}
let timeout: number
export function toast(text: string) {
  setUI({ message: text })
  clearTimeout(timeout)
  timeout = window.setTimeout(() => setUI({ message: '' }), 4000)
}
export function confirm(title: string, body: string, ok: string, action: () => void) {
  modal({ type: 'confirm', title, body, ok, action })
}
export function navigate(view: View, id?: string) {
  setUI({ modal: undefined, mobile: false, focus: undefined })
  change((s) => {
    s.view = view
    if (id) {
      s.active = id
      const a = active(s)
      if (a) {
        a.updated = Date.now()
        log(s, 'Opened ' + a.name)
      }
    }
  })
}
export function addSpace(a: Space) {
  change((s) => {
    s.spaces.push(a)
    log(s, 'Created ' + a.name)
  })
  navigate('Workspace', a.id)
}
export function launch(app: AppID, target?: string, edge?: Edge, spaceId?: string, force = false) {
  let space = state.spaces.find((s) => s.id === (spaceId || state.active))
  if (!space) {
    space = state.spaces.find((s) => s.name === 'Quick launch')
    if (!space) {
      space = createSpace('Blank', 'Quick launch')
      space.pinned = false
      addSpace(space)
    }
  }
  const wid = space.id
  const p = makePanel(app)
  const exists = !force && !target && leaves(space.tree).find((l) => l.tabs.some((t) => t.app === app))
  if (!exists && panels(space).length >= 24)
    throw Error('Close a panel first. Each workspace supports 24 apps.')
  change((s) => {
    const a = s.spaces.find((w) => w.id === wid)!
    if (exists) {
      const l = leaves(a.tree).find((l) => l.id === exists.id)!
      l.selected = l.tabs.find((t) => t.app === app)!.id
    } else a.tree = insertPanel(a.tree, p, target, edge)
    a.updated = Date.now()
    s.usage[app] = (s.usage[app] || 0) + 1
    log(s, 'Opened ' + app + ' in ' + a.name)
  })
  if (!spaceId) navigate('Workspace', wid)
  return exists ? exists.tabs.find((t) => t.app === app)!.id : p.id
}
export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function readJSON(file: File, fn: (json: unknown) => void) {
  try {
    if (file.size > 4_000_000) throw Error('Select a JSON file under 4 MB.')
    fn(JSON.parse(await file.text()))
  } catch (e) {
    report(e)
  }
}
export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

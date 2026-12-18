import { z } from 'zod'

export const uid = () => crypto.randomUUID()
export const apps = {
  browser: ['Browser', 'Browse websites in an isolated session', 'Web', 'Network'],
  files: ['Files', 'Explore a project and open documents', 'Files', 'Chosen folder'],
  terminal: ['Terminal', 'Run and monitor project commands', 'Developer', 'Folder and command approval'],
  notes: ['Notes', 'Write and preview Markdown', 'Productivity', 'Local workspace'],
  tasks: ['Tasks', 'Track to-dos and deadlines', 'Productivity', 'Local workspace'],
  calendar: ['Calendar', 'Plan your month with dated tasks', 'Productivity', 'Local workspace'],
  editor: ['Code editor', 'Read and edit text and source files', 'Developer', 'File write confirmation'],
  calculator: ['Calculator', 'Make quick calculations', 'Utilities', 'None'],
  git: ['Git', 'Inspect branch and working tree status', 'Developer', 'Chosen repository'],
  pdf: ['PDF viewer', 'Read local PDF documents', 'Files', 'Selected file'],
  system: ['System', 'Inspect memory, CPU and runtime', 'Utilities', 'Device metrics'],
  board: ['Widgets', 'Compose live controls and data', 'Utilities', 'Local workspace'],
  windows: ['Windows', 'Arrange external Windows applications', 'Desktop', 'Native window approval'],
} as const
export type AppID = keyof typeof apps
export const appIDs = Object.keys(apps) as AppID[]
export const appSchema = z.enum(appIDs)
export const templates = {
  Development: { apps: ['files', 'browser', 'terminal', 'editor'], cover: 'summit', icon: 'code' },
  Research: { apps: ['browser', 'notes', 'pdf'], cover: 'lake', icon: 'scope' },
  Personal: { apps: ['tasks', 'calendar', 'notes'], cover: 'coast', icon: 'coffee' },
  Writing: { apps: ['notes', 'browser'], cover: 'dusk', icon: 'pen' },
  Blank: { apps: [], cover: 'summit', icon: 'layers' },
} as const
export type Template = keyof typeof templates
export const covers = ['summit', 'lake', 'coast', 'dusk'] as const
export const symbols = ['code', 'scope', 'coffee', 'pen', 'layers', 'book', 'music', 'rocket'] as const
export const views = [
  'Workspace hub',
  'Assistant',
  'Mission control',
  'Automations',
  'Integrations',
  'Activity',
  'Settings',
  'Diagnostics',
  'Workspace',
] as const
export type View = (typeof views)[number]
const id = z.uuid()
const name = z.string().trim().min(1).max(80)
const panelSchema = z.object({
  id,
  app: appSchema,
  url: z.string().max(4096).optional(),
  path: z.string().max(3000).optional(),
})
export type Panel = z.infer<typeof panelSchema>
export interface Leaf {
  kind: 'leaf'
  id: string
  tabs: Panel[]
  selected: string
}
export interface Split {
  kind: 'split'
  id: string
  dir: 'row' | 'column'
  ratio: number
  first: Tree
  second: Tree
}
export type Tree = Leaf | Split
const treeSchema: z.ZodType<Tree> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('leaf'), id, tabs: z.array(panelSchema).min(1).max(24), selected: id }),
    z.object({
      kind: z.literal('split'),
      id,
      dir: z.enum(['row', 'column']),
      ratio: z.number().min(0.1).max(0.9),
      first: treeSchema,
      second: treeSchema,
    }),
  ]),
)
export const widgets = [
  'Task progress',
  'Task input',
  'Task list',
  'Note preview',
  'App launcher',
  'Clock',
  'Memory',
  'File list',
  'Search',
  'Audio player',
] as const
export const spaceSchema = z
  .object({
    id,
    name,
    tree: treeSchema.nullable(),
    cover: z.enum(covers),
    icon: z.enum(symbols),
    pinned: z.boolean(),
    notes: z.string().max(1_000_000),
    tasks: z
      .array(z.object({ id, text: z.string().max(500), done: z.boolean(), date: z.string().max(10) }))
      .max(5000),
    widgets: z.array(z.object({ id, type: z.enum(widgets), app: appSchema })).max(32),
    updated: z.number(),
    root: z.object({ name: z.string(), token: id }).optional(),
  })
  .refine((s) => {
    const all = leaves(s.tree)
    const ids = all.flatMap((l) => [l.id, ...l.tabs.map((t) => t.id)])
    return (
      ids.length <= 96 &&
      new Set(ids).size === ids.length &&
      all.every((l) => l.tabs.some((t) => t.id === l.selected))
    )
  }, 'Invalid workspace layout')
export type Space = z.infer<typeof spaceSchema>
export function leaves(t: Tree | null): Leaf[] {
  return !t ? [] : t.kind === 'leaf' ? [t] : [...leaves(t.first), ...leaves(t.second)]
}
export function panels(s: Space) {
  return leaves(s.tree).flatMap((l) => l.tabs)
}
export const makePanel = (app: AppID): Panel => ({ id: uid(), app })
export function leaf(p: Panel): Leaf {
  return { kind: 'leaf', id: uid(), tabs: [p], selected: p.id }
}
export function split(a: Tree, b: Tree, dir: Split['dir'] = 'row', ratio = 0.5): Split {
  return { kind: 'split', id: uid(), dir, ratio, first: a, second: b }
}
export function layout(tabs: Panel[], dir: Split['dir'] = 'row'): Tree | null {
  if (!tabs.length) return null
  if (tabs.length === 1) return leaf(tabs[0])
  if (tabs.length >= 3 && tabs[0].app === 'files' && tabs[2].app === 'terminal') {
    const center = leaf(tabs[1])
    center.tabs.push(...tabs.slice(3))
    return split(leaf(tabs[0]), split(center, leaf(tabs[2]), 'column', 0.63), 'row', 0.27)
  }
  const mid = Math.ceil(tabs.length / 2)
  const next = dir === 'row' ? 'column' : 'row'
  return split(layout(tabs.slice(0, mid), next)!, layout(tabs.slice(mid), next)!, dir, mid / tabs.length)
}
export function removePanel(t: Tree | null, id: string): Tree | null {
  if (!t) return null
  if (t.kind === 'leaf') {
    const tabs = t.tabs.filter((p) => p.id !== id)
    return tabs.length ? { ...t, tabs, selected: t.selected === id ? tabs[0].id : t.selected } : null
  }
  const a = removePanel(t.first, id),
    b = removePanel(t.second, id)
  return a && b ? { ...t, first: a, second: b } : a || b
}
export type Edge = 'left' | 'right' | 'top' | 'bottom' | 'tab'
export function insertPanel(t: Tree | null, p: Panel, target?: string, edge: Edge = 'right'): Tree {
  if (!t) return leaf(p)
  if (!target || t.id === target) {
    if (edge === 'tab' && t.kind === 'leaf') return { ...t, tabs: [...t.tabs, p], selected: p.id }
    const dir = edge === 'left' || edge === 'right' ? 'row' : 'column'
    return edge === 'left' || edge === 'top' ? split(leaf(p), t, dir) : split(t, leaf(p), dir)
  }
  if (t.kind === 'split')
    return {
      ...t,
      first: insertPanel(t.first, p, target, edge),
      second: insertPanel(t.second, p, target, edge),
    }
  return t
}
export function createSpace(template: Template, name: string = template): Space {
  const { apps, cover, icon } = templates[template]
  return {
    id: uid(),
    name,
    tree: layout(apps.map(makePanel)),
    cover,
    icon,
    pinned: true,
    notes: '',
    tasks: [],
    widgets: [],
    updated: Date.now(),
  }
}
export function importSpace(json: unknown): Space {
  const s = spaceSchema.parse(json)
  delete s.root
  s.id = uid()
  s.updated = Date.now()
  for (const l of leaves(s.tree)) {
    l.id = uid()
    for (const p of l.tabs) {
      const old = p.id
      p.id = uid()
      if (l.selected === old) l.selected = p.id
      delete p.path
      if (p.url && !safeURL(p.url)) delete p.url
    }
  }
  return s
}
export function safeURL(raw: string) {
  try {
    const u = new URL(raw)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null
  } catch {
    return null
  }
}
export const kinds = [
  'trigger',
  'open',
  'task',
  'note',
  'delay',
  'approval',
  'command',
  'ai',
  'condition',
  'transform',
  'output',
  'notify',
  'repeat',
  'error',
] as const
export const stepSchema = z.object({
  id,
  kind: z.enum(kinds),
  value: z.string().max(4000),
  app: appSchema,
  x: z.number().finite(),
  y: z.number().finite(),
  needs: z.array(id).max(32),
})
export type Step = z.infer<typeof stepSchema>
export const flowSchema = z.object({
  id,
  name,
  steps: z.array(stepSchema).max(32),
  space: id.optional(),
  interval: z.number().int().min(0).max(525600),
  next: z.number().optional(),
})
export type Flow = z.infer<typeof flowSchema>
export const states = [
  'queued',
  'running',
  'waiting',
  'paused',
  'done',
  'failed',
  'cancelled',
  'skipped',
  'interrupted',
] as const
export type Status = (typeof states)[number]
const missionSchema = z.object({
  id,
  flow: flowSchema,
  space: id,
  created: z.number(),
  state: z.enum(states),
  results: z.record(
    id,
    z.object({
      state: z.enum(states),
      detail: z.string(),
      at: z.number(),
      attempt: z.number(),
      tokens: z.number().optional(),
    }),
  ),
  single: z.boolean(),
})
export type Mission = z.infer<typeof missionSchema>
export const providers = ['Offline commands', 'Ollama', 'OpenAI'] as const
export const stateSchema = z.object({
  version: z.literal(1),
  spaces: z.array(spaceSchema),
  active: z.string(),
  view: z.enum(views),
  theme: z.enum(['dusk', 'day']),
  collapsed: z.boolean(),
  profile: z.string().max(45),
  provider: z.enum(providers),
  model: z.string().max(120),
  voice: z.string(),
  speech: z.enum(['System', 'Whisper']),
  speak: z.boolean(),
  proactive: z.boolean(),
  remember: z.boolean(),
  shortcut: z.enum(['K', 'J', 'P']),
  messages: z.array(
    z.object({ id, role: z.enum(['user', 'assistant']), text: z.string(), at: z.number() }),
  ),
  history: z.array(z.object({ id, at: z.number(), text: z.string() })),
  flows: z.array(flowSchema),
  missions: z.array(missionSchema),
  versions: z.array(flowSchema),
  usage: z.record(z.string(), z.number()),
  list: z.boolean(),
})
export type State = z.infer<typeof stateSchema>
export function initial(): State {
  return {
    version: 1,
    spaces: [createSpace('Development'), createSpace('Research'), createSpace('Personal')],
    active: '',
    view: 'Workspace hub',
    theme: 'dusk',
    profile: '',
    collapsed: false,
    provider: 'Offline commands',
    model: '',
    voice: '',
    speech: 'System',
    speak: false,
    proactive: true,
    remember: true,
    shortcut: 'K',
    messages: [],
    history: [],
    flows: [],
    missions: [],
    versions: [],
    usage: {},
    list: false,
  }
}
export function recover(s: State) {
  for (const m of s.missions) {
    if (['queued', 'running', 'waiting', 'paused'].includes(m.state)) {
      m.state = 'interrupted'
      for (const r of Object.values(m.results))
        if (['waiting', 'running'].includes(r.state)) {
          r.state = 'interrupted'
          r.detail = 'Interrupted during execution. Check for side effects before retrying.'
        }
    }
  }
  return s
}
export const clean = (s: string) =>
  s
    .replace(/(https?:\/\/)[^\s/?#]+:[^\s/?#]*@/gi, '$1[redacted]@')
    .replace(/\b(?:sk-|gh[pousr]_|github_pat_)[a-zA-Z0-9_-]{10,}/g, '[redacted]')
    .replace(
      /\b(password|authorization|api[_-]?key|token|secret)\b\s*[:=]\s*(?:bearer\s+)?[^\s]+/gi,
      '$1=[redacted]',
    )

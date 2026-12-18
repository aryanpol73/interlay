import { useState, useRef } from 'react'
import {
  Plus,
  MoreHorizontal,
  ArrowRight,
  Grid2X2,
  List,
  PinOff,
  Pin,
  Pencil,
  Copy,
  Download,
  Upload,
  Trash2,
  LayoutGrid,
  Check,
  ChevronRight,
  CalendarDays,
  FolderOpen,
} from 'lucide-react'
import {
  apps,
  appIDs,
  panels,
  createSpace,
  importSpace,
  templates,
  symbols,
  covers,
  type AppID,
  type Space,
  type Template,
  type Edge,
} from '../shared/domain'
import {
  useStore,
  desktop,
  call,
  get,
  report,
  modal,
  change,
  edit,
  addSpace,
  navigate,
  launch,
  readJSON,
  download,
  confirm,
  log,
  toast,
  useUI,
} from './store'
import { AppIcon, Dialog, Empty, IconButton, Menu, Prompt, spaceIcons, useNow } from './ui'
import { releaseHandle } from './services'
import { send } from './assistant'
const shortcuts: AppID[] = ['browser', 'files', 'terminal', 'notes', 'tasks', 'calendar', 'calculator']
function SpaceCard({ space: a, list }: { space: Space; list: boolean }) {
  const [menu, show] = useState(false)
  const Icon = spaceIcons[a.icon]
  const open = () => navigate('Workspace', a.id)
  const tools = Array.from(new Set(panels(a).map((p) => p.app)))
  const remove = () =>
    confirm(
      'Delete ' + a.name + '?',
      'This removes the layout, browser session, notes, tasks and folder access. Linked schedules will stop. Project files stay untouched.',
      'Delete workspace',
      async () => {
        if (
          get().missions.some(
            (m) => m.space === a.id && ['running', 'waiting', 'paused'].includes(m.state),
          )
        ) {
          toast('Finish or cancel this workspace’s missions before deleting it.')
          return
        }
        if (!desktop && a.root) releaseHandle(a.root.token)
        if (desktop)
          try {
            await call('forget', { space: a.id })
          } catch (e) {
            report(e)
            return
          }
        change((s) => {
          for (const f of s.flows)
            if (f.space === a.id) {
              f.interval = 0
              delete f.next
            }
          s.spaces = s.spaces.filter((w) => w.id !== a.id)
          if (s.active === a.id) s.active = ''
          log(s, 'Deleted ' + a.name)
        })
      },
    )
  return (
    <article className={'space-card ' + (list ? 'as-row' : '')} style={{ zIndex: menu ? 5 : undefined }}>
      <button className="card-main" onClick={open} aria-label={'Open ' + a.name}>
        <span className={'card-img cover-' + a.cover}>
          <span className="card-symbol">
            <Icon />
          </span>
        </span>
        <span className="card-info">
          <strong>{a.name}</strong>
          <span className="card-meta">
            <span className="mini-apps">
              {tools.slice(0, 5).map((app) => (
                <AppIcon key={app} size={20} app={app} />
              ))}
            </span>
            {tools.length > 0 && <i />}
            {tools.length} {tools.length === 1 ? 'app' : 'apps'}
          </span>
          <ArrowRight className="open-arrow" size={17} />
        </span>
      </button>
      <IconButton
        icon={MoreHorizontal}
        label={'Options for ' + a.name}
        className="card-menu"
        onClick={() => show(!menu)}
        size={19}
      />
      {menu && (
        <Menu close={() => show(false)}>
          <button onClick={() => modal({ type: 'space', id: a.id })}>
            <Pencil />
            Edit workspace
          </button>
          <button
            onClick={() =>
              edit(a.id, (s) => {
                s.pinned = !s.pinned
              })
            }
          >
            {a.pinned ? <PinOff /> : <Pin />}
            {a.pinned ? 'Unpin' : 'Pin to sidebar'}
          </button>
          <button
            onClick={() => {
              const copy = importSpace(a)
              copy.name = a.name.slice(0, 74) + ' copy'
              change((s) => {
                s.spaces.push(copy)
                log(s, 'Duplicated ' + a.name)
              })
            }}
          >
            <Copy />
            Duplicate
          </button>
          <button onClick={() => download(a.name, importSpace(a))}>
            <Download />
            Export workspace
          </button>
          <button className="danger" onClick={remove}>
            <Trash2 />
            Delete
          </button>
        </Menu>
      )}
    </article>
  )
}
export function Hub() {
  const s = useStore(),
    now = useNow()
  const hour = now.getHours()
  return (
    <div className="hub">
      <div className="wallpaper" />
      <div className="hub-content">
        <section className="hero">
          <div className="clockline">
            <CalendarDays size={16} />
            {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            <i />
            {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          </div>
          <h1>
            Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}
            {s.profile ? ', ' + s.profile.split(' ')[0] : ''}
          </h1>
          <Prompt onSend={send} placeholder="Ask Interlay or give a command..." />
        </section>
        <section className="spaces">
          <div className="section-head">
            <h2>Workspaces</h2>
            <div className="segmented">
              <IconButton
                icon={Grid2X2}
                label="Grid view"
                size={16}
                aria-pressed={!s.list}
                onClick={() =>
                  change((v) => {
                    v.list = false
                  })
                }
              />
              <IconButton
                icon={List}
                label="List view"
                aria-pressed={s.list}
                onClick={() =>
                  change((v) => {
                    v.list = true
                  })
                }
              />
            </div>
            <button className="primary" onClick={() => modal({ type: 'space' })}>
              <Plus size={18} />
              New workspace
            </button>
          </div>
          {s.spaces.length ? (
            <div className={s.list ? 'space-list' : 'space-grid'}>
              {s.spaces.map((a) => (
                <SpaceCard key={a.id} space={a} list={s.list} />
              ))}
            </div>
          ) : (
            <Empty icon={FolderOpen} title="No workspaces yet">
              Create a workspace or import a saved layout.
            </Empty>
          )}
        </section>
        <section className="quick">
          <div className="section-head">
            <h2>Quick launch</h2>
            <button className="text-btn" onClick={() => modal({ type: 'apps' })}>
              All apps <ChevronRight size={16} />
            </button>
          </div>
          <div className="launcher">
            {shortcuts.map((app) => (
              <button key={app} onClick={() => launch(app)}>
                <AppIcon app={app} size={44} />
                {apps[app][0]}
              </button>
            ))}
            <button onClick={() => modal({ type: 'apps' })}>
              <span className="app-icon ai-more" style={{ fontSize: 44 }}>
                <LayoutGrid />
              </span>
              More
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
export function SpaceDialog({
  id,
  template,
  name,
}: {
  id?: string
  template?: Template
  name?: string
}) {
  const old = useStore().spaces.find((s) => s.id === id)
  const [t, pick] = useState<Template>(template || 'Blank')
  const [value, set] = useState(name || old?.name || '')
  const [cover, choose] = useState(old?.cover || templates[t].cover)
  const [icon, symbol] = useState(old?.icon || templates[t].icon)
  const [enabled, toggle] = useState<AppID[]>(
    old ? panels(old).map((p) => p.app) : [...templates[t].apps],
  )
  const file = useRef<HTMLInputElement>(null)
  function submit() {
    const name = value.trim() || t
    if (old) {
      edit(old.id, (s) => {
        Object.assign(s, { name, cover, icon })
      })
      modal()
      return
    }
    const a = createSpace(t, name)
    a.tree = layout(enabled.map(makePanel))
    addSpace({ ...a, icon, cover })
  }
  return (
    <Dialog title={old ? 'Edit workspace' : 'New workspace'} wide>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label>
          Workspace name
          <input
            autoFocus
            placeholder="My workspace"
            value={value}
            required
            maxLength={80}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {!old && (
          <div className="field">
            <span>Start with a layout</span>
            <div className="choices">
              {(['Blank', 'Development', 'Research', 'Personal', 'Writing'] as Template[]).map((k) => {
                const item = templates[k]
                const I = spaceIcons[item.icon]
                return (
                  <button
                    type="button"
                    key={k}
                    aria-pressed={k === t}
                    onClick={() => {
                      if (!value || value === t) set(k === 'Blank' ? '' : k)
                      pick(k)
                      choose(item.cover)
                      symbol(item.icon)
                      toggle([...item.apps])
                    }}
                  >
                    <I size={17} />
                    {k}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="field">
          <span>Cover</span>
          <div className="covers">
            {covers.map((k) => (
              <button
                aria-label={k}
                type="button"
                key={k}
                className={'cover-' + k}
                aria-pressed={cover === k}
                onClick={() => choose(k)}
              >
                {cover === k && <Check />}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Icon</span>
          <div className="choices">
            {symbols.map((k) => {
              const I = spaceIcons[k]
              return (
                <button
                  aria-label={k}
                  type="button"
                  key={k}
                  onClick={() => symbol(k)}
                  aria-pressed={icon === k}
                >
                  <I size={19} />
                </button>
              )
            })}
          </div>
        </div>
        {!old && (
          <div className="field">
            <span>Apps</span>
            <div className="choices">
              {appIDs.map((app) => (
                <button
                  type="button"
                  aria-pressed={enabled.includes(app)}
                  key={app}
                  onClick={() =>
                    toggle((x) => (x.includes(app) ? x.filter((a) => a !== app) : [...x, app]))
                  }
                >
                  <AppIcon size={17} app={app} />
                  {apps[app][0]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="actions">
          {!old && (
            <>
              <input
                hidden
                ref={file}
                type="file"
                accept=".json"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f)
                    void readJSON(f, (json) => {
                      const a = importSpace(json)
                      addSpace(a)
                      toast('Workspace imported')
                    })
                }}
              />
              <button className="text-btn" type="button" onClick={() => file.current?.click()}>
                <Upload size={15} />
                Import
              </button>
            </>
          )}
          <div className="grow" />
          <button type="button" className="secondary" onClick={() => modal()}>
            Cancel
          </button>
          <button className="primary" disabled={!value.trim()}>
            {old ? 'Save changes' : 'Create workspace'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
import { layout, makePanel } from '../shared/domain'
export function AppDialog({ target, edge }: { target?: string; edge?: Edge }) {
  const [q, set] = useState('')
  const s = useStore()
  const a = s.spaces.find((a) => a.id === s.active)
  const found = appIDs.filter((k) => apps[k].join(' ').toLowerCase().includes(q.toLowerCase()))
  return (
    <Dialog title={s.view === 'Workspace' ? 'Add an app' : 'All apps'} wide>
      <p className="muted">Open in {a?.name || 'Quick launch'}</p>
      <input
        autoFocus
        placeholder="Find an app"
        aria-label="Find an app"
        value={q}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && found[0])
            launch(found[0], target, edge, undefined, s.view === 'Workspace')
        }}
      />
      <div className="app-picker">
        {found.map((k) => (
          <button key={k} onClick={() => launch(k, target, edge, undefined, s.view === 'Workspace')}>
            <AppIcon app={k} />
            {apps[k][0]}
          </button>
        ))}
      </div>
      {!found.length && <p>No matching apps</p>}
    </Dialog>
  )
}
export function BaseModals() {
  const m = useUI().modal
  if (!m) return null
  if (m.type === 'space') return <SpaceDialog {...m} />
  if (m.type === 'apps') return <AppDialog {...m} />
  if (m.type === 'confirm' || m.type === 'plan')
    return (
      <Dialog title={m.type === 'confirm' ? m.title : 'Review plan'}>
        {m.type === 'plan' ? (
          <>
            <p>{m.question}</p>
            <ol>
              {m.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </>
        ) : (
          <p>{m.body}</p>
        )}
        <div className="actions end">
          <button className="secondary" onClick={() => modal()}>
            Cancel
          </button>
          <button
            className="primary"
            onClick={() => {
              modal()
              m.action()
            }}
          >
            {m.type === 'plan' ? 'Run plan' : m.ok}
          </button>
        </div>
      </Dialog>
    )
  return null
}

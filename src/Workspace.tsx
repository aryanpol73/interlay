import { useState, useRef, useEffect, createContext, useContext, type DragEvent } from 'react'
import {
  ArrowLeft,
  Plus,
  LayoutGrid,
  Menu,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  X,
  Columns2,
  Rows2,
  Check,
  Expand,
  Shrink,
  GripVertical,
  Sparkles,
  Orbit,
  Square,
  AppWindow,
} from 'lucide-react'
import {
  apps,
  leaves,
  panels,
  layout,
  removePanel,
  insertPanel,
  type Leaf,
  type Tree,
  type Space,
  type Panel,
  type Edge,
} from '../shared/domain'
import {
  active,
  edit,
  modal,
  navigate,
  setUI,
  useStore,
  useUI,
  call,
  desktop,
  report,
  flush,
  toast,
} from './store'
import { AppIcon, Empty, IconButton, Menu as Popover, spaceIcons } from './ui'
import { stopAll } from './engine'
import { Tool } from './tools'
import './panels.css'
const DragContext = createContext({
  drag: '',
  setDrag: (_s: string) => {},
  menu: '',
  setMenu: (_s: string) => {},
})
export default function Workspace() {
  const s = useStore(),
    ui = useUI(),
    a = active(s)!
  const [drag, setDrag] = useState(''),
    [menu, setMenu] = useState('')
  const [full, isFull] = useState(!!document.fullscreenElement)
  const I = spaceIcons[a.icon]
  const focus = leaves(a.tree).find((b) => b.id === ui.focus)
  useEffect(() => {
    const change = () => isFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  const busy = s.missions.some((m) => ['running', 'waiting'].includes(m.state))
  return (
    <DragContext.Provider value={{ drag, setDrag, menu, setMenu }}>
      <div className="workspace">
        <div className="workspace-head">
          <IconButton
            className="mobile-btn"
            label="Navigation"
            icon={Menu}
            onClick={() => setUI({ mobile: true })}
          />
          <IconButton icon={ArrowLeft} label="Workspace hub" onClick={() => navigate('Workspace hub')} />
          <button className="space-title" onClick={() => modal({ type: 'space', id: a.id })}>
            <span className={'pin-icon tint-' + a.cover}>
              <I />
            </span>
            <b>{a.name}</b>
          </button>
          <div className="grow" />
          {busy && <IconButton icon={Square} className="danger" label="Stop all" onClick={stopAll} />}
          <IconButton
            icon={Check}
            label="Save workspace"
            onClick={() =>
              void flush()
                .then(() => toast('Workspace saved'))
                .catch(report)
            }
          />
          <IconButton icon={Orbit} label="Mission control" onClick={() => navigate('Mission control')} />
          <IconButton icon={Sparkles} label="Assistant" onClick={() => navigate('Assistant')} />
          <IconButton
            icon={LayoutGrid}
            label="Tile panels"
            onClick={() => {
              edit(a.id, (w) => {
                w.tree = layout(
                  panels(w).sort((x, y) => Number(y.app === 'terminal') - Number(x.app === 'terminal')),
                )
              })
              setUI({ focus: undefined })
            }}
          />
          <IconButton
            icon={full ? Shrink : Expand}
            label="Full screen"
            onClick={() =>
              void (
                full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
              ).catch(report)
            }
          />
          <button className="primary" onClick={() => modal({ type: 'apps' })}>
            <Plus size={16} />
            Add app
          </button>
        </div>
        <div className="desktop-grid">
          {a.tree ? (
            <Branch tree={focus || a.tree} space={a} />
          ) : (
            <Empty
              icon={AppWindow}
              title="Your workspace is ready"
              label="Add app"
              action={() => modal({ type: 'apps' })}
            >
              Open an app, then drag its tab to arrange panels.
            </Empty>
          )}
        </div>
      </div>
    </DragContext.Provider>
  )
}
function Branch({ tree: t, space: a }: { tree: Tree; space: Space }) {
  const ref = useRef<HTMLDivElement>(null)
  const { setDrag } = useContext(DragContext)
  if (t.kind === 'leaf') return <Pane group={t} space={a} />
  const row = t.dir === 'row'
  function save(n: number) {
    edit(a.id, (w) => {
      function find(v: Tree | null) {
        if (v?.kind === 'split') {
          if (v.id === t.id) v.ratio = Math.max(0.12, Math.min(0.88, n))
          else {
            find(v.first)
            find(v.second)
          }
        }
      }
      find(w.tree)
    })
  }
  return (
    <div
      className={'branch ' + t.dir}
      ref={ref}
      style={{ '--fraction': t.ratio * 100 + '%' } as React.CSSProperties}
    >
      <Branch tree={t.first} space={a} />
      <div
        className="resize"
        role="separator"
        tabIndex={0}
        aria-label="Resize panels"
        aria-orientation={row ? 'vertical' : 'horizontal'}
        aria-valuenow={Math.round(t.ratio * 100)}
        onKeyDown={(e) => {
          if (e.key.startsWith('Arrow')) {
            e.preventDefault()
            save(t.ratio + (['ArrowUp', 'ArrowLeft'].includes(e.key) ? -0.04 : 0.04))
          }
        }}
        onPointerDown={(e) => {
          e.preventDefault()
          const el = ref.current!,
            box = el.getBoundingClientRect()
          setDrag('resize')
          const ratio = (event: PointerEvent) =>
            row ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height
          const move = (event: PointerEvent) =>
            el.style.setProperty('--fraction', Math.min(88, Math.max(12, ratio(event) * 100)) + '%')
          function end(event: PointerEvent) {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', end)
            window.removeEventListener('pointercancel', end)
            setDrag('')
            if (event.type === 'pointerup') save(ratio(event))
            else el.style.setProperty('--fraction', t.kind === 'split' ? t.ratio * 100 + '%' : '50%')
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', end)
          window.addEventListener('pointercancel', end)
        }}
      />
      <Branch tree={t.second} space={a} />
    </div>
  )
}
function Pane({ group: g, space: a }: { group: Leaf; space: Space }) {
  const { drag, setDrag, menu, setMenu } = useContext(DragContext)
  const [edge, setEdge] = useState<Edge>()
  const ui = useUI()
  const active = g.tabs.find((p) => p.id === g.selected)!
  const focus = ui.focus === g.id
  function drop(e: DragEvent) {
    e.preventDefault()
    setDrag('')
    setEdge(undefined)
    const p = panels(a).find((p) => p.id === drag)
    if (!p || !edge || (g.tabs.length === 1 && g.tabs[0].id === drag)) return
    edit(a.id, (w) => {
      w.tree = insertPanel(removePanel(w.tree, drag), p, g.id, edge)
    })
  }
  function close(p: Panel) {
    if (desktop && p.app === 'browser')
      void call('browse', { space: a.id, id: p.id, action: 'close' }).catch(report)
    edit(a.id, (s) => {
      s.tree = removePanel(s.tree, p.id)
    })
    if (g.tabs.length === 1) setUI({ focus: undefined })
  }
  return (
    <section
      className="pane"
      onDragOver={(e) => {
        if (!drag) return
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect(),
          x = (e.clientX - r.x) / r.width,
          y = (e.clientY - r.y) / r.height
        setEdge(x < 0.23 ? 'left' : x > 0.77 ? 'right' : y < 0.25 ? 'top' : y > 0.75 ? 'bottom' : 'tab')
      }}
      onDrop={drop}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setEdge(undefined)
      }}
    >
      <div className="tabs">
        <div className="tab-scroll">
          {g.tabs.map((p) => (
            <button
              key={p.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', p.app)
                setDrag(p.id)
              }}
              onDragEnd={() => {
                setDrag('')
                setEdge(undefined)
              }}
              onClick={() =>
                edit(a.id, (w) => {
                  leaves(w.tree).find((l) => l.id === g.id)!.selected = p.id
                })
              }
              aria-pressed={g.selected === p.id}
            >
              <GripVertical size={13} />
              <AppIcon app={p.app} size={18} />
              {apps[p.app][0]}
            </button>
          ))}
        </div>
        <IconButton
          label="Add tab"
          icon={Plus}
          size={15}
          onClick={() => modal({ type: 'apps', target: g.id, edge: 'tab' })}
        />
        <IconButton
          label={focus ? 'Exit focus' : 'Focus panel'}
          icon={focus ? Minimize2 : Maximize2}
          size={14}
          onClick={() => setUI({ focus: focus ? undefined : g.id })}
        />
        <IconButton
          label="Panel options"
          icon={MoreHorizontal}
          size={16}
          onClick={() => setMenu(g.id)}
        />
        {menu === g.id && (
          <Popover close={() => setMenu('')}>
            <button onClick={() => modal({ type: 'apps', target: g.id, edge: 'right' })}>
              <Columns2 />
              Split right
            </button>
            <button onClick={() => modal({ type: 'apps', target: g.id, edge: 'bottom' })}>
              <Rows2 />
              Split down
            </button>
            <button onClick={() => close(active)}>
              <X />
              Close tab
            </button>
          </Popover>
        )}
      </div>
      <div className="tool">
        <Tool
          key={active.id}
          panel={active}
          space={a}
          hide={!!(drag || menu || ui.modal || ui.mobile)}
        />
      </div>
      {drag && edge && <div className={'drop ' + edge} />}
    </section>
  )
}

import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  ChevronRight,
  Command,
  Menu,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Moon,
  Square,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './style.css'
import { views } from '../shared/domain'
import {
  active,
  change,
  controls,
  desktop,
  get,
  load,
  modal,
  navigate,
  setUI,
  useStore,
  useUI,
} from './store'
import { IconButton, viewIcons, spaceIcons } from './ui'
import { Hub, BaseModals } from './Hub'
import { Assistant, Voice, Palette } from './assistant'
import { Alerts, Library } from './Library'
import { stopAll, startScheduler } from './engine'
const Workspace = lazy(() => import('./Workspace'))
const Studio = lazy(() => import('./Studio'))
function Sidebar() {
  const s = useStore()
  const ui = useUI()
  const [mac] = useState(() => /Mac/.test(navigator.platform))
  const pinned = s.spaces.filter((a) => a.pinned)
  return (
    <>
      {ui.mobile && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setUI({ mobile: false })}
        />
      )}
      <aside className={ui.mobile ? 'show' : ''}>
        <div className="brand">
          <button onClick={() => navigate('Workspace hub')}>
            <img src="./mark.svg" alt="" />
            <b>Interlay</b>
          </button>
          <IconButton
            icon={PanelLeft}
            label={s.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              if (innerWidth < 801) setUI({ mobile: false })
              else
                change((x) => {
                  x.collapsed = !x.collapsed
                })
            }}
          />
        </div>
        <button className="search-btn" onClick={() => modal({ type: 'palette' })} title="Search">
          <Search size={17} />
          <span>Search</span>
          <kbd>
            {mac ? <Command size={12} /> : 'Ctrl'} {s.shortcut}
          </kbd>
        </button>
        <nav>
          {views.slice(0, 6).map((v) => {
            const I = viewIcons[v]
            return (
              <button
                title={v}
                key={v}
                aria-current={s.view === v ? 'page' : undefined}
                onClick={() => navigate(v)}
              >
                <I />
                <span>{v}</span>
                {v === 'Mission control' && s.missions.some((m) => m.state === 'running') && (
                  <i className="dot" />
                )}
              </button>
            )
          })}
        </nav>
        <div className="pinned">
          <div className="aside-label">
            <span>Pinned</span>
            <IconButton
              icon={Plus}
              size={16}
              label="New pinned workspace"
              onClick={() => modal({ type: 'space' })}
            />
          </div>
          {pinned.map((a) => {
            const I = spaceIcons[a.icon]
            return (
              <button
                title={a.name}
                className="pin"
                key={a.id}
                aria-current={s.view === 'Workspace' && a.id === s.active ? 'page' : undefined}
                onClick={() => navigate('Workspace', a.id)}
              >
                <span className={'pin-icon tint-' + a.cover}>
                  <I />
                </span>
                <span>{a.name}</span>
              </button>
            )
          })}
          {!pinned.length && <small>Pin a workspace from its menu.</small>}
        </div>
        <div className="sidebar-bottom">
          <button
            title="Settings"
            aria-current={s.view === 'Settings' ? 'page' : undefined}
            onClick={() => navigate('Settings')}
          >
            <Settings />
            <span>Settings</span>
          </button>
          <button className="local" title="Diagnostics" onClick={() => navigate('Diagnostics')}>
            <i className="dot" />
            <span>{desktop ? 'Local desktop' : 'Local mode'}</span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
    </>
  )
}
function Top() {
  const s = useStore()
  const day = s.theme === 'day'
  const running = s.missions.some((m) => ['waiting', 'queued', 'running'].includes(m.state))
  return (
    <div className="top">
      <IconButton
        className="mobile-btn"
        icon={Menu}
        label="Navigation"
        onClick={() => setUI({ mobile: true })}
      />
      <div className="grow" />
      {running && (
        <button className="halt" onClick={stopAll}>
          <Square size={12} fill="currentColor" /> Stop all
        </button>
      )}
      <IconButton
        icon={day ? Moon : Sun}
        label={day ? 'Switch to dusk' : 'Switch to daylight'}
        onClick={() =>
          change((x) => {
            x.theme = day ? 'dusk' : 'day'
          })
        }
        size={19}
      />
      <IconButton
        icon={Bell}
        label="Notifications"
        onClick={() => modal({ type: 'alerts' })}
        size={19}
      />
      <button
        className="avatar cover-summit"
        aria-label="Profile settings"
        onClick={() => navigate('Settings')}
      >
        {s.profile?.charAt(0).toUpperCase()}
      </button>
    </div>
  )
}
function App() {
  const s = useStore(),
    ui = useUI()
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      const s = get(),
        cmd = e.ctrlKey || e.metaKey
      if (cmd && e.key.toUpperCase() === s.shortcut) {
        e.preventDefault()
        modal(controls().modal?.type === 'palette' ? undefined : { type: 'palette' })
        return
      }
      if (controls().modal) return
      if (e.key === 'Escape') setUI({ focus: undefined, mobile: false })
      if (cmd && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        modal({ type: 'space' })
      }
      if (cmd && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        modal({ type: 'apps' })
      }
      if (cmd && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        modal({ type: 'voice' })
      }
      if (e.altKey && e.key === 'Home') navigate('Workspace hub')
      if (e.altKey && s.spaces[Number(e.key) - 1]) navigate('Workspace', s.spaces[Number(e.key) - 1].id)
    }
    window.addEventListener('keydown', keyboard)
    const unsub = desktop?.subscribe((e) => {
      if (e.type === 'palette') modal({ type: 'palette' })
    })
    const stop = startScheduler()
    return () => {
      stop()
      window.removeEventListener('keydown', keyboard)
      unsub?.()
    }
  }, [])
  const view = s.view
  useEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0)
  }, [view])
  return (
    <div
      className={
        'app ' +
        (s.collapsed ? 'collapsed ' : '') +
        (ui.focus ? 'focus ' : '') +
        (view === 'Workspace' ? 'in-space ' : '') +
        (view === 'Workspace hub' ? 'home ' : '')
      }
      data-theme={s.theme}
    >
      <Sidebar />
      <main>
        {view !== 'Workspace' && <Top />}
        <Suspense fallback={<div className="loading">Opening {view}…</div>}>
          {view === 'Workspace hub' ? (
            <Hub />
          ) : view === 'Workspace' && active(s) ? (
            <Workspace key={s.active} />
          ) : view === 'Assistant' ? (
            <Assistant />
          ) : view === 'Automations' || view === 'Mission control' ? (
            <Studio />
          ) : (
            <Library />
          )}
        </Suspense>
      </main>
      <BaseModals />
      {ui.modal?.type === 'palette' && <Palette />}
      {ui.modal?.type === 'alerts' && <Alerts />}
      {ui.modal?.type === 'voice' && <Voice />}
      {ui.message && (
        <div role="status" className="toast">
          {ui.message}
          <IconButton icon={X} label="Dismiss" size={14} onClick={() => setUI({ message: '' })} />
        </div>
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
load()
  .then(() => root.render(<App />))
  .catch((e) =>
    root.render(
      <div className="loading">
        Unable to load saved data. {String(e)}
        <button onClick={() => location.reload()}>Retry</button>
      </div>,
    ),
  )

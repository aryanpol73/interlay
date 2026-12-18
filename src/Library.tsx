import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Trash2,
  Sun,
  Moon,
  Download,
  Bell,
  History,
  ChevronRight,
  Activity,
  Lock,
  CalendarCheck,
} from 'lucide-react'
import { appIDs, apps, providers, type AppID, type State } from '../shared/domain'
import {
  dateKey,
  useStore,
  navigate,
  launch,
  call,
  change,
  report,
  download,
  confirm,
  desktop,
  toast,
  setUI,
} from './store'
import { AppIcon, Dialog, Header, Empty, IconButton } from './ui'
import { releaseHandle } from './services'
import { System } from './System'
import './library.css'
const when = (at: number) => new Date(at).toLocaleString()
export function Alerts() {
  const s = useStore()
  const alerts = s.missions.filter((m) => ['waiting', 'failed', 'interrupted'].includes(m.state))
  const tasks = s.proactive
    ? s.spaces.flatMap((a) =>
        a.tasks.filter((t) => !t.done && t.date && t.date <= dateKey()).map((t) => ({ a, t })),
      )
    : []
  return (
    <Dialog title="Notifications">
      <div className="feed">
        {alerts.map((m) => (
          <button
            key={m.id}
            onClick={() => {
              setUI({ mission: m.id })
              navigate('Mission control')
            }}
          >
            <Activity />
            <span>
              {m.flow.name} · {m.state}
            </span>
            <ChevronRight />
          </button>
        ))}
        {tasks.map(({ a, t }) => (
          <button
            key={t.id}
            onClick={() => {
              navigate('Workspace', a.id)
              launch('tasks')
            }}
          >
            <CalendarCheck />
            <span>
              {t.text} · {t.date}
            </span>
            <ChevronRight />
          </button>
        ))}
        {!alerts.length && !tasks.length && (
          <Empty icon={Bell} title="You're all caught up">
            Approvals, interrupted missions and due tasks will appear here.
          </Empty>
        )}
      </div>
    </Dialog>
  )
}
function Settings() {
  const s = useStore()
  const [key, set] = useState(''),
    [saved, status] = useState(false)
  const [voices, options] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    const refresh = () => options(window.speechSynthesis?.getVoices() || [])
    refresh()
    window.speechSynthesis?.addEventListener('voiceschanged', refresh)
    if (desktop)
      void call('system', {})
        .then((m) => status(m.key))
        .catch(report)
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', refresh)
  }, [])
  function setting<K extends keyof State>(k: K, v: State[K]) {
    change((d) => {
      d[k] = v
    })
  }
  function toggle(k: 'remember' | 'proactive' | 'speak', title: string) {
    return (
      <label className="setting">
        {title}
        <input type="checkbox" checked={s[k]} onChange={(e) => setting(k, e.target.checked)} />
      </label>
    )
  }
  async function saveKey(value: string) {
    try {
      await call('key', { value })
      set('')
      status(!!value)
      toast(value ? 'Key saved to secure storage' : 'Key deleted')
    } catch (e) {
      report(e)
    }
  }
  return (
    <div className="settings">
      <section>
        <h3>Profile & appearance</h3>
        <label className="setting">
          Display name
          <input
            maxLength={45}
            placeholder="Your first name"
            value={s.profile}
            onChange={(e) => setting('profile', e.target.value)}
          />
        </label>
        <div className="setting">
          Theme
          <div className="choices">
            {(['dusk', 'day'] as const).map((t) => (
              <button key={t} aria-pressed={s.theme === t} onClick={() => setting('theme', t)}>
                {t === 'day' ? (
                  <>
                    <Sun size={16} />
                    Daylight
                  </>
                ) : (
                  <>
                    <Moon size={16} />
                    Dusk
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
        <label className="setting">
          Command palette
          <select
            value={s.shortcut}
            onChange={(e) => {
              const key = e.target.value as State['shortcut']
              setting('shortcut', key)
              if (desktop)
                call('shortcut', { key })
                  .then((ok) => {
                    if (!ok) toast('Global shortcut unavailable. In-app shortcut still works.')
                  })
                  .catch(report)
            }}
          >
            {['K', 'P', 'J'].map((k) => (
              <option value={k} key={k}>
                Ctrl / ⌘ + {k}
              </option>
            ))}
          </select>
        </label>
        <small>Add Shift for the desktop-wide shortcut. Alt + Home returns to the hub.</small>
      </section>
      <section>
        <h3>Assistant & voice</h3>
        <label className="setting">
          Model provider
          <select
            value={s.provider}
            onChange={(e) =>
              change((d) => {
                d.provider = e.target.value as State['provider']
                d.model = ''
              })
            }
          >
            {providers.map((p) => (
              <option key={p} disabled={!desktop && p !== providers[0]}>
                {p}
              </option>
            ))}
          </select>
        </label>
        {!desktop && <p>Open Interlay Desktop for local models and encrypted API key storage.</p>}
        {s.provider !== 'Offline commands' && (
          <>
            <label className="setting">
              Model name
              <input
                placeholder={s.provider === 'Ollama' ? 'e.g. llama3.2' : 'OpenAI model ID'}
                value={s.model}
                maxLength={120}
                onChange={(e) => setting('model', e.target.value)}
              />
            </label>
            <p>
              {s.provider === 'Ollama'
                ? 'Uses the Ollama service at 127.0.0.1 on port 11434.'
                : 'Each cloud request requires your approval. Your prompt and workspace summary will be sent to OpenAI.'}
            </p>
          </>
        )}
        {(s.provider === 'OpenAI' || saved) && (
          <div className="row">
            {!saved && (
              <input
                aria-label="OpenAI key"
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => set(e.target.value)}
              />
            )}
            <button
              className="secondary"
              disabled={!saved && !key}
              onClick={() => saveKey(saved ? '' : key)}
            >
              {saved ? 'Delete OpenAI key' : 'Store key'}
            </button>
          </div>
        )}
        <label className="setting">
          Transcription
          <select
            value={s.speech}
            onChange={(e) => setting('speech', e.target.value as State['speech'])}
          >
            <option>System</option>
            <option disabled={!desktop}>Whisper</option>
          </select>
        </label>
        {s.speech === 'Whisper' && <p>Start the whisper.cpp server locally on port 8080.</p>}
        {toggle('speak', 'Read replies aloud')}
        {s.speak && (
          <label className="setting">
            Voice
            <select value={s.voice} onChange={(e) => setting('voice', e.target.value)}>
              <option value="">System default</option>
              {voices.map((v) => (
                <option key={v.voiceURI}>{v.name}</option>
              ))}
            </select>
          </label>
        )}
      </section>
      <section>
        <h3>Memory & permissions</h3>
        {toggle('proactive', 'Show reminders for due tasks')}
        {toggle('remember', 'Keep recent activity on this device')}
        <p>
          Notes, chat and workflow runs stay on this device. Avoid entering secrets in commands or notes.
          Manage activity records in Activity.
        </p>
        {s.spaces
          .filter((a) => a.root)
          .map((a) => (
            <div className="setting" key={a.id}>
              {a.name} · {a.root!.name}
              <button
                className="secondary"
                onClick={() =>
                  confirm(
                    'Revoke folder access?',
                    'Disconnect this folder from all linked workspaces.',
                    'Revoke',
                    async () => {
                      try {
                        if (desktop) await call('revoke', { token: a.root!.token })
                        else releaseHandle(a.root!.token)
                        change((d) => {
                          for (const w of d.spaces) if (w.root?.token === a.root?.token) delete w.root
                        })
                      } catch (e) {
                        report(e)
                      }
                    },
                  )
                }
              >
                Revoke
              </button>
            </div>
          ))}
        <div className="actions">
          <button className="secondary" onClick={() => navigate('Activity')}>
            <History size={16} />
            Activity
          </button>
          <button className="secondary" onClick={() => navigate('Diagnostics')}>
            <Activity size={16} />
            Diagnostics
          </button>
        </div>
      </section>
    </div>
  )
}
function ActivityPage() {
  const s = useStore()
  const [q, set] = useState('')
  const rows = s.history.filter((h) => h.text.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <Header title="Activity" subtitle="Recent actions saved on this device.">
        <button
          className="secondary"
          onClick={() =>
            download('interlay-activity', {
              history: s.history,
              messages: s.messages,
              missions: s.missions,
            })
          }
        >
          <Download size={15} />
          Export
        </button>
        <button
          className="secondary"
          onClick={() =>
            confirm(
              'Clear activity?',
              'Delete activity, conversation and completed mission records. Active missions will be kept.',
              'Clear',
              () =>
                change((d) => {
                  d.history = []
                  d.messages = []
                  d.usage = {}
                  d.missions = d.missions.filter((m) =>
                    ['running', 'waiting', 'paused'].includes(m.state),
                  )
                }),
            )
          }
        >
          <Trash2 size={15} />
          Clear
        </button>
      </Header>
      <input
        value={q}
        placeholder="Search activity"
        aria-label="Search activity"
        onChange={(e) => set(e.target.value)}
      />
      <div className="feed">
        {rows.map((h) => (
          <div key={h.id}>
            <History size={16} />
            <span>{h.text}</span>
            <small>{when(h.at)}</small>
            <IconButton
              icon={Trash2}
              label="Delete event"
              size={14}
              onClick={() =>
                change((d) => {
                  d.history = d.history.filter((x) => x.id !== h.id)
                })
              }
            />
          </div>
        ))}
      </div>
      {!rows.length && (
        <Empty icon={History} title={q ? 'No matches' : 'No activity yet'}>
          Your workspace actions will appear here.
        </Empty>
      )}
    </>
  )
}
function status(app: AppID) {
  if (app === 'windows' && (!desktop || !navigator.platform.startsWith('Win'))) return 'Windows only'
  if (!desktop && ['git', 'terminal'].includes(app)) return 'Desktop only'
  if (!desktop && app === 'files' && !('showDirectoryPicker' in window)) return 'Browser unsupported'
  if (!desktop && ['browser', 'system', 'editor'].includes(app)) return 'Limited'
  return 'Available'
}
export function Library() {
  const s = useStore()
  const [q, set] = useState('')
  const v = s.view
  return (
    <div className="page library">
      {v === 'Settings' ? (
        <>
          <Header title="Settings" />
          <Settings />
        </>
      ) : v === 'Activity' ? (
        <ActivityPage />
      ) : v === 'Diagnostics' ? (
        <>
          <Header title="Diagnostics" subtitle={desktop ? 'Interlay Desktop' : 'Browser edition'} />
          <div className="settings">
            <section>
              <h3>System</h3>
              <System />
            </section>
            <section>
              <h3>Local storage</h3>
              <p>
                {desktop ? 'SQLite · schema 1' : 'Browser local storage'} · {s.spaces.length} workspaces
                · {s.flows.length} automations · {s.missions.length} missions
              </p>
              <p>Saved state · {(new Blob([JSON.stringify(s)]).size / 1024).toFixed(1)} KB</p>
              <p>
                Page loaded in {Math.round(performance.getEntriesByType('navigation')[0]?.duration || 0)}{' '}
                ms
              </p>
            </section>
            <section>
              <h3>Access</h3>
              <p>
                {s.spaces.filter((a) => a.root).length} linked workspace folders · {s.provider}
              </p>
              <button className="secondary" onClick={() => navigate('Settings')}>
                Review permissions
              </button>
            </section>
          </div>
        </>
      ) : (
        <>
          <Header title="Integrations" subtitle="Apps and tools for your workspaces." />
          <input
            value={q}
            placeholder="Find an integration"
            aria-label="Find an integration"
            onChange={(e) => set(e.target.value)}
          />
          <div className="catalog">
            {appIDs
              .filter((k) => apps[k].join(' ').toLowerCase().includes(q.toLowerCase()))
              .map((k) => (
                <article key={k}>
                  <div className="row">
                    <AppIcon app={k} />
                    <div>
                      <h3>{apps[k][0]}</h3>
                      <small>{status(k)}</small>
                    </div>
                    <span className="grow" />
                    <IconButton
                      label={'Open ' + apps[k][0]}
                      icon={ArrowUpRight}
                      onClick={() => launch(k)}
                    />
                  </div>
                  <p>{apps[k][1]}</p>
                  <small className="row">
                    <Lock size={13} />
                    {apps[k][3]}
                  </small>
                </article>
              ))}
          </div>
        </>
      )}
    </div>
  )
}

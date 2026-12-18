import { useEffect, useState, lazy, Suspense } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  Eye,
  PenLine,
  Volume2,
  AppWindow,
  ChevronLeft,
  StopCircle,
} from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { apps, appIDs, type AppID, type Space, uid, widgets } from '../shared/domain'
import { call, desktop, dateKey, edit, launch, modal, errorText, confirm } from './store'
import { useNow, Empty, IconButton, AppIcon } from './ui'
import { Browser, Editor, Files, Terminal, Git, type Props } from './project'
import { System } from './System'
import type { Win } from '../shared/bridge'
const PDF = lazy(() => import('./PDF'))
export function Notes({ space: a }: Props) {
  const [preview, show] = useState(false)
  const [speaking, speak] = useState(false)
  return (
    <div className="column-tool notes">
      <div className="tool-bar">
        <small className="grow">Markdown · {a.notes.length} characters</small>
        <IconButton
          label="Read aloud"
          icon={speaking ? StopCircle : Volume2}
          disabled={!window.speechSynthesis}
          onClick={() => {
            speechSynthesis.cancel()
            if (speaking) {
              speak(false)
              return
            }
            const voice = new SpeechSynthesisUtterance(a.notes)
            voice.onend = voice.onerror = () => speak(false)
            voice.onstart = () => speak(true)
            speechSynthesis.speak(voice)
          }}
        />
        <IconButton
          icon={preview ? PenLine : Eye}
          label={preview ? 'Edit' : 'Preview'}
          onClick={() => show(!preview)}
        />
      </div>
      {preview ? (
        <div
          className="markdown"
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(marked.parse(a.notes, { async: false }), {
              FORBID_TAGS: [
                'img',
                'form',
                'style',
                'iframe',
                'video',
                'audio',
                'svg',
                'math',
                'input',
                'button',
              ],
              FORBID_ATTR: ['style', 'href', 'id', 'name'],
            }),
          }}
        />
      ) : (
        <textarea
          autoFocus
          value={a.notes}
          placeholder="Start writing…"
          aria-label="Notes"
          maxLength={1000000}
          onChange={(e) =>
            edit(a.id, (w) => {
              w.notes = e.target.value
            })
          }
        />
      )}
    </div>
  )
}
function Tasks({
  space: a,
  date = '',
  inputOnly = false,
  listOnly = false,
}: {
  space: Space
  date?: string
  inputOnly?: boolean
  listOnly?: boolean
}) {
  const [text, set] = useState('')
  const tasks = a.tasks.filter((t) => !date || t.date === date)
  return (
    <div className="tasks">
      {!listOnly && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            if (!text.trim()) return
            edit(a.id, (w) => {
              w.tasks.push({ id: uid(), text: text.trim(), done: false, date })
            })
            set('')
          }}
        >
          <input
            aria-label="New task"
            value={text}
            maxLength={500}
            onChange={(e) => set(e.target.value)}
            placeholder="Add a task…"
          />
          <IconButton icon={Plus} label="Add task" type="submit" />
        </form>
      )}
      {!inputOnly &&
        tasks.map((t) => (
          <div className="task" key={t.id}>
            <input
              type="checkbox"
              checked={t.done}
              aria-label={'Complete ' + t.text}
              onChange={() =>
                edit(a.id, (w) => {
                  w.tasks.find((o) => o.id === t.id)!.done = !t.done
                })
              }
            />
            <span className={t.done ? 'done' : ''}>{t.text}</span>
            <input
              aria-label="Due date"
              type="date"
              value={t.date}
              onChange={(e) =>
                edit(a.id, (w) => {
                  w.tasks.find((o) => o.id === t.id)!.date = e.target.value
                })
              }
            />
            <IconButton
              size={15}
              label="Remove task"
              icon={Trash2}
              onClick={() =>
                confirm('Delete task?', t.text, 'Delete', () =>
                  edit(a.id, (w) => {
                    w.tasks = w.tasks.filter((o) => o.id !== t.id)
                  }),
                )
              }
            />
          </div>
        ))}
      {!tasks.length && !inputOnly && <p>{date ? 'Nothing planned for this date.' : 'No tasks yet.'}</p>}
    </div>
  )
}
function Calendar({ space: a }: Props) {
  const [date, pick] = useState(new Date()),
    y = date.getFullYear(),
    m = date.getMonth()
  const n = new Date(y, m + 1, 0).getDate(),
    first = new Date(y, m, 1).getDay()
  return (
    <div className="calendar">
      <div className="row">
        <IconButton
          icon={ArrowLeft}
          label="Previous month"
          onClick={() => pick(new Date(y, m - 1, 1))}
        />
        <strong className="grow">
          {date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </strong>
        <IconButton icon={ArrowRight} label="Next month" onClick={() => pick(new Date(y, m + 1, 1))} />
      </div>
      <div className="days">
        {'SMTWTFS'.split('').map((k, i) => (
          <small key={i}>{k}</small>
        ))}
        {Array.from({ length: first + n }, (_, i) => {
          const d = new Date(y, m, i - first + 1)
          return i < first ? (
            <i key={i} />
          ) : (
            <button key={i} aria-pressed={dateKey(date) === dateKey(d)} onClick={() => pick(d)}>
              {d.getDate()}
              {a.tasks.some((t) => t.date === dateKey(d) && !t.done) && <i className="dot" />}
            </button>
          )
        })}
      </div>
      <Tasks space={a} date={dateKey(date)} />
    </div>
  )
}
function Calculator() {
  const [v, set] = useState('0'),
    [prev, put] = useState(0),
    [op, choose] = useState(''),
    [replace, reset] = useState(true)
  function press(k: string) {
    const n = Number(v)
    if (k === 'C') {
      set('0')
      put(0)
      choose('')
      reset(true)
    } else if (k === '±') set(String(-n))
    else if (k === '%') set(String(n / 100))
    else if (/[0-9.]/.test(k)) {
      if (!replace && k === '.' && v.includes('.')) return
      set(replace || v === '0' ? (k === '.' ? '0.' : k) : (v + k).slice(0, 15))
      reset(false)
    } else {
      const value =
        replace || !op
          ? n
          : op === '+'
            ? prev + n
            : op === '−'
              ? prev - n
              : op === '×'
                ? prev * n
                : prev / n
      set(Number.isFinite(value) ? String(Number(value.toPrecision(12))) : 'Error')
      put(value)
      choose(k === '=' ? '' : k)
      reset(true)
    }
  }
  return (
    <div className="calc">
      <output>{v}</output>
      {'C±%÷789×456−123+0.='.split('').map((k) => (
        <button key={k} onClick={() => press(k)} aria-pressed={op === k}>
          {k}
        </button>
      ))}
    </div>
  )
}
function Board(props: Props) {
  const a = props.space
  const [type, select] = useState<(typeof widgets)[number]>('Task progress'),
    [app, set] = useState<AppID>('notes')
  const now = useNow(1000)
  const [audio, url] = useState('')
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio)
    },
    [audio],
  )
  return (
    <div className="board">
      <div className="row">
        <select aria-label="Widget" value={type} onChange={(e) => select(e.target.value as typeof type)}>
          {widgets.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
        {type === 'App launcher' && (
          <select value={app} onChange={(e) => set(e.target.value as AppID)}>
            {appIDs.map((k) => (
              <option key={k} value={k}>
                {apps[k][0]}
              </option>
            ))}
          </select>
        )}
        <IconButton
          icon={Plus}
          label="Add widget"
          disabled={a.widgets.length >= 32}
          onClick={() =>
            edit(a.id, (s) => {
              s.widgets.push({ type, id: uid(), app })
            })
          }
        />
      </div>
      {a.widgets.map((w, i) => (
        <section key={w.id}>
          <div className="row">
            <b className="grow">{w.type}</b>
            <IconButton
              icon={ChevronLeft}
              label="Move up"
              disabled={!i}
              onClick={() =>
                edit(a.id, (s) => {
                  s.widgets.splice(i - 1, 0, ...s.widgets.splice(i, 1))
                })
              }
            />
            <IconButton
              label="Remove widget"
              icon={Trash2}
              onClick={() =>
                edit(a.id, (s) => {
                  s.widgets.splice(i, 1)
                })
              }
            />
          </div>
          {w.type === 'Task progress' ? (
            <progress value={a.tasks.filter((t) => t.done).length} max={a.tasks.length || 1} />
          ) : w.type === 'Task list' ? (
            <Tasks space={a} listOnly />
          ) : w.type === 'Task input' ? (
            <Tasks space={a} inputOnly />
          ) : w.type === 'Note preview' ? (
            <p>{a.notes.slice(0, 700) || 'Empty note'}</p>
          ) : w.type === 'App launcher' ? (
            <button className="secondary" onClick={() => launch(w.app)}>
              <AppIcon app={w.app} size={20} />
              {apps[w.app][0]}
            </button>
          ) : w.type === 'Clock' ? (
            <h2>{now.toLocaleTimeString()}</h2>
          ) : w.type === 'Memory' ? (
            <System />
          ) : w.type === 'File list' ? (
            <Files {...props} />
          ) : w.type === 'Search' ? (
            <button className="secondary" onClick={() => modal({ type: 'palette' })}>
              Search Interlay
            </button>
          ) : (
            <>
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) url(URL.createObjectURL(f))
                }}
              />
              {audio && <audio controls src={audio} />}
            </>
          )}
        </section>
      ))}
    </div>
  )
}
function Windows() {
  const [wins, set] = useState<Win[]>([]),
    [err, error] = useState('')
  function act(action: 'list' | 'left' | 'right' | 'focus' | 'launch', handle?: string) {
    call('windows', { action, handle })
      .then(set)
      .catch((e) => error(errorText(e)))
  }
  if (!desktop || !navigator.platform.startsWith('Win'))
    return (
      <Empty icon={AppWindow} title="Requires Windows desktop">
        Manage external windows in the Windows app.
      </Empty>
    )
  return (
    <div className="board">
      <div className="row">
        <button className="primary" onClick={() => act('list')}>
          List windows
        </button>
        <button className="secondary" onClick={() => act('launch')}>
          Launch app
        </button>
      </div>
      {err && <p>{err}</p>}
      {wins.map((w) => (
        <section className="row" key={w.handle}>
          <button className="clip" onClick={() => act('focus', w.handle)}>
            {w.title}
          </button>
          <IconButton label="Left half" icon={ArrowLeft} onClick={() => act('left', w.handle)} />
          <IconButton label="Right half" icon={ArrowRight} onClick={() => act('right', w.handle)} />
        </section>
      ))}
    </div>
  )
}
const tools = {
  files: Files,
  browser: Browser,
  editor: Editor,
  notes: Notes,
  tasks: Tasks,
  terminal: Terminal,
  git: Git,
  pdf: PDF,
  calculator: Calculator,
  system: System,
  calendar: Calendar,
  board: Board,
  windows: Windows,
}
export function Tool(p: Props) {
  const Adapter = tools[p.panel.app]
  return (
    <Suspense fallback={<p>Opening tool…</p>}>
      <Adapter {...p} />
    </Suspense>
  )
}

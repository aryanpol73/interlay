import { useEffect, useState, useRef } from 'react'
import {
  ArrowUpRight,
  Trash2,
  Plus,
  Sparkles,
  Volume2,
  Folder,
  Check,
  Workflow,
  FileText,
  Settings,
} from 'lucide-react'
import {
  apps,
  appIDs,
  views,
  panels,
  uid,
  createSpace,
  clean,
  insertPanel,
  removePanel,
  type Template,
} from '../shared/domain'
import {
  active,
  addSpace,
  call,
  change,
  confirm,
  desktop,
  edit,
  errorText,
  get,
  launch,
  modal,
  navigate,
  panelEdit,
  setUI,
  useStore,
  useUI,
} from './store'
import { intervene, runFlow, terminalMission } from './engine'
import { step, makeFlow, modelActions, stepTypes, analysisFlow } from '../shared/flow'
import { connected, list, model } from './services'
import { AppIcon, Dialog, Header, IconButton, Orb, Prompt, spaceIcons, viewIcons } from './ui'
export { Voice } from './Voice'
let request = ''
function say(text: string, role: 'assistant' | 'user' = 'assistant') {
  text = clean(text)
  change((s) => {
    s.messages.push({ id: uid(), role, text, at: Date.now() })
    if (s.messages.length > 120) s.messages.shift()
  })
  if (role === 'assistant' && get().speak && window.speechSynthesis) {
    speechSynthesis.cancel()
    const msg = new SpeechSynthesisUtterance(text)
    msg.voice = speechSynthesis.getVoices().find((v) => v.name === get().voice) || null
    speechSynthesis.speak(msg)
  }
}
function target() {
  let a = active()
  if (!a) {
    a = get().spaces.find((w) => w.name === 'Personal') || get().spaces[0]
    if (!a) {
      a = createSpace('Personal')
      addSpace(a)
    }
  }
  return a
}
function offline(q: string): boolean {
  const lower = q.toLowerCase(),
    s = get()
  const analyze = q.match(/^(?:analyze|analyse|investigate|compare)\s+(.+)$/i)
  if (analyze && s.provider !== 'Offline commands' && s.model) {
    const topic = clean(q).slice(0, 2000)
    modal({
      type: 'plan',
      question: topic,
      steps: [
        'Ask a planner and critic independently using ' + s.model + '.',
        'Review their reports and synthesize a recommendation.',
        'Ask before adding the result to ' + (active()?.name || 'workspace') + ' notes.',
      ],
      action: () => runFlow(analysisFlow(topic, target().id)),
    })
    return true
  }
  if (/^(pause|stop) all/.test(lower)) {
    for (const m of s.missions)
      if (m.state === 'running') intervene(m.id, lower.startsWith('pause') ? 'pause' : 'cancel')
    say('Updated active missions.')
    navigate('Mission control')
    return true
  }
  if (/what are my agents|show (my )?(agents|missions)|mission control/.test(lower)) {
    say(s.missions.filter((m) => m.state === 'running').length + ' running missions.')
    navigate('Mission control')
    return true
  }
  if (/\b(workspace|space)\b/.test(lower) && /\b(create|build|make|new|set up)\b/.test(lower)) {
    const t: Template = /dev|cod(e|ing)|project|repo/.test(lower)
      ? 'Development'
      : /research|study|college/.test(lower)
        ? 'Research'
        : /writ/.test(lower)
          ? 'Writing'
          : /personal/.test(lower)
            ? 'Personal'
            : 'Blank'
    const match = q.match(/(?:named|called|for)\s+["']?(.+?)(?:["']| and | with |$)/i)
    const name =
      (match?.[1] || t)
        .replace(/^(my|a) /i, '')
        .replace(/[.!]$/, '')
        .trim()
        .slice(0, 80) || t
    const a = createSpace(t, name[0].toUpperCase() + name.slice(1))
    addSpace(a)
    say(
      'Created ' +
        a.name +
        ' with ' +
        panels(a).length +
        ' apps.' +
        (t === 'Development' ? ' Choose a project folder in Files to run a command.' : ''),
    )
    return true
  }
  const space = s.spaces.find((a) => lower.includes(a.name.toLowerCase()))
  if (
    space &&
    /^(open|switch|go to|resume)/.test(lower) &&
    (/workspace/.test(lower) || lower === 'open ' + space.name.toLowerCase())
  ) {
    navigate('Workspace', space.id)
    say('Opened ' + space.name + '.')
    return true
  }
  if (/^continue|^resume/.test(lower) && active()) {
    navigate('Workspace', s.active)
    return true
  }
  const task = q.match(/^(?:create|add|new)\s+(?:a\s+)?(?:new\s+)?task(?:\s+to|:)?\s*(.*)$/i)
  if (task) {
    const a = target(),
      text = task[1].slice(0, 500)
    navigate('Workspace', a.id)
    launch('tasks')
    if (text)
      edit(a.id, (w) => {
        w.tasks.push({ text, id: uid(), done: false, date: '' })
      })
    say(text ? 'Added a task in ' + a.name + '.' : 'Opened Tasks.')
    return true
  }
  if (/^run (automation|workflow)/.test(lower)) {
    const f = s.flows.find((f) => lower.includes(f.name.toLowerCase()))
    if (f)
      modal({
        type: 'plan',
        question: f.name,
        steps: f.steps.map((v) => stepTypes[v.kind][0] + ' ' + v.value),
        action: () => runFlow(f),
      })
    else navigate('Automations')
    return true
  }
  if (/^(run |start (the |my )?(project|development server|dev server))/.test(lower)) {
    const a = target()
    navigate('Workspace', a.id)
    launch('terminal')
    if (connected(a) && desktop)
      terminalMission(a, lower.startsWith('run ') ? q.slice(4) : 'npm run dev')
    else {
      launch('files')
      say('Choose a folder in Interlay Desktop before running commands.')
    }
    return true
  }
  if (/^(open|launch|show|move|put|bring)/.test(lower)) {
    const found = appIDs.filter((k) => lower.includes(k) || lower.includes(apps[k][0].toLowerCase()))
    if (found.length) {
      const a = active() || s.spaces.find((w) => w.name === 'Quick launch')
      if (found.length === 1 && !/left|right|beside/.test(lower)) {
        launch(found[0])
        say('Opened ' + apps[found[0]][0] + '.')
        return true
      }
      const w = a || createSpace('Blank', 'Quick launch')
      if (!a) addSpace(w)
      edit(w.id, (d) => {
        for (const app of found) {
          const p = panels(d).find((p) => p.app === app) || { id: uid(), app }
          d.tree = insertPanel(
            removePanel(d.tree, p.id),
            p,
            undefined,
            lower.includes('left') ? 'left' : 'right',
          )
        }
      })
      navigate('Workspace', w.id)
      say('Arranged apps in ' + w.name + '.')
      return true
    }
    const view = views.find((v) => lower.endsWith(v.toLowerCase()) && v !== 'Workspace')
    if (view) {
      navigate(view)
      return true
    }
  }
  return false
}
export async function send(raw: string, analysis = false) {
  const q = raw.trim()
  if (!q || request) return
  modal()
  if (!analysis) say(/^run /i.test(q) ? 'Run a command' : q, 'user')
  else say('Inspect selected terminal output', 'user')
  try {
    if (!analysis && offline(q)) return
    navigate('Assistant')
    if (get().provider === 'Offline commands') {
      say(
        'Offline commands can open apps, arrange panels and create workspaces or tasks. For open-ended questions, connect Ollama or OpenAI in Settings.',
      )
      return
    }
    const id = uid()
    request = id
    setUI({ pending: true })
    const { answer, tokens } = await model(q, id, active())
    if (request !== id) return
    if (!analysis && answer.trim().startsWith('{')) {
      const plan = modelActions.parse(JSON.parse(answer))
      const actions = plan.actions.map((a) =>
        a.kind === 'open' ? step('open', '', a.app) : step(a.kind, a.value),
      )
      say('Review the proposed actions before running them.')
      modal({
        type: 'plan',
        question: q,
        steps: actions.map((a) => stepTypes[a.kind][0] + ' · ' + (a.value || apps[a.app][0])),
        action: () => runFlow(makeFlow(q.slice(0, 80), actions, target().id)),
      })
    } else say(answer + (tokens ? '\n\n' + tokens + ' tokens' : ''))
  } catch (e) {
    if (request || !analysis) say('Unable to complete the request. ' + errorText(e))
  } finally {
    request = ''
    setUI({ pending: false })
  }
}
export function Assistant() {
  const s = useStore(),
    ui = useUI()
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = log.current
    if (el) el.scrollTop = el.scrollHeight
  }, [s.messages, ui.pending])
  return (
    <div className="page assistant">
      <Header title="Assistant" subtitle={s.provider + (active(s) ? ' · ' + active(s)?.name : '')}>
        <IconButton icon={Settings} label="Model settings" onClick={() => navigate('Settings')} />
        <IconButton
          icon={Volume2}
          label="Stop speaking"
          onClick={() => window.speechSynthesis?.cancel()}
        />
        <IconButton
          icon={Trash2}
          label="Clear conversation"
          onClick={() =>
            confirm('Clear conversation?', 'Delete your local message history.', 'Clear', () =>
              change((x) => {
                x.messages = []
              }),
            )
          }
        />
      </Header>
      <div ref={log} className="chat">
        {!s.messages.length ? (
          <div className="intro">
            <Orb size={90} />
            <h2>What would you like to do?</h2>
            <div className="choices">
              {[
                'Create a development workspace',
                'Open notes beside the browser',
                'What are my agents doing?',
                ...(s.model ? ['Analyze my project plan'] : []),
              ].map((q) => (
                <button key={q} onClick={() => send(q)}>
                  {q}
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          s.messages.map((m) => (
            <div className={'bubble ' + m.role} key={m.id}>
              {m.role === 'assistant' && <Orb size={27} />}
              <div>{m.text}</div>
            </div>
          ))
        )}
        {ui.pending && (
          <div className="row">
            <Orb />
            Waiting for {s.provider}…
            <button
              className="secondary"
              onClick={() => {
                void call('stop', { id: request })
                request = ''
                setUI({ pending: false })
              }}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
      <Prompt onSend={send} />
    </div>
  )
}
export function fuzzy(s: string, q: string) {
  s = s.toLowerCase()
  q = q.toLowerCase().trim()
  if (!q) return true
  let i = 0
  for (const c of s) if (c === q[i] && ++i === q.length) return true
  return false
}
export function Palette() {
  const s = useStore(),
    a = active(s)
  const [q, set] = useState(''),
    [index, pick] = useState(0),
    [files, setFiles] = useState<string[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (a?.root && connected(a))
      void list(a.root.token, '')
        .then((fs) => setFiles(fs.filter((f) => !f.directory).map((f) => f.name)))
        .catch(() => {})
  }, [a?.id])
  const actions = [
    { name: 'New workspace', group: 'Command', icon: <Plus />, run: () => modal({ type: 'space' }) },
    ...s.spaces.map((w) => {
      const I = spaceIcons[w.icon]
      return { name: w.name, group: 'Workspace', icon: <I />, run: () => navigate('Workspace', w.id) }
    }),
    ...appIDs.map((k) => ({
      name: apps[k][0],
      group: 'App',
      icon: <AppIcon app={k} size={23} />,
      run: () => launch(k),
    })),
    ...views.slice(0, -1).map((v) => {
      const I = viewIcons[v]
      return { name: v, group: 'View', icon: <I />, run: () => navigate(v) }
    }),
    ...s.flows.map((f) => ({
      name: f.name,
      group: 'Automation',
      icon: <Workflow />,
      run: () => {
        setUI({ flow: f.id })
        navigate('Automations')
      },
    })),
    ...s.spaces.flatMap((w) => [
      ...w.tasks.map((t) => ({
        name: t.text,
        group: 'Task',
        icon: <Check />,
        run: () => {
          navigate('Workspace', w.id)
          launch('tasks')
        },
      })),
      ...w.notes
        .split('\n')
        .filter(Boolean)
        .map((line) => ({
          name: line,
          group: 'Notes',
          icon: <FileText />,
          run: () => {
            navigate('Workspace', w.id)
            launch('notes')
          },
        })),
    ]),
    ...files.map((path) => ({
      name: path,
      group: 'File',
      icon: <Folder />,
      run: () => {
        if (a) {
          const id = launch(path.endsWith('.pdf') ? 'pdf' : 'editor')
          panelEdit(a.id, id, (p) => {
            p.path = path
          })
        }
      },
    })),
  ]
    .filter((x) => fuzzy(x.name, q))
    .sort(
      (x, y) =>
        Number(y.name.toLowerCase().includes(q.toLowerCase())) -
        Number(x.name.toLowerCase().includes(q.toLowerCase())),
    )
    .slice(0, 80)
  if (q.trim())
    actions.push({
      name: 'Ask Interlay · ' + q,
      group: 'Assistant',
      icon: <Sparkles />,
      run: () => send(q),
    })
  useEffect(() => {
    scroll.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <Dialog title="Command palette" wide>
      <input
        autoFocus
        aria-label="Search commands"
        value={q}
        placeholder="Search apps, workspaces, commands…"
        onChange={(e) => {
          set(e.target.value)
          pick(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            pick((index + (e.key === 'ArrowDown' ? 1 : -1) + actions.length) % actions.length)
          }
          if (e.key === 'Enter') actions[index]?.run()
        }}
      />
      <div className="palette" ref={scroll}>
        {actions.map((item, i) => (
          <button key={i} aria-selected={index === i} onClick={item.run}>
            {item.icon}
            <span className="clip">{item.name}</span>
            <small>{item.group}</small>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

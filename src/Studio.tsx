import { useState, useRef } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  Position,
  MarkerType,
  type Node,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Download,
  History,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCw,
  Save,
  SkipForward,
  Square,
  Trash2,
  Upload,
  Workflow,
  CodeXml,
  BookOpen,
} from 'lucide-react'
import { type Flow, type Step, type Mission, appIDs, apps, kinds, uid } from '../shared/domain'
import { makeFlow, step, stepTypes, validate, roleFor } from '../shared/flow'
import {
  active,
  change,
  confirm,
  download,
  navigate,
  readJSON,
  report,
  setUI,
  toast,
  useStore,
  useUI,
  log,
} from './store'
import { intervene, runFlow, stopAll } from './engine'
import { Header, IconButton, Empty, AppIcon, Dialog } from './ui'
import './studio.css'
const starters = [
  {
    name: 'Project startup',
    icon: CodeXml,
    cover: 'summit',
    steps: () => [step('open', '', 'files'), step('open', '', 'browser'), step('open', '', 'terminal')],
  },
  {
    name: 'Research session',
    icon: BookOpen,
    cover: 'lake',
    steps: () => [step('open', '', 'browser'), step('open', '', 'notes')],
  },
  {
    name: 'Focus timer',
    icon: Clock,
    cover: 'coast',
    steps: () => [step('delay', '300'), step('notify', 'Five minutes complete')],
  },
]
function select(id?: string) {
  setUI({ flow: id })
  navigate('Automations')
}
function add(f: Flow) {
  change((d) => {
    d.flows.push(f)
    log(d, 'Created automation · ' + f.name)
  })
  select(f.id)
}
function run(f: Flow, single = false) {
  try {
    runFlow(f, single)
  } catch (e) {
    report(e)
  }
}
function Graph({
  flow,
  mission,
  onChange,
  selected,
  choose,
}: {
  flow: Flow
  mission?: Mission
  onChange?: (f: Flow) => void
  selected?: string
  choose: (id: string) => void
}) {
  const state = useStore()
  const nodes: Node[] = flow.steps.map((s) => {
    const result = mission?.results[s.id],
      kind = stepTypes[s.kind]
    return {
      id: s.id,
      position: { x: s.x, y: s.y },
      targetPosition: Position.Left,
      sourcePosition: Position.Right,
      className: (result?.state || '') + (selected === s.id ? ' picked' : ''),
      data: {
        label: (
          <div className="node">
            <div className="row">
              {s.kind === 'open' ? (
                <AppIcon app={s.app} size={21} />
              ) : s.kind === 'trigger' ? (
                <Play size={17} />
              ) : (
                <Workflow size={17} />
              )}
              <b>{kind[0]}</b>
            </div>
            <small>
              {result
                ? roleFor(s) + ' · ' + result.state
                : s.kind === 'open'
                  ? apps[s.app][0]
                  : s.value || kind[1]}
            </small>
          </div>
        ),
      },
    }
  })
  const edges: Edge[] = flow.steps.flatMap((s) =>
    s.needs.map((source) => ({
      id: source + s.id,
      source,
      target: s.id,
      animated: mission?.results[s.id]?.state === 'running',
      markerEnd: { type: MarkerType.ArrowClosed },
    })),
  )
  return (
    <div className="graph">
      <ReactFlow
        key={flow.id}
        className={state.theme === 'day' ? 'light' : 'dark'}
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ maxZoom: 1.1, padding: 0.18 }}
        minZoom={0.14}
        nodesConnectable={!!onChange}
        nodesDraggable={!!onChange}
        deleteKeyCode={null}
        onNodesChange={(changes) => {
          if (!onChange) return
          const next = changes.applyTo(nodes)
          if (
            next.some(
              (n, i) => n.position.x !== nodes[i].position.x || n.position.y !== nodes[i].position.y,
            )
          )
            onChange({ ...flow, steps: flow.steps.map((s, i) => ({ ...s, ...next[i].position })) })
        }}
        onNodeClick={(_, n) => choose(n.id)}
        onConnect={({ source, target }) => {
          if (!onChange || source === target) return
          onChange({
            ...flow,
            steps: flow.steps.map((s) =>
              s.id === target && !s.needs.includes(source) ? { ...s, needs: [...s.needs, source] } : s,
            ),
          })
        }}
        onEdgeClick={(_, e) => {
          if (onChange)
            onChange({
              ...flow,
              steps: flow.steps.map((s) =>
                s.id === e.target ? { ...s, needs: s.needs.filter((id) => id !== e.source) } : s,
              ),
            })
        }}
      >
        <Background color="var(--strong)" gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
function Editor({ source }: { source: Flow }) {
  const state = useStore()
  const [f, set] = useState(source),
    [id, choose] = useState(source.steps[1]?.id || source.steps[0]?.id),
    [kind, pick] = useState<Step['kind']>('open'),
    [history, show] = useState(false)
  const selected = f.steps.find((s) => s.id === id)
  function patch(change: Partial<Step>) {
    set({ ...f, steps: f.steps.map((s) => (s.id === id ? { ...s, ...change } : s)) })
  }
  function addNode() {
    const s = step(kind)
    const from = selected || f.steps.at(-1)
    s.needs = from ? [from.id] : []
    s.x = (from?.x || 0) + 230
    s.y = (from?.y || 0) + f.steps.filter((n) => from && n.needs.includes(from.id)).length * 125
    set({ ...f, steps: [...f.steps, s] })
    choose(s.id)
  }
  function save(start?: 'run' | 'step') {
    try {
      const next = validate({
        ...f,
        space: f.space || active(state)?.id || state.spaces[0]?.id,
        next: f.interval ? Date.now() + f.interval * 60000 : undefined,
      })
      change((d) => {
        d.versions.unshift(source)
        d.versions.length = Math.min(40, d.versions.length)
        d.flows[d.flows.findIndex((v) => v.id === source.id)] = next
        log(d, 'Saved automation · ' + next.name)
      })
      set(next)
      if (start) run(next, start === 'step')
      else toast('Automation saved')
    } catch (e) {
      report(e)
    }
  }
  return (
    <div className="page studio">
      <div className="studio-tools">
        <IconButton
          icon={ArrowLeft}
          label="All automations"
          onClick={() => {
            if (JSON.stringify(f) !== JSON.stringify(source))
              confirm('Discard changes?', 'Unsaved edits will be lost.', 'Discard', () => select())
            else select()
          }}
        />
        <input
          value={f.name}
          aria-label="Automation name"
          maxLength={80}
          onChange={(e) => set({ ...f, name: e.target.value })}
        />
        <span className="grow" />
        <IconButton icon={History} label="Saved versions" onClick={() => show(true)} />
        <IconButton
          label="Export automation"
          icon={Download}
          onClick={() => download(f.name, { ...f, space: undefined, next: undefined, interval: 0 })}
        />
        <button className="secondary" onClick={() => save()}>
          <Save size={16} />
          Save
        </button>
        <button className="secondary" onClick={() => save('step')}>
          <SkipForward size={16} />
          Step
        </button>
        <button className="primary" onClick={() => save('run')}>
          <Play size={16} />
          Run
        </button>
      </div>
      <div className="studio-body">
        <Graph flow={f} onChange={set} selected={id} choose={choose} />
        <div className="box form inspector">
          <h3>Automation</h3>
          <label>
            Target workspace
            <select
              value={f.space || active()?.id || state.spaces[0]?.id}
              onChange={(e) => set({ ...f, space: e.target.value })}
            >
              {state.spaces.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Repeat every (minutes, 0 for manual)
            <input
              type="number"
              min="0"
              max="525600"
              value={f.interval}
              onChange={(e) => set({ ...f, interval: +e.target.value })}
            />
          </label>
          <small>Schedules run while Interlay is open.</small>
          <div className="row">
            <select
              value={kind}
              aria-label="Step type"
              onChange={(e) => pick(e.target.value as typeof kind)}
            >
              {kinds.slice(1).map((k) => (
                <option key={k} value={k}>
                  {stepTypes[k][0]}
                </option>
              ))}
            </select>
            <IconButton
              icon={Plus}
              disabled={f.steps.length >= 32}
              label="Append step"
              onClick={addNode}
            />
          </div>
          <hr />
          {selected && (
            <>
              <div className="row">
                <h3 className="grow">{stepTypes[selected.kind][0]}</h3>
                {selected.kind !== 'trigger' && (
                  <IconButton
                    icon={Trash2}
                    label="Remove step"
                    onClick={() => {
                      set({
                        ...f,
                        steps: f.steps
                          .filter((s) => s.id !== id)
                          .map((s) => ({ ...s, needs: s.needs.filter((dep) => dep !== id) })),
                      })
                      choose(f.steps[0].id)
                    }}
                  />
                )}
              </div>
              {selected.kind === 'open' ? (
                <label>
                  App
                  <select value={selected.app} onChange={(e) => patch({ app: e.target.value as AppID })}>
                    {appIDs.map((k) => (
                      <option key={k} value={k}>
                        {apps[k][0]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                selected.kind !== 'trigger' && (
                  <label>
                    {stepTypes[selected.kind][2]}
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={selected.value}
                      onChange={(e) => patch({ value: e.target.value })}
                    />
                  </label>
                )
              )}
              {selected.kind !== 'trigger' && (
                <label>
                  Depends on
                  {f.steps
                    .filter((s) => s.id !== id)
                    .map((n) => (
                      <span key={n.id} className="row">
                        <input
                          type="checkbox"
                          checked={selected.needs.includes(n.id)}
                          onChange={(e) =>
                            patch({
                              needs: e.target.checked
                                ? [...selected.needs, n.id]
                                : selected.needs.filter((k) => k !== n.id),
                            })
                          }
                        />
                        {stepTypes[n.kind][0]} {n.kind === 'open' ? apps[n.app][0] : ''}
                      </span>
                    ))}
                </label>
              )}
            </>
          )}
          <small>
            Drag between ports to connect steps. Click a link to remove it. Use {'{{input}}'} for
            preceding text in a message. Commands always require confirmation.
          </small>
        </div>
      </div>
      {history && (
        <Dialog title="Saved versions" onClose={() => show(false)}>
          <div className="feed">
            {state.versions
              .filter((v) => v.id === f.id)
              .map((v, i) => (
                <button
                  key={i}
                  onClick={() => {
                    set(v)
                    show(false)
                  }}
                >
                  {v.name} · {v.steps.length} steps · {i + 1} saves ago
                </button>
              ))}
          </div>
          <button className="secondary" onClick={() => show(false)}>
            Back to editor
          </button>
        </Dialog>
      )}
    </div>
  )
}
import type { AppID } from '../shared/domain'
function Automations() {
  const s = useStore(),
    ui = useUI(),
    file = useRef<HTMLInputElement>(null)
  const f = s.flows.find((f) => f.id === ui.flow)
  if (f) return <Editor key={f.id} source={f} />
  return (
    <div className="page">
      <Header title="Automations" subtitle="Connect apps and actions in a reusable workflow.">
        <input
          type="file"
          hidden
          ref={file}
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f)
              void readJSON(f, (raw) =>
                add({ ...validate(raw), id: uid(), interval: 0, space: undefined, next: undefined }),
              )
            e.target.value = ''
          }}
        />
        <button className="secondary" onClick={() => file.current?.click()}>
          <Upload size={15} />
          Import
        </button>
        <button className="primary" onClick={() => add(makeFlow('New automation', [step('open')]))}>
          <Plus size={15} />
          New automation
        </button>
      </Header>
      <div className="section-head">
        <h2>Start from a template</h2>
      </div>
      <div className="space-grid">
        {starters.map((t) => (
          <button
            key={t.name}
            className={'starter cover-' + t.cover}
            onClick={() => add(makeFlow(t.name, t.steps()))}
          >
            <t.icon />
            {t.name}
            <ArrowRight size={18} />
          </button>
        ))}
      </div>
      <div className="section-head saved">
        <h2>Saved automations</h2>
      </div>
      {s.flows.length ? (
        <div className="feed">
          {s.flows.map((f) => (
            <div key={f.id}>
              <Workflow size={19} />
              <button className="clip" onClick={() => select(f.id)}>
                {f.name}
              </button>
              <small>
                {f.steps.length} steps · {f.interval ? 'Every ' + f.interval + 'm' : 'Manual'}
              </small>
              <IconButton
                icon={Trash2}
                label="Delete automation"
                onClick={() =>
                  confirm(
                    'Delete automation?',
                    'Remove ' + f.name + ' and its schedule.',
                    'Delete',
                    () =>
                      change((d) => {
                        d.flows = d.flows.filter((a) => a.id !== f.id)
                        d.versions = d.versions.filter((a) => a.id !== f.id)
                      }),
                  )
                }
              />
              <button className="secondary" onClick={() => select(f.id)}>
                Edit
              </button>
              <button className="primary" onClick={() => run(f)}>
                <Play size={15} />
                Run
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty icon={Workflow} title="No saved automations">
          Choose a template to start building.
        </Empty>
      )}
    </div>
  )
}
function MissionView({ m }: { m: Mission }) {
  const [selected, choose] = useState(''),
    [time, seek] = useState<number>()
  const steps = Object.values(m.results).sort((a, b) => a.at - b.at)
  const playback = time !== undefined
  const shown = playback
    ? {
        ...m,
        results: Object.fromEntries(
          Object.entries(m.results).map(([id, r]) => [
            id,
            r.at <= time ? r : { ...r, state: 'queued' as const, detail: '' },
          ]),
        ),
      }
    : m
  return (
    <div className="mission-detail">
      <div className="actions">
        <h3 className="grow">{m.flow.name}</h3>
        <span className={'status ' + m.state}>{m.state}</span>
        {!playback && (
          <>
            {m.state === 'running' && (
              <button className="secondary" onClick={() => intervene(m.id, 'pause')}>
                <Pause size={15} />
                Pause queue
              </button>
            )}
            {m.state === 'paused' && (
              <>
                <button className="secondary" onClick={() => intervene(m.id, 'step')}>
                  Step
                </button>
                <button className="primary" onClick={() => intervene(m.id, 'resume')}>
                  Resume
                </button>
              </>
            )}
            {['running', 'waiting', 'paused'].includes(m.state) && (
              <button className="secondary" onClick={() => intervene(m.id, 'cancel')}>
                Cancel
              </button>
            )}
            {['interrupted', 'failed', 'cancelled'].includes(m.state) && (
              <button
                className="secondary"
                onClick={() =>
                  confirm(
                    'Retry unfinished actions?',
                    'Completed steps will be kept. Check whether interrupted commands already had side effects.',
                    'Retry',
                    () => intervene(m.id, 'retry'),
                  )
                }
              >
                <RotateCw size={14} />
                Retry
              </button>
            )}
          </>
        )}
        <IconButton
          icon={History}
          label="History playback"
          onClick={() => seek(playback ? undefined : m.created)}
        />
        <IconButton
          icon={Save}
          label="Save as automation"
          onClick={() => add({ ...m.flow, id: uid(), interval: 0, next: undefined })}
        />
      </div>
      {playback && (
        <label className="row">
          History only
          <input
            type="range"
            min={m.created}
            max={steps.at(-1)!.at}
            value={time}
            onChange={(e) => seek(+e.target.value)}
          />
          <button onClick={() => seek(undefined)}>Exit playback</button>
        </label>
      )}
      <Graph flow={m.flow} mission={shown} selected={selected} choose={choose} />
      <h3>Execution log</h3>
      {m.flow.steps.map((s) => {
        const r = shown.results[s.id]
        return (
          <div className={'result ' + (s.id === selected ? 'selected' : '')} key={s.id}>
            <div className="row">
              <span className={'status ' + r.state}>{r.state}</span>
              <b>{stepTypes[s.kind][0]}</b>
              <small className="grow">{roleFor(s)}</small>
              <small>{new Date(r.at).toLocaleTimeString()}</small>
            </div>
            {s.value && <pre>{s.value}</pre>}
            {r.detail && <pre>{r.detail}</pre>}
            {r.tokens !== undefined && <small>{r.tokens} model tokens</small>}
            {!playback && r.state === 'waiting' && (
              <div className="actions">
                <button className="primary" onClick={() => intervene(m.id, 'approve', s.id)}>
                  Approve
                </button>
                <button className="secondary" onClick={() => intervene(m.id, 'reject', s.id)}>
                  Reject
                </button>
              </div>
            )}
            {!playback && ['queued', 'running'].includes(r.state) && (
              <button className="text-btn" onClick={() => intervene(m.id, 'cancel', s.id)}>
                Cancel step
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
function Missions() {
  const s = useStore(),
    ui = useUI()
  const m = s.missions.find((m) => m.id === ui.mission) || s.missions[0]
  return (
    <div className="page studio">
      <Header
        title="Mission control"
        subtitle="Monitor actions, review approvals and resume interrupted work."
      >
        {s.missions.some((m) => ['running', 'waiting', 'paused'].includes(m.state)) && (
          <button className="secondary danger" onClick={stopAll}>
            <Square size={14} />
            Stop all
          </button>
        )}
        <button className="primary" onClick={() => select()}>
          <Workflow size={16} />
          Automations
        </button>
      </Header>
      {!m ? (
        <Empty
          icon={Orbit}
          title="No missions yet"
          action={() => navigate('Assistant')}
          label="Open assistant"
        >
          Run an automation or a project command to inspect its steps here.
        </Empty>
      ) : (
        <div className="mission-grid">
          <div className="mission-list">
            {s.missions.map((v) => (
              <button key={v.id} aria-pressed={m.id === v.id} onClick={() => setUI({ mission: v.id })}>
                <b>{v.flow.name}</b>
                <small>{new Date(v.created).toLocaleString()}</small>
                <span className={'status ' + v.state}>{v.state}</span>
              </button>
            ))}
          </div>
          <MissionView key={m.id} m={m} />
        </div>
      )}
    </div>
  )
}
export default function Studio() {
  return useStore().view === 'Automations' ? <Automations /> : <Missions />
}

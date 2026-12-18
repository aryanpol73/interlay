import {
  type Flow,
  type Mission,
  type Step,
  type Space,
  apps,
  clean,
  uid,
  panels,
} from '../shared/domain'
import { available, createMission, stepTypes, variables, makeFlow, step } from '../shared/flow'
import {
  get,
  change,
  flush,
  log,
  report,
  errorText,
  setUI,
  navigate,
  toast,
  launch,
  call,
  desktop,
  active,
} from './store'
import { model, runCommand } from './services'
const inflight = new Map<string, { controller: AbortController; request: string }>()
const pick = (id: string) => get().missions.find((m) => m.id === id)
function modify(id: string, fn: (m: Mission) => void) {
  change((s) => {
    const m = s.missions.find((m) => m.id === id)
    if (m) fn(m)
  })
}
function finish(
  id: string,
  k: string,
  state: 'done' | 'failed' | 'skipped' | 'cancelled',
  detail: string,
  tokens?: number,
) {
  change((s) => {
    const m = s.missions.find((m) => m.id === id)
    if (!m || ['cancelled', 'done'].includes(m.state)) return
    const r = m.results[k]
    if (r.state === 'cancelled') return
    Object.assign(r, { state, detail: clean(detail).slice(0, 8000), tokens, at: Date.now() })
    log(
      s,
      m.flow.name + ' · ' + stepTypes[m.flow.steps.find((st) => st.id === k)!.kind][0] + ' · ' + state,
    )
    if (m.single && state === 'done' && Object.values(m.results).some((item) => item.state === 'queued'))
      m.state = 'paused'
  })
  queueMicrotask(() => tick(id))
}
function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout)
        reject(Error('Cancelled'))
      },
      { once: true },
    )
  })
}
async function execute(id: string, s: Step) {
  const key = id + s.id,
    request = uid(),
    controller = new AbortController()
  inflight.set(key, { request, controller })
  modify(id, (m) => {
    const r = m.results[s.id]
    r.state = s.kind === 'approval' ? 'waiting' : 'running'
    r.at = Date.now()
    r.attempt++
  })
  let timeout: number | undefined
  try {
    await flush()
    const m = pick(id)!
    if (controller.signal.aborted || m.state === 'cancelled' || m.results[s.id].state === 'cancelled')
      return
    const a = get().spaces.find((a) => a.id === m.space)
    if (!a) throw Error('Target workspace is missing.')
    const { input, value } = variables(m, s)
    let detail = value,
      tokens
    switch (s.kind) {
      case 'trigger':
        detail = a.name
        break
      case 'open':
        launch(s.app, undefined, undefined, a.id)
        detail = 'Opened ' + apps[s.app][0]
        break
      case 'task':
      case 'note': {
        if (s.kind === 'task' && a.tasks.length >= 5000) throw Error('Task limit reached.')
        if (s.kind === 'task' && value.length > 500) throw Error('Task exceeds 500 characters.')
        if (s.kind === 'note' && a.notes.length + value.length >= 1_000_000)
          throw Error('Note exceeds 1 MB.')
        change((st) => {
          const space = st.spaces.find((w) => w.id === a.id)!
          if (s.kind === 'task') space.tasks.push({ id: uid(), text: value, date: '', done: false })
          else space.notes += (space.notes ? '\n' : '') + value
          space.updated = Date.now()
        })
        break
      }
      case 'command':
        if (!panels(a).some((p) => p.app === 'terminal')) launch('terminal', undefined, undefined, a.id)
        timeout = window.setTimeout(
          () => {
            void call('stop', { id: request })
          },
          8 * 3600 * 1000,
        )
        detail = await runCommand(a, value, request)
        break
      case 'ai': {
        const reply = await model(value, request, a)
        detail = reply.answer
        tokens = reply.tokens
        break
      }
      case 'delay':
        await sleep(+value * 1000, controller.signal)
        detail = input
        break
      case 'condition':
        if (!input.includes(value)) {
          finish(id, s.id, 'skipped', 'No match')
          return
        }
        detail = input
        break
      case 'transform':
        detail =
          value === 'uppercase'
            ? input.toUpperCase()
            : value === 'lowercase'
              ? input.toLowerCase()
              : input.trim()
        break
      case 'repeat':
        detail = Array(+value).fill(input).join('\n')
        break
      case 'notify':
        toast(value)
        break
      case 'approval':
        toast('Approval needed in Mission control')
        return
    }
    finish(id, s.id, 'done', detail, tokens)
  } catch (e) {
    if (!controller.signal.aborted) finish(id, s.id, 'failed', errorText(e))
  } finally {
    clearTimeout(timeout)
    inflight.delete(key)
    queueMicrotask(() => tick(id))
  }
}
function tick(id: string) {
  const m = pick(id)
  if (!m || m.state !== 'running') return
  const { ready, skip } = available(m)
  if (skip.length) {
    for (const s of skip) finish(id, s.id, 'skipped', 'Prerequisite not met')
    return
  }
  const statuses = Object.values(m.results).map((r) => r.state)
  const running = statuses.filter((r) => r === 'running').length
  if (!ready.length && !running) {
    const state = statuses.includes('waiting')
      ? 'waiting'
      : statuses.includes('failed')
        ? 'failed'
        : statuses.includes('cancelled')
          ? 'cancelled'
          : 'done'
    modify(id, (d) => {
      d.state = state
    })
    return
  }
  if (m.single && running) return
  const slots = Math.min(m.single ? 1 : 3 - running, 8 - inflight.size)
  for (const st of ready.slice(0, Math.max(0, slots))) void execute(id, st)
}
export function runFlow(
  flow: Flow,
  single = false,
  show = true,
  space = flow.space || active()?.id || get().spaces[0]?.id,
) {
  if (!space || !get().spaces.some((a) => a.id === space)) throw Error('Select a workspace first.')
  if (get().missions.filter((m) => ['running', 'waiting', 'paused'].includes(m.state)).length >= 8)
    throw Error('Finish an active mission first.')
  const m = createMission(flow, space, single)
  change((s) => {
    s.missions.unshift(m)
    if (s.missions.length > 100)
      s.missions = s.missions.filter(
        (m, i) => i < 100 || ['running', 'waiting', 'paused'].includes(m.state),
      )
    log(s, 'Started ' + flow.name)
  })
  if (show) {
    setUI({ mission: m.id })
    navigate('Mission control')
  }
  tick(m.id)
  return m.id
}
export function terminalMission(a: Space, command: string) {
  return runFlow(
    makeFlow('Terminal · ' + a.name.slice(0, 62), [step('command', command)], a.id),
    false,
    false,
  )
}
export function intervene(
  id: string,
  action: 'cancel' | 'pause' | 'resume' | 'step' | 'retry' | 'approve' | 'reject',
  key?: string,
) {
  const m = pick(id)
  if (!m) return
  if (action === 'retry' && Object.values(m.results).some((r) => r.attempt >= 5 && r.state !== 'done')) {
    toast('Retry limit reached. Review the automation before a new run.')
    return
  }
  if (action === 'cancel') {
    for (const s of m.flow.steps) {
      if (key && s.id !== key) continue
      const job = inflight.get(id + s.id)
      if (job) {
        job.controller.abort()
        if (desktop) void call('stop', { id: job.request }).catch(report)
      }
    }
    modify(id, (m) => {
      for (const [k, r] of Object.entries(m.results))
        if ((!key || k === key) && ['running', 'waiting', 'queued', 'interrupted'].includes(r.state))
          r.state = 'cancelled'
      m.state = key ? 'running' : 'cancelled'
    })
  } else if (action === 'pause')
    modify(id, (m) => {
      m.state = 'paused'
    })
  else if (action === 'approve' || action === 'reject') {
    if (!key || m.results[key]?.state !== 'waiting') return
    modify(id, (m) => {
      m.state = 'running'
    })
    const selected = m.flow.steps.find((s) => s.id === key)!
    const input = variables(m, selected).input
    finish(
      id,
      key,
      action === 'approve' ? 'done' : 'failed',
      action === 'approve' ? input || 'Approved' : 'Declined',
    )
  } else {
    modify(id, (m) => {
      m.single = action === 'step'
      if (action === 'retry') {
        for (const r of Object.values(m.results))
          if (['failed', 'interrupted', 'skipped', 'cancelled'].includes(r.state)) {
            r.state = 'queued'
            r.detail = ''
          }
      }
      m.state = 'running'
    })
  }
  change((s) => log(s, m.flow.name + ' · ' + action))
  tick(id)
}
export function stopAll() {
  for (const m of get().missions)
    if (['running', 'waiting', 'paused'].includes(m.state)) intervene(m.id, 'cancel')
  change((s) => {
    for (const f of s.flows) {
      f.interval = 0
      delete f.next
    }
  })
  window.speechSynthesis?.cancel()
  toast('Missions stopped and schedules disabled')
}
export function startScheduler() {
  const timer = setInterval(() => {
    for (const f of get().flows)
      if (f.interval > 0 && f.next && Date.now() >= f.next) {
        change((s) => {
          s.flows.find((a) => a.id === f.id)!.next = Date.now() + f.interval * 60000
        })
        if (
          !get().missions.some(
            (m) => m.flow.id === f.id && ['running', 'waiting', 'paused'].includes(m.state),
          )
        )
          try {
            runFlow(f, false, false)
          } catch (e) {
            report(e)
          }
      }
    for (const m of get().missions) if (m.state === 'running') tick(m.id)
  }, 1000)
  return () => clearInterval(timer)
}

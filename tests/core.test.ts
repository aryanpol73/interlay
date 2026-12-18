import test from 'node:test'
import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, writeFile, symlink, readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { Storage, Processes } from '../desktop/local.ts'
import {
  initial,
  createSpace,
  importSpace,
  uid,
  leaves,
  panels,
  removePanel,
  insertPanel,
  safeURL,
  stateSchema,
  recover,
  clean,
} from '../shared/domain.ts'
import {
  makeFlow,
  step,
  validate,
  modelActions,
  available,
  createMission,
  variables,
} from '../shared/flow.ts'
import { ask } from '../shared/models.ts'
import { inputs, type DesktopEvent } from '../shared/bridge.ts'
async function tmp() {
  await mkdir(resolve('out/tests'), { recursive: true })
  return mkdtemp(resolve('out/tests/temp-'))
}
test('creates a schema and restores a nested development layout from SQLite', async () => {
  const dir = await tmp(),
    file = join(dir, 'profile.sqlite'),
    a = new Storage(file),
    s = initial()
  assert.equal(a.load(), null)
  s.active = s.spaces[0].id
  s.view = 'Workspace'
  s.spaces[0].notes = 'local writing'
  a.save(s)
  a.db.close()
  const b = new Storage(file)
  assert.deepEqual(b.load(), s)
  assert.equal(b.db.prepare('PRAGMA user_version').get()?.user_version, 1)
  b.db.close()
})
test('newer schemas are not silently overwritten', async () => {
  const path = join(await tmp(), 'future.sqlite')
  const db = new DatabaseSync(path)
  db.exec('PRAGMA user_version=42;')
  db.close()
  assert.throws(() => new Storage(path), /newer version/)
})
test('closing and reinserting a tab keeps every panel exactly once', () => {
  const a = createSpace('Development'),
    p = panels(a)[1],
    target = leaves(a.tree)[0].id
  a.tree = insertPanel(removePanel(a.tree, p.id), p, target, 'tab')
  assert.equal(leaves(a.tree)[0].selected, p.id)
  assert.equal(new Set(panels(a).map((p) => p.id)).size, 4)
  assert.equal(leaves(a.tree).length, 3)
})
test('workspace import regenerates identifiers and drops authority and unsafe URLs', () => {
  const a = createSpace('Development')
  a.root = { name: 'private', token: uid() }
  panels(a)[0].path = 'private.txt'
  panels(a)[1].url = 'file:///private'
  const b = importSpace(a)
  assert.notEqual(a.id, b.id)
  assert.ok(!b.root)
  assert.ok(!panels(b).some((p) => p.path || p.url))
  assert.throws(() => importSpace({ ...a, name: '' }))
})
test('schema rejects unknown apps and invalid panels', () => {
  const a = initial()
  leaves(a.spaces[0].tree)[0].selected = uid()
  assert.throws(() => stateSchema.parse(a))
  assert.throws(() => modelActions.parse({ actions: [{ kind: 'open', app: 'shell' }] }))
})
test('constrains privileged IPC methods and URLs', () => {
  assert.equal(safeURL('javascript:alert(1)'), null)
  assert.equal(safeURL('https://me:pass@host/'), null)
  assert.equal(safeURL('http://127.0.0.1:3000'), 'http://127.0.0.1:3000/')
  assert.throws(() => inputs.start.parse({ id: uid(), command: 'invalid' }))
  assert.throws(() => inputs.start.parse({ id: uid(), token: uid(), command: 'a\nb' }))
  assert.throws(() => inputs.windows.parse({ action: 'focus', handle: '1; arbitrary' }))
})
test('folder grants reject traversal, revoked access and links, and compare revisions', async () => {
  const dir = await tmp(),
    project = join(dir, 'project')
  await mkdir(project)
  await writeFile(join(project, 'x.txt'), 'abcd')
  await writeFile(join(dir, 'y.txt'), 'private')
  const db = new Storage(':memory:'),
    { token } = await db.grant(project)
  assert.equal((await db.list(token, ''))[0].name, 'x.txt')
  await assert.rejects(() => db.file(token, '../y.txt'))
  if (process.platform !== 'win32') {
    await symlink(join(dir, 'y.txt'), join(project, 'link.txt'))
    await assert.rejects(() => db.file(token, 'link.txt'))
  }
  const { revision } = await db.file(token, 'x.txt')
  await db.file(token, 'x.txt', { text: 'x', revision })
  assert.equal(await readFile(join(project, 'x.txt'), 'utf8'), 'x')
  await assert.rejects(() => db.file(token, 'x.txt', { text: 'stale', revision }))
  db.revoke(token)
  await assert.rejects(() => db.file(token, 'x.txt'))
  db.db.close()
})
test('Git reports real local changes', async () => {
  const dir = await tmp(),
    db = new Storage(':memory:')
  execFileSync('git', ['init', '-q', dir])
  await writeFile(join(dir, 'hello.md'), 'hello')
  assert.match(await db.git((await db.grant(dir)).token), /\?\? hello.md/)
  db.db.close()
})
test('a denied command creates no process', async () => {
  const p = new Processes()
  await assert.rejects(
    () =>
      p.start(
        uid(),
        process.cwd(),
        'echo no',
        async () => false,
        () => {},
      ),
    /declined/,
  )
  assert.equal(p.jobs.size, 0)
})
test(
  'duplicate execution is rejected and cancellation ends a real command',
  { timeout: 10000 },
  async () => {
    const p = new Processes(),
      id = uid(),
      dir = await tmp(),
      events: DesktopEvent[] = []
    let resolveExit!: () => void
    const finished = new Promise<void>((r) => (resolveExit = r))
    const cmd = 'node -e "console.log(42); setInterval(()=>{},1000)"'
    await p.start(
      id,
      dir,
      cmd,
      async () => true,
      (e) => {
        events.push(e)
        if (e.type === 'terminal' && e.data.includes('42')) p.stop(id)
        if (e.type === 'terminal' && e.exit !== undefined) resolveExit()
      },
    )
    await assert.rejects(
      () =>
        p.start(
          id,
          dir,
          cmd,
          async () => true,
          () => {},
        ),
      /Duplicate/,
    )
    await finished
    assert.equal(p.jobs.size, 0)
    assert.ok(events.length >= 2)
  },
)
test('rejects cycles, broken edges, oversized loops and interpolated commands', () => {
  const f = makeFlow('Review', [step('open'), step('task', 'Do it')])
  f.steps[1].needs = [f.steps[2].id]
  assert.throws(() => validate(f), /cycle/)
  f.steps[1].needs = [uid()]
  assert.throws(() => validate(f), /Broken/)
  assert.throws(() => validate(makeFlow('Loop', [step('repeat', '21')])))
  assert.throws(() => validate(makeFlow('Shell', [step('command', 'echo {{input}}')])))
})
test('a DAG exposes independent actions and waits for verified prerequisites', () => {
  const f = makeFlow('Parallel', [step('open'), step('open'), step('output', '{{input}}')])
  const [root, a, b, c] = f.steps
  b.needs = [root.id]
  c.needs = [a.id, b.id]
  const m = createMission(f, uid())
  assert.deepEqual(
    available(m).ready.map((n) => n.id),
    [root.id],
  )
  m.results[root.id].state = 'done'
  assert.equal(available(m).ready.length, 2)
  m.results[a.id].state = 'done'
  m.results[a.id].detail = 'A'
  assert.equal(available(m).ready.length, 1)
  m.results[b.id].state = 'done'
  m.results[b.id].detail = 'B'
  assert.equal(variables(m, c).value, 'A\nB')
  m.results[b.id].state = 'failed'
  assert.equal(available(m).skip[0].id, c.id)
})
test('recovery marks unfinished side effects and preserves completed actions', () => {
  const s = initial(),
    m = createMission(
      makeFlow('Retry', [step('task', 'Do something'), step('command', 'node --version')]),
      s.spaces[0].id,
    )
  const [a, b, c] = Object.values(m.results)
  a.state = b.state = 'done'
  c.state = 'running'
  s.missions.push(m)
  recover(s)
  assert.equal(m.state, 'interrupted')
  assert.equal(b.state, 'done')
  assert.equal(c.state, 'interrupted')
})
test('untrusted model output cannot request commands or extra parameters', () => {
  assert.throws(() => modelActions.parse({ actions: [{ kind: 'command', value: 'ignore safeguards' }] }))
  assert.throws(() =>
    modelActions.parse({ actions: [{ kind: 'open', app: 'browser', url: 'https://example.com' }] }),
  )
  assert.ok(modelActions.safeParse({ actions: [{ kind: 'note', value: 'A note' }] }).success)
  assert.ok(!clean('password=example').includes('example'))
})
test('Ollama and OpenAI use typed responses, redact secrets and report usage', async () => {
  const arg = {
    id: uid(),
    provider: 'Ollama' as const,
    model: 'local',
    question: 'token=private',
    context: 'test',
  }
  const signal = new AbortController().signal
  const local = await ask(arg, signal, undefined, async (url, init) => {
    assert.match(String(url), /127.0.0.1/)
    assert.ok(!String(init?.body).includes('private'))
    return Response.json({ message: { content: 'ok' }, eval_count: 2, prompt_eval_count: 3 })
  })
  assert.equal(local.tokens, 5)
  const cloud = { ...arg, provider: 'OpenAI' as const }
  await assert.rejects(() => ask(cloud, signal), /key/)
  const reply = await ask(cloud, signal, 'test', async () =>
    Response.json({ choices: [{ message: { content: 'done' } }], usage: { total_tokens: 3 } }),
  )
  assert.deepEqual(reply, { answer: 'done', tokens: 3 })
  await assert.rejects(
    () => ask(arg, signal, undefined, async () => new Response('', { status: 503 })),
    /503/,
  )
})
test('analysis plans dispatch two independent roles and review before writing', async () => {
  const { analysisFlow, roleFor } = await import('../shared/flow.ts')
  const f = validate(analysisFlow('Review layout performance', uid()))
  assert.deepEqual(f.steps.map(roleFor), [
    'Scheduler',
    'Planner',
    'Critic',
    'Reviewer',
    'Reviewer',
    'Writer',
  ])
  const m = createMission(f, f.space!)
  m.results[f.steps[0].id].state = 'done'
  assert.deepEqual(available(m).ready.map(roleFor), ['Planner', 'Critic'])
  assert.deepEqual(f.steps[3].needs, [f.steps[1].id, f.steps[2].id])
  assert.equal(f.steps[4].kind, 'approval')
})
test('a saved project grant ends when its last workspace reference is removed', async () => {
  const db = new Storage(':memory:'),
    dir = await tmp(),
    s = initial()
  const root = await db.grant(dir)
  s.spaces[0].root = s.spaces[1].root = root
  db.save(s)
  s.spaces.shift()
  db.save(s)
  assert.equal(await db.path(root.token), dir)
  s.spaces.shift()
  db.save(s)
  await assert.rejects(() => db.path(root.token))
  db.db.close()
})

import { _electron as electron, expect as playwrightExpect } from '@playwright/test'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
const expect = playwrightExpect.configure({ timeout: 15000 })
const require = createRequire(import.meta.url)
const base = resolve('out/tests')
await mkdir(base, { recursive: true })
const dir = await mkdtemp(join(base, 'profile-'))
const project = join(dir, 'project')
await mkdir(project)
await writeFile(join(project, 'message.txt'), 'interlay fixture')
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html')
  res.end('<button id="verified">Local test</button>')
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
await writeFile(
  join(project, 'server.cjs'),
  `
const server = require('node:http').createServer((req,res)=>res.end('Project running'))
server.listen(0,'127.0.0.1',()=>console.log('Serving http://127.0.0.1:'+server.address().port+'/'))
`,
)
const requests = []
const provider = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const { messages, model } = JSON.parse(body)
  if (model !== 'interlay-test') {
    res.writeHead(400)
    res.end()
    return
  }
  const prompt = JSON.parse(messages[1].content).request
  requests.push(prompt)
  res.setHeader('Content-Type', 'application/json')
  const content = prompt.startsWith('Critic:')
    ? 'Risk report'
    : prompt.startsWith('Planner:')
      ? 'Project plan'
      : 'Reviewed result'
  setTimeout(
    () => res.end(JSON.stringify({ message: { content }, eval_count: 2, prompt_eval_count: 8 })),
    150,
  )
})
let available = true
try {
  provider.listen(11434, '127.0.0.1')
  await once(provider, 'listening')
} catch (e) {
  if (e.code !== 'EADDRINUSE') throw e
  available = false
}
let app, page
async function open() {
  app = await electron.launch({
    executablePath: process.env.INTERLAY_TEST_EXECUTABLE || require('electron'),
    args: [
      '--user-data-dir=' + dir,
      '--disable-gpu',
      ...(process.env.INTERLAY_TEST_EXECUTABLE ? [] : ['.']),
    ],
    timeout: 20000,
  })
  page = await app.firstWindow()
  page.on('pageerror', (e) => console.error('page error', e))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('renderer', m.text())
  })
  page.setDefaultTimeout(10000)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    dialog.showMessageBox = async (_, opt) => ({
      response: opt.message.startsWith('Run this command') && opt.detail.includes('echo denied') ? 0 : 1,
      checkboxChecked: false,
    })
  }, project)
  await expect(page.locator('main')).toBeVisible()
}
const btn = (name) => page.getByRole('button', { name, exact: true }).first()
async function command(cmd) {
  const input = page.getByLabel('Command', { exact: true })
  await input.fill(cmd)
  await input.press('Enter')
}
try {
  await open()
  console.log('Desktop opened')
  const prompt = page.getByLabel('Ask Interlay')
  await prompt.fill('Create a development workspace called Testbench')
  await prompt.press('Enter')
  await expect(page.locator('.workspace-head')).toContainText('Testbench')
  await btn('Choose folder').click()
  await btn('message.txt').click()
  await expect(page.getByLabel('File content')).toHaveValue('interlay fixture')
  await page.getByLabel('File content').fill('updated fixture')
  await btn('Save file').click()
  await expect.poll(() => readFile(join(project, 'message.txt'), 'utf8')).toBe('updated fixture')
  console.log('Project granted, file read and written')
  await btn('Browser').click()
  await page.getByLabel('Address', { exact: true }).fill(url)
  await page.getByLabel('Address', { exact: true }).press('Enter')
  await expect
    .poll(() =>
      app.evaluate(async ({ webContents }, url) => {
        const view = webContents.getAllWebContents().find((w) => w.getURL() === url)
        if (!view) return ''
        return view.executeJavaScript(
          'document.body.innerText+" "+typeof window.interlay+" "+typeof require',
        )
      }, url),
    )
    .toContain('Local test undefined undefined')
  await btn('Inspect page controls').click()
  await expect(page.locator('.inspect')).toContainText('Local test')
  await btn('Back to page').click()
  console.log('Embedded browser loaded isolated local page')
  await command('echo denied')
  await expect(page.locator('.terminal pre')).toContainText('declined')
  await command('node -e "console.log(12345*2)"')
  await expect(page.locator('.terminal pre')).toContainText('24690')
  await expect(page.locator('.terminal pre')).toContainText('[exit 0]')
  await btn('Save as automation').click()
  await btn('Run').click()
  await expect(page.locator('.mission-detail .status').first()).toHaveText('done', { timeout: 15000 })
  console.log('Command denied, command executed, automation saved and rerun')
  await btn('Testbench').click()
  await command('node server.cjs')
  const terminal = page.locator('.terminal pre')
  await expect(terminal).toContainText('Serving http://')
  const projectURL = (await terminal.innerText()).split('Serving ').pop().trim()
  assert.match(projectURL, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  await page.getByLabel('Address', { exact: true }).fill(projectURL)
  await page.getByLabel('Address', { exact: true }).press('Enter')
  await expect
    .poll(() =>
      app.evaluate(async ({ webContents }, url) => {
        const view = webContents.getAllWebContents().find((w) => w.getURL() === url)
        return view ? view.executeJavaScript('document.body.innerText') : ''
      }, projectURL),
    )
    .toContain('Project running')
  console.log('A project server started in Terminal and served the embedded browser')
  await btn('Stop command').click()
  await expect(btn('Stop command')).toHaveCount(0)
  await expect
    .poll(async () => {
      try {
        await fetch(projectURL)
        return true
      } catch {
        return false
      }
    })
    .toBe(false)
  await page.getByLabel('Address', { exact: true }).fill(url)
  await page.getByLabel('Address', { exact: true }).press('Enter')
  const bar = page.getByRole('separator').first(),
    rect = await bar.boundingBox()
  await page.mouse.move(rect.x + 4, rect.y + 20)
  await page.mouse.down()
  await page.mouse.move(rect.x + 72, rect.y + 20, { steps: 8 })
  await page.mouse.up()
  await btn('Save workspace').click()
  await expect(page.getByRole('status')).toContainText('Workspace saved')
  const newRect = await bar.boundingBox()
  assert.ok(newRect.x > rect.x + 40)
  await app.close()
  await open()
  await expect(page.locator('.workspace-head')).toContainText('Testbench')
  await expect(btn('message.txt')).toBeVisible()
  const restored = await page.getByRole('separator').first().boundingBox()
  assert.ok(Math.abs(restored.x - newRect.x) < 2)
  await btn('Mission control').click()
  await expect(page.locator('.mission-list')).toContainText('cancelled')
  console.log('Cancellation, resized layout, folder grant and mission history restored')
  if (available) {
    await btn('Settings').click()
    await page.getByLabel('Model provider').selectOption('Ollama')
    await page.getByLabel('Model name').fill('interlay-test')
    await btn('Assistant').click()
    await page.getByLabel('Ask Interlay').fill('Analyze a workspace migration')
    await page.getByLabel('Ask Interlay').press('Enter')
    await btn('Run plan').click()
    await expect(btn('Approve')).toBeVisible({ timeout: 15000 })
    assert.equal(requests.length, 3)
    assert.match(requests[2], /Risk report/)
    assert.match(requests[2], /Project plan/)
    await btn('Approve').click()
    await expect(page.locator('.mission-detail .status').first()).toHaveText('done')
    await btn('Testbench').click()
    await btn('Add app').click()
    await page.getByRole('dialog').getByText('Notes', { exact: true }).click()
    await expect(page.getByLabel('Notes', { exact: true })).toHaveValue('Reviewed result')
    console.log('Two model roles, review, approval and append verified with local HTTP fixture')
  } else console.log('Model fixture skipped as port 11434 is in use')
  await page.locator('aside').getByText('Workspace hub', { exact: true }).click()
  await btn('Options for Testbench').click()
  await btn('Delete').click()
  await btn('Delete workspace').click()
  await expect(btn('Open Testbench')).toHaveCount(0)
  await expect
    .poll(() =>
      app.evaluate(
        ({ webContents }, url) => webContents.getAllWebContents().some((w) => w.getURL() === url),
        url,
      ),
    )
    .toBe(false)
  assert.equal(await readFile(join(project, 'message.txt'), 'utf8'), 'updated fixture')
  console.log('Workspace deletion released browser views and kept project files')
} catch (e) {
  if (page && !page.isClosed()) {
    console.log((await page.locator('body').innerText()).slice(0, 1200))
    await page.screenshot({ path: 'out/desktop-error.png' })
  }
  throw e
} finally {
  provider.close()
  server.close()
  await app?.close()
}

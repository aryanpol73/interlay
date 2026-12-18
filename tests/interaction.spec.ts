import { test, expect, type Page } from '@playwright/test'
function button(p: Page, name: string) {
  return p.getByRole('button', { name, exact: true }).first()
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e
  })
  await page.goto('/')
  await expect(page.getByText('Quick launch', { exact: true })).toBeVisible()
})
test('text command builds a layout, supports dragging tabs and restores it', async ({ page: p }) => {
  const input = p.getByLabel('Ask Interlay')
  await input.fill('Create a development workspace called Lab')
  await input.press('Enter')
  await expect(p.locator('.pane')).toHaveCount(3)
  await expect(p.locator('.workspace-head')).toContainText('Lab')
  await button(p, 'Code editor').dragTo(p.locator('.pane').first(), {
    targetPosition: { x: 110, y: 240 },
  })
  await expect(p.locator('.pane').first()).toContainText('Code editor')
  await button(p, 'Focus panel').click()
  await expect(p.locator('.pane')).toHaveCount(1)
  await p.keyboard.press('Escape')
  await expect(p.locator('.pane')).toHaveCount(3)
  await button(p, 'Save workspace').click()
  await expect(p.getByRole('status')).toHaveText('Workspace saved')
  await p.reload()
  await expect(p.locator('.pane').first()).toContainText('Code editor')
})
test('new workspace, note editing and command palette', async ({ page: p }) => {
  await button(p, 'New workspace').click()
  const dialog = p.getByRole('dialog')
  await dialog.getByLabel('Workspace name').fill('Planning')
  await dialog.getByText('Notes', { exact: true }).click()
  await dialog.getByText('Create workspace').click()
  await p.getByLabel('Notes', { exact: true }).fill('# Launch\nStart with the checklist.')
  await button(p, 'Preview').click()
  await expect(p.getByRole('heading', { name: 'Launch' })).toBeVisible()
  await p.keyboard.press('Control+k')
  await p.getByLabel('Search commands').fill('tsk')
  await p.keyboard.press('Enter')
  await p.getByLabel('New task').fill('Verify local memory')
  await p.getByLabel('New task').press('Enter')
  await p.getByLabel('Complete Verify local memory').check()
  await button(p, 'Save workspace').click()
  await p.reload()
  await expect(p.getByLabel('Complete Verify local memory')).toBeChecked()
  await expect(p.getByLabel('Notes', { exact: true })).toHaveValue(/Launch/)
})
test('pause at approval, restart from checkpoint and keep completed effects once', async ({
  page: p,
}) => {
  await button(p, 'Automations').click()
  await button(p, 'New automation').click()
  await p.getByLabel('Step type').selectOption('task')
  await button(p, 'Append step').click()
  await p.getByLabel('Task title').fill('Exactly once')
  await p.getByLabel('Step type').selectOption('approval')
  await button(p, 'Append step').click()
  await p.getByLabel('Question').fill('Review this step')
  await button(p, 'Run').click()
  await expect(button(p, 'Approve')).toBeVisible()
  await p.waitForTimeout(300)
  await p.reload()
  await button(p, 'Retry').click()
  await p.getByRole('dialog').getByText('Retry', { exact: true }).click()
  await button(p, 'Approve').click()
  await expect(p.locator('.mission-detail .status').first()).toHaveText('done')
  await p.waitForTimeout(250)
  expect(
    await p.evaluate(() => JSON.parse(localStorage.getItem('interlay-v1')!).spaces[0].tasks.length),
  ).toBe(1)
})
test('automation cancellation and graph editing', async ({ page: p }) => {
  await button(p, 'Automations').click()
  await button(p, 'Focus timer').click()
  const n = p.locator('.react-flow__node').last()
  await expect(n).toBeVisible()
  const bounds = (await n.boundingBox())!
  await p.mouse.move(bounds.x + 70, bounds.y + 35)
  await p.mouse.down()
  await p.mouse.move(bounds.x + 25, bounds.y + 140, { steps: 12 })
  await p.mouse.up()
  await expect.poll(async () => (await n.boundingBox())!.y).toBeGreaterThan(bounds.y + 20)
  await button(p, 'Run').click()
  await button(p, 'Cancel').click()
  await expect(p.locator('.mission-detail .status').first()).toHaveText('cancelled')
})
test('mobile navigation, light theme and voice fallback', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await button(p, 'Switch to daylight').click()
  await button(p, 'Voice command').click()
  await p.getByLabel('Transcript').fill('Open my research workspace')
  await button(p, 'Send').click()
  await expect(p.locator('.workspace-head')).toContainText('Research')
  await button(p, 'Navigation').click()
  await p.locator('aside').getByText('Settings', { exact: true }).click()
  await p.getByLabel('Display name').fill('Alex')
  await p.keyboard.press('Alt+Home')
  await expect(p.locator('h1')).toContainText('Alex')
  expect(await p.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
test('duplicate, rename and delete a workspace', async ({ page: p }) => {
  await button(p, 'Options for Development').click()
  await button(p, 'Duplicate').click()
  await button(p, 'Options for Development copy').click()
  await button(p, 'Edit workspace').click()
  await p.getByLabel('Workspace name').fill('Duplicate')
  await button(p, 'Save changes').click()
  await button(p, 'Options for Duplicate').click()
  await button(p, 'Delete').click()
  await button(p, 'Delete workspace').click()
  await expect(p.locator('.space-card')).toHaveCount(3)
})

test('a local PDF renders and changes pages', async ({ page: p, context }) => {
  const fixture = await context.newPage()
  await fixture.setContent('<p style="break-after:page">First page</p><p>Second page</p>')
  const pdf = await fixture.pdf()
  await fixture.close()
  await button(p, 'More').click()
  await p.getByRole('dialog').getByText('PDF viewer').click()
  await p
    .locator('.pdf input')
    .setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(p.locator('.pdf')).toContainText('1 / 2')
  await expect
    .poll(() => p.locator('.pdf canvas').evaluate((c: HTMLCanvasElement) => c.width))
    .toBeGreaterThan(300)
  await button(p, 'Next page').click()
  await expect(p.locator('.pdf')).toContainText('2 / 2')
})

test('widget controls share live task data', async ({ page: p }) => {
  await button(p, 'More').click()
  await p.getByRole('dialog').getByText('Widgets').click()
  for (const label of ['Task progress', 'Task input', 'Task list']) {
    await p.getByLabel('Widget', { exact: true }).selectOption(label)
    await button(p, 'Add widget').click()
  }
  await p.getByLabel('New task').fill('First task')
  await p.getByLabel('New task').press('Enter')
  await expect(p.locator('progress')).toHaveAttribute('value', '0')
  await p.getByLabel('Complete First task').check()
  await expect(p.locator('progress')).toHaveAttribute('value', '1')
})
test('a due schedule creates one durable mission and advances its deadline', async ({ page: p }) => {
  await button(p, 'Automations').click()
  await button(p, 'Project startup').click()
  await p.getByLabel('Repeat every').fill('30')
  await button(p, 'Save').click()
  await expect(p.getByRole('status')).toContainText('Automation saved')
  await p.waitForTimeout(350)
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('interlay-v1')!)
    s.flows[0].next = Date.now() - 100
    localStorage.setItem('interlay-v1', JSON.stringify(s))
  })
  await p.reload()
  await button(p, 'Mission control').click()
  await expect(p.locator('.mission-detail .status').first()).toHaveText('done')
  await expect
    .poll(() =>
      p.evaluate(() => JSON.parse(localStorage.getItem('interlay-v1')!).flows[0].next > Date.now()),
    )
    .toBe(true)
  await expect(p.locator('.mission-list button')).toHaveCount(1)
})

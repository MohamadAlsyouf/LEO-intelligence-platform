import { decodeScene } from '../../src/core/preferences'
import { button, expect, mock, open, ready, station, test, wall } from './model'

test('an unknown lesson falls back to a navigable guide', async ({ page }) => {
  await page.goto('/guide/unknown?lab=1&graphics=map')
  await expect(page).toHaveURL('/guide?lab=1&graphics=map')
  await button(page, 'Next lesson').click()
  await expect(page).toHaveURL('/guide/leo?lab=1&graphics=map')
  await button(page, 'Back to atlas').click()
  await expect(page).toHaveURL('/?lab=1&graphics=map')
})

test('a reconnect can finish a pending object link before the first check returns', async ({ page }) => {
  await page.clock.setFixedTime(wall)
  await mock(page)
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    '**/api/manifest',
    async (route) => {
      await held
      await route.fallback()
    },
    { times: 1 },
  )
  await page.goto('/object/25544?lab=1&graphics=map')
  await ready(page)
  try {
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await ready(page, 'public')
    await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
  } finally {
    release()
  }
})

test('workspace history restores the lesson and keeps the atlas mounted', async ({ page }) => {
  await open(page, false, '&graphics=map')
  const atlas = await page.evaluateHandle(() => window.__leoToGeo.atlas)
  await button(page, 'Field guide').click()
  await expect(page).toHaveURL('/guide?lab=1&graphics=map')
  const title = page.locator('dialog.workspace h1')
  await expect(title).toContainText('How to fall')
  await button(page, 'Next lesson').click()
  await expect(page).toHaveURL('/guide/leo?lab=1&graphics=map')
  await expect(title).toContainText('LEO')
  await page.goBack()
  await expect(title).toContainText('How to fall')
  await page.goForward()
  await expect(title).toContainText('LEO')
  const nav = page.getByRole('navigation', { name: 'Workspace' })
  await nav.getByRole('button', { name: 'Directory' }).click()
  await expect(page).toHaveURL('/directory?lab=1&graphics=map')
  await nav.getByRole('button', { name: 'Rankings' }).click()
  await expect(page).toHaveURL('/rankings?lab=1&graphics=map')
  expect(await atlas.evaluate((a) => a === window.__leoToGeo.atlas)).toBe(true)
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Rankings' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Object directory' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('dialog', { name: 'Object directory' })).toBeVisible()
  await page.goBack()
  await expect(title).toContainText('LEO')
  await button(page, 'Back to atlas').click()
  await expect(page).toHaveURL('/?lab=1&graphics=map')
})

test('a directory selection adds one history entry and closing the inspector clears the path', async ({
  page,
}) => {
  await open(page, false, '&graphics=map')
  await button(page, 'Directory').click()
  await page.locator('.dir-inspect').first().click()
  const inspector = page.locator('[data-object]')
  await expect(inspector).toBeVisible()
  const id = await inspector.getAttribute('data-object')
  await expect(page).toHaveURL(`/object/${id}?lab=1&graphics=map`)
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Object directory' })).toBeVisible()
  await page.goForward()
  await expect(page.locator('dialog.workspace')).toHaveCount(0)
  await expect(inspector).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/?lab=1&graphics=map')
  await page.goBack()
  await expect(inspector).toHaveAttribute('data-object', id ?? '')
})

test('object reload waits for the public catalog and scene links still restore the exact selection', async ({
  page,
}) => {
  await open(page, true, '&graphics=map')
  await station(page)
  await expect(page).toHaveURL('/object/25544?lab=1&graphics=map')
  await page.reload()
  await ready(page, 'public')
  const inspector = page.locator('[data-leo-to-geo-panel=inspect]')
  await expect(inspector).toContainText('25544')
  await button(page, 'Share').click()
  const link = new URL(await page.getByLabel('View link').inputValue())
  expect(link.pathname + link.search).toBe('/')
  const scene = decodeScene(link.hash)
  expect(scene.selection).toBe('25544')
  await page.goto(`/?lab=1&graphics=map${link.hash}`)
  await ready(page, 'public')
  await expect(inspector).toContainText('25544')
  await button(page, 'Field guide').click()
  await expect(page).toHaveURL('/guide?lab=1&graphics=map')
  await page.goBack()
  await expect(inspector).toBeVisible()
  await expect(page.locator('dialog.workspace')).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe(link.hash)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(scene.t)
  await page.goForward()
  await expect(page.getByRole('dialog', { name: 'Field guide' })).toBeVisible()
})

test('direct links handle missing objects and never turn missing scripts into HTML', async ({
  page,
  request,
}) => {
  await page.clock.setFixedTime(wall)
  await mock(page)
  await page.goto('/object/123456789?lab=1&graphics=map')
  await ready(page, 'public')
  await expect(page.locator('.toast')).toContainText('Object missing')
  await expect(page).toHaveURL('/?lab=1&graphics=map')
  for (const path of ['/guide/missing.js', '/object/invalid', '/assets/missing.js'])
    expect((await request.get(path)).status()).toBe(404)
})

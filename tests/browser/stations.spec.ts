import { button, expect, open, pause, test } from './model'

test('station shortcuts switch the inspector without losing Follow, Ground track or UTC', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  const time = await page.evaluate(() => window.__leoToGeo.atlas.t)
  const iss = button(page, 'Find ISS')
  const tiangong = button(page, 'Find Tiangong')
  const title = page.locator('[data-object]')
  await iss.click()
  await expect(title).toHaveAttribute('data-object', '25544')
  await expect(iss).toHaveAttribute('aria-pressed', 'true')
  await expect(tiangong).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Follow').click()
  await button(page, 'Ground track').click()
  await page.locator('.ap-frame .panel-body').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await tiangong.click()
  await expect(title).toHaveAttribute('data-object', '48274')
  await expect(title).toBeInViewport()
  await expect(iss).toHaveAttribute('aria-pressed', 'false')
  await expect(tiangong).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Stop following')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Ground track')).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(time)

  await tiangong.press('Enter')
  await expect(title).toHaveCount(0)
  await expect(tiangong).toHaveAttribute('aria-pressed', 'false')
  await expect(iss).toHaveAttribute('aria-pressed', 'false')
})

test('station shortcuts track selections made through search and respect active filters', async ({
  page,
}) => {
  await open(page, false, '&graphics=map')
  const iss = button(page, 'Find ISS')
  const tiangong = button(page, 'Find Tiangong')
  const search = page.getByRole('combobox', { name: /Search name/ })
  for (const id of ['25544', '900000001']) {
    await page.keyboard.press('Control+k')
    await search.fill(id)
    await search.press('Enter')
    await expect(page.locator('[data-object]')).toHaveAttribute('data-object', id)
    await expect(iss).toHaveAttribute('aria-pressed', String(id === '25544'))
    await expect(tiangong).toHaveAttribute('aria-pressed', 'false')
  }
  await tiangong.click()
  await expect(page.locator('[data-object]')).toHaveAttribute('data-object', '48274')
  await expect(tiangong).toHaveAttribute('aria-pressed', 'true')
  const orbits = page.getByRole('group', { name: 'Orbit shortcuts' })
  await orbits.getByRole('button', { name: 'MEO' }).click()
  await expect(page.locator('[data-object]')).toHaveCount(0)
  await expect(iss).toBeHidden()
  await expect(tiangong).toBeHidden()
  await orbits.getByRole('button', { name: 'LEO' }).click()
  await expect(iss).toHaveAttribute('aria-pressed', 'false')
  await expect(tiangong).toHaveAttribute('aria-pressed', 'false')
})

test.describe('touch station controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('switching stations keeps the inspector sheet at its chosen height', async ({ page }) => {
    await open(page, false, '&graphics=map')
    const iss = button(page, 'Find ISS')
    const tiangong = button(page, 'Find Tiangong')
    const inspector = page.locator('[data-leo-to-geo-panel="inspect"]')
    await tiangong.tap()
    await expect(tiangong).toHaveAttribute('aria-pressed', 'true')
    await iss.tap()
    await expect(inspector).toHaveAttribute('data-size', 'half')
    await button(page, 'Collapse sheet').tap()
    await expect(inspector).toHaveAttribute('data-size', 'peek')
    await tiangong.tap()
    await expect(inspector).toHaveAttribute('data-size', 'peek')
    await expect(iss).toHaveAttribute('aria-pressed', 'false')
    await expect(tiangong).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-object]')).toHaveAttribute('data-object', '48274')
  })
})

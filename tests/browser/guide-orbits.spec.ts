import { button, expect, open, test } from './model'

test('orbit controls navigate lessons and keep the map, catalog, and resume point in sync', async ({
  page,
}) => {
  await open(page)
  await button(page, 'Field guide').click()
  const guide = page.getByRole('dialog', { name: 'Field guide' })
  const current = guide.locator('.lesson-index[aria-current="page"]')
  const lab = guide.locator('.lab-bands')
  const slider = guide.getByRole('slider')
  await button(page, 'Example ground track').click()
  await slider.press('Home')
  await button(page, 'Satellite missions').click()
  await guide.getByLabel('Search field guide').fill('satellite')
  for (const code of ['LEO', 'MEO', 'GEO', 'Polar', 'SSO', 'HEO', 'GSO']) {
    const choice = lab.getByRole('button', { name: code, exact: true })
    await choice.press('Enter')
    await expect(choice).toBeFocused()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(current).toContainText(code)
    await expect(guide.locator('h1')).toHaveText(await current.innerText())
    await expect(guide.locator('.study-count')).toContainText(code)
    await expect(guide.getByRole('img', { name: `Ground track for one ${code} period` })).toBeVisible()
    await expect(slider).toHaveValue('0')
  }
  await button(page, 'Explore GSO').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.filters.orbit)).toBe('GSO')
  await button(page, 'Field guide').click()
  await expect(lab.getByRole('button', { name: 'GSO' })).toHaveAttribute('aria-pressed', 'true')
  await lab.getByRole('button', { name: 'GEO' }).click()
  await button(page, 'Explore GEO').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.filters.orbit)).toBe('GEO')
})

test('opening Lessons on a phone shows the orbit chosen in the lab', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page)
  await button(page, 'Field guide').click()
  const guide = page.getByRole('dialog', { name: 'Field guide' })
  await guide.locator('.lab-bands').getByText('HEO').click()
  await expect(guide.locator('h1')).toContainText('HEO')
  await guide.locator('.guide-bar').getByText('Lessons').click()
  const current = guide.locator('.lesson-index[aria-current="page"]')
  await expect(current).toContainText('HEO')
  await expect(current).toBeInViewport()
  await guide.locator('.lesson-index').filter({ hasText: 'Polar' }).click()
  await expect(guide.locator('.lab-bands [aria-pressed="true"]')).toHaveText('Polar')
})

import { button, expect, open, test } from './model'

test('LEO to GEO shares the two-tone wordmark across the atlas and workspaces', async ({ page }) => {
  await open(page, false, '&graphics=map')
  await expect(page).toHaveTitle('LEO to GEO · Atlas of Earth orbit')
  const icon = page.locator('link[rel="icon"]')
  await expect(icon).toHaveAttribute('href', '/leo-to-geo.svg')
  expect((await page.request.get('/leo-to-geo.svg')).ok()).toBe(true)
  const home = button(page, 'LEO to GEO home')
  const back = button(page, 'LEO to GEO · Return to atlas')
  async function checkMark(mark: typeof home) {
    await expect(mark).toHaveText('LEO to GEO')
    await expect(mark).toHaveCSS('font-size', '21px')
    await expect(mark.locator('.brand-to')).toHaveCSS('color', 'rgb(255, 112, 56)')
  }
  await checkMark(home)
  await button(page, 'Rankings').click()
  await checkMark(back)
  await back.click()
  await expect(home).toBeVisible()
})

test('the atlas name and navigation fit between desktop and phone layouts', async ({ page }) => {
  await open(page, false, '&graphics=map')
  await expect(page.locator('.ap-search')).toHaveCSS('width', '460px')
  for (const width of [1440, 1280, 1101, 1024, 761, 760, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 })
    const home = button(page, 'LEO to GEO home')
    await expect(home).toBeVisible()
    if (width >= 360) await expect(home.locator('.brand-to')).toBeVisible()
    const gaps = await page.locator('.ap-header').evaluate((header) => {
      const controls = '.ap-brand > *, .ap-sections, .ap-search-trigger, .ap-search, nav button'
      const edges = [...header.querySelectorAll(controls)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width && r.height)
      return edges.slice(1).map((r, i) => r.left - edges[i].right)
    })
    expect(Math.min(...gaps), `header at ${width}px`).toBeGreaterThanOrEqual(-1)
  }
})

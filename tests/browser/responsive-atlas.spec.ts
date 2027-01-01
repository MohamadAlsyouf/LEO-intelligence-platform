import { button, expect, open, pause, settle, test } from './model'

test('desktop orbit shortcuts grow with the panel and stay in reach on laptops', async ({ page }) => {
  await open(page, false, '&graphics=map')
  await pause(page)
  for (const [width, height, minPanel, minButton, minHeight] of [
    [1024, 768, 248, 53, 35],
    [1366, 768, 280, 58, 35],
    [1440, 900, 285, 60, 38],
    [1920, 1080, 325, 67, 48],
    [2560, 1440, 350, 70, 50],
  ]) {
    await page.setViewportSize({ width, height })
    await settle(page)
    const panel = await page.locator('.hud').evaluate((el) => ({
      width: el.clientWidth,
      overflow: el.scrollWidth - el.clientWidth,
    }))
    expect(panel.width, String(width)).toBeGreaterThanOrEqual(minPanel)
    expect(panel.overflow, String(width)).toBe(0)
    const shortcuts = page.locator('.quick-orbits button')
    await expect(shortcuts).toHaveCount(8)
    const sizes = await shortcuts.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { width, height } = node.getBoundingClientRect()
        return { width, height }
      }),
    )
    for (const size of sizes) {
      expect(size.width, String(width)).toBeGreaterThanOrEqual(minButton)
      expect(size.height, String(width)).toBeGreaterThanOrEqual(minHeight)
    }
    await expect(button(page, 'Find Tiangong')).toBeInViewport({ ratio: 0.99 })
  }
})

test('the selected station and its alternative are reachable across sheet and drawer sizes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  await pause(page)
  const iss = button(page, 'Find ISS')
  const tiangong = button(page, 'Find Tiangong')
  await iss.click()
  await button(page, 'Expand sheet').click()
  const globe = await page.evaluate(() => window.__leoToGeo.atlas.s.context === 'globe')
  if (globe) await button(page, 'Follow').click()
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [390, 844],
    [568, 320],
    [720, 420],
    [844, 390],
    [980, 700],
    [1024, 658],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await settle(page)
    for (const station of [iss, tiangong]) {
      await expect(station).toBeInViewport({ ratio: 0.99 })
      await station.click({ trial: true })
    }
    if (globe && width <= 760 && height > width) {
      const marker = await page.locator('.target-art').boundingBox()
      const stations = await page.locator('.station-shortcuts').boundingBox()
      const sheet = await page.locator('.ap-frame').boundingBox()
      if (!marker || !stations || !sheet) throw Error('Missing station or sheet')
      expect(marker.y - 5, String(width)).toBeGreaterThan(stations.y + stations.height)
      expect(marker.y + marker.height + 5, String(width)).toBeLessThan(sheet.y)
    }
  }
  await tiangong.click()
  await expect(tiangong).toHaveAttribute('aria-pressed', 'true')
  await expect(iss).toHaveAttribute('aria-pressed', 'false')
})

test('the phone catalog keeps its search controls in place as the virtual list scrolls', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, false, '&graphics=map')
  await button(page, 'Catalog').click()
  const list = page.locator('.catalog .virtual')
  await list.evaluate((node) => {
    node.scrollTop = 1600
  })
  await expect(list).toHaveJSProperty('scrollTop', 1600)
  await expect(page.getByLabel('Filter catalog rows')).toBeInViewport()
  const overflow = await page
    .locator('.ap-frame .panel-body')
    .evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(overflow).toBeLessThanOrEqual(1)
})

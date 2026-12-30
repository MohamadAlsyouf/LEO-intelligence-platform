import AxeBuilder from '@axe-core/playwright'
import { test, expect, open, station, button, pause, settle } from './model'

test('globe and time controls leave browser zoom and navigation shortcuts alone', async ({ page }) => {
  await open(page)
  await pause(page)
  await station(page)
  await settle(page)
  const keys = await page.evaluate(() => {
    const nodes = document.querySelectorAll<HTMLElement>('.viewport, .ap-ruler input, .ap-plot input')
    const blocked: string[] = []
    for (const el of nodes) {
      el.focus()
      for (const key of ['+', '-', '=', 'ArrowLeft']) {
        for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
          const event = new KeyboardEvent('keydown', {
            key,
            bubbles: true,
            cancelable: true,
            [modifier]: true,
          })
          if (!el.dispatchEvent(event)) blocked.push(`${el.className} ${modifier} ${key}`)
        }
      }
    }
    return { count: nodes.length, blocked }
  })
  expect(keys).toEqual({ count: 3, blocked: [] })
})

test('altitude axes separate adjacent labels at full size and on narrow screens', async ({ page }) => {
  await open(page)
  await pause(page)
  await button(page, 'Altitude').click()
  await expect(page.getByRole('heading', { name: 'Altitude (km)' })).toBeVisible()
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [360, 800],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await settle(page)
    const spacing = await page.locator('.brush-axis span').evaluateAll((nodes) => {
      const boxes = nodes.map((node) => node.getBoundingClientRect()).filter((b) => b.width > 0)
      return {
        n: boxes.length,
        gap: Math.min(...boxes.slice(1).map((box, i) => box.left - boxes[i].right)),
      }
    })
    expect(spacing.n).toBeGreaterThanOrEqual(3)
    expect(spacing.gap).toBeGreaterThanOrEqual(4)
  }
})

test.describe('touch landscape', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, viewport: { width: 800, height: 360 } })
  test('transport, search, inspector and header keep 44px targets after rotation', async ({ page }) => {
    await open(page, true)
    await pause(page)
    await station(page)
    for (const [width, height] of [
      [800, 360],
      [844, 390],
      [720, 450],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await settle(page)
      await expect(page.locator('.source')).toBeVisible()
      const result = await page.evaluate(() => {
        const targets = [
          ...document.querySelectorAll<HTMLElement>(
            '.ap-header nav button,.ap-frame-actions button,.ap-deck button,.ap-rate,.ap-watch',
          ),
        ].filter((el) => el.offsetWidth)
        return {
          n: targets.length,
          small: targets
            .filter((el) => el.offsetHeight < 44 || el.offsetWidth < 44)
            .map((el) => [el.className, el.ariaLabel, el.offsetWidth, el.offsetHeight]),
          overflow: (document.querySelector('.ap-deck')?.scrollWidth ?? Infinity) - innerWidth,
        }
      })
      expect(result.n).toBeGreaterThan(7)
      expect(result.small).toEqual([])
      expect(result.overflow).toBeLessThanOrEqual(1)
    }
  })
})

test('WCAG rules on overview, inspector, altitude, settings and observer form', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, true)
  await pause(page)
  const results: Record<string, unknown>[] = []
  async function scan(name: string) {
    await settle(page)
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    const violations = audit.violations.map((v) => ({
      rule: v.id,
      targets: v.nodes.map((n) => [n.target.join(' '), n.failureSummary]),
    }))
    results.push({
      name,
      passes: audit.passes.length,
      manual: audit.incomplete.map((v) => v.id),
      violations,
    })
    expect.soft(violations, name).toEqual([])
  }
  await scan('Overview')
  await station(page)
  await scan('Inspector')
  await button(page, 'Ground view').click()
  await page.getByLabel('Latitude (°)').waitFor()
  await scan('Observer')
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  await button(page, 'Export').waitFor()
  await scan('Settings')
  await page.keyboard.press('Home')
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Altitude').click()
  await page.getByLabel('Minimum altitude in km').fill('500')
  await page.getByLabel('Maximum altitude in km').fill('600')
  await scan('Mobile brush')
  await info.attach('axe-summary', { body: JSON.stringify(results), contentType: 'application/json' })
})

test('reduced motion, focus restoration and keyboard operation at 200% zoom', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The CSS viewport at browser 200% on a 1440 × 900 display.
  await page.setViewportSize({ width: 720, height: 450 })
  await open(page)
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
  await page.locator('.viewport').focus()
  await page.keyboard.press('/')
  await expect(page.getByRole('combobox', { name: /Search name/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.viewport')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(button(page, 'Play')).toBeVisible()
  await station(page)
  await expect(page.getByRole('heading', { name: 'Selected object', exact: true })).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.display.stats().point)).toBeTruthy()
  await page.getByRole('slider', { name: /Altitude chart/ }).focus()
  const instant = await page.evaluate(() => window.__leoToGeo.atlas.t)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(instant + 60_000)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-leo-to-geo-panel]')).toHaveCount(0)
  await button(page, 'Altitude').focus()
  await page.keyboard.press('Enter')
  await page.getByLabel('Minimum altitude in km').fill('500')
  await page.getByLabel('Maximum altitude in km').fill('600')
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.filters.altitude)).toEqual([500, 600])
  await expect(button(page, 'Altitude')).toBeFocused()
  await page.locator('.ap-clock').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('slider', { name: 'Simulation time ruler' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.ap-clock')).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, 'Filters').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Filters')).toBeFocused()
  await page.addStyleTag({ content: 'html {font-size:200% !important}' })
  const count = await page.locator('[data-count]').boundingBox()
  const reset = await button(page, 'Reset').boundingBox()
  if (!count || !reset) throw Error('Missing count or Reset control')
  expect(count.x + count.width).toBeLessThanOrEqual(reset.x)
  await button(page, 'Reset').press('Enter')
  await expect(button(page, 'Reset')).toHaveCount(0)
  await station(page)
  await settle(page)
  await expect(page.getByText('Inertial speed')).toBeVisible()
  const flow = await page.evaluate(() =>
    ['.panel-body', '.ap-header', '.ap-deck'].map((q) => {
      const el = document.querySelector(q)
      return el ? el.scrollWidth - el.clientWidth : -1
    }),
  )
  expect(flow).toEqual([0, 0, 0])
  await button(page, 'Altitude').click()
  await page.getByLabel('Minimum altitude in km').fill('500')
  await page.getByLabel('Maximum altitude in km').fill('600')
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size)
    await settle(page)
    const readable = await page.evaluate(() => {
      const bounds = [...document.querySelectorAll<HTMLElement>('.brush-axis span')]
        .filter((el) => el.offsetWidth)
        .map((el) => el.getBoundingClientRect())
      const input = document.querySelector<HTMLInputElement>('.bound input')
      return (
        bounds.length >= 3 &&
        bounds.every((box, i) => !i || bounds[i - 1].right <= box.left) &&
        Boolean(input && input.scrollWidth <= input.clientWidth + 1)
      )
    })
    expect(readable).toBe(true)
  }
})

import { test, expect, open, pause, button, settle, historical, independent, wall } from './model'

test('resampling preserves static colors but updates filters and restored scenes', async ({ page }) => {
  await open(page, true)
  await pause(page)
  const result = await page.evaluate(async (start) => {
    const a = window.__leoToGeo.atlas
    const updated = async (t: number) => {
      const began = performance.now()
      do {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        if (performance.now() - began > 8000) throw Error('Membership did not settle')
      } while (!a.pair || a.s.members.instant !== t || a.s.computing)
      return a.s.members
    }
    a.layer({ color: 'group' })
    a.seek(start)
    const first = await updated(start)
    const saved = a.scene()
    a.seek(start - 600000)
    const next = await updated(start - 600000)
    a.restore({ ...saved, filters: { ...saved.filters, categories: ['Debris'] } })
    const debris = await updated(start)
    a.restore(saved)
    const restored = await updated(start)
    a.filter({ ...saved.filters, altitude: [500, 600] })
    const ids: string[][] = []
    for (const t of [start + 600000, start - 600000]) {
      a.seek(t)
      ids.push((await updated(t)).matches.map((i) => a.s.entries[i].id).sort())
    }
    a.filter(saved.filters)
    a.layer({ color: 'altitude' })
    a.seek(start)
    const colored = await updated(start)
    a.seek(start + 600000)
    const newColors = await updated(start + 600000)
    return {
      staticMask: first.mask === next.mask && first.rgba === next.rgba,
      moving: first.heights[0] !== next.heights[0],
      restored: first.matches.length === restored.matches.length,
      debris:
        debris.matches.length > 0 && debris.matches.every((i) => a.s.entries[i].category === 'Debris'),
      recolored: colored.rgba.some((v, i) => newColors.rgba[i] !== v),
      ids,
    }
  }, wall)
  expect(result).toEqual({
    staticMask: true,
    moving: true,
    restored: true,
    debris: true,
    recolored: true,
    ids: [independent(wall + 600000), independent(wall - 600000)],
  })
})

test.describe('direct globe manipulation', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 })
  test('a double tap zooms the globe and a Chromium two-touch pinch does not select objects', async ({
    page,
    browserName,
  }) => {
    await open(page)
    await pause(page)
    await settle(page)
    const snapshot = () =>
      page.evaluate(() => ({
        graphics: window.__leoToGeo.atlas.s.context,
        zoom: window.__leoToGeo.atlas.rig.snapshot.zoom,
        panel: window.__leoToGeo.atlas.s.panel,
      }))
    const initial = await snapshot()
    if (initial.graphics !== 'globe') {
      await expect(page.locator('.ground-map')).toBeVisible()
      return
    }
    await page.touchscreen.tap(34, 230)
    await page.touchscreen.tap(34, 230)
    await expect.poll(async () => (await snapshot()).zoom).toBeCloseTo(1.5, 3)
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page)
      for (let distance = 100; distance <= 200; distance += 20) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: distance === 100 ? 'touchStart' : 'touchMove',
          touchPoints: [
            { id: 1, x: 195 - distance / 2, y: 390 },
            { id: 2, x: 195 + distance / 2, y: 390 },
          ],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(async () => (await snapshot()).zoom).toBeGreaterThan(2.5)
      await cdp.detach()
    }
    expect((await snapshot()).panel).toBeNull()
  })
})

test('both UTC cursors and the second readout match the direct marker at high rates', async ({
  page,
}) => {
  await open(page)
  await historical(page)
  await pause(page)
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.seek(Date.UTC(2014, 0, 23, 23, 57, 30))
    a.follow()
  })
  await settle(page)
  await page.getByLabel('Playback speed and direction').selectOption('600')
  const result = await page.evaluate(async () => {
    const a = window.__leoToGeo.atlas
    const mismatches: unknown[] = []
    let frames = 0
    let maxDelta = 0
    let minRate = Infinity
    const start = performance.now()
    await new Promise<void>((resolve) => {
      function frame(now: number) {
        frames++
        const t = a.t
        const ruler = Number(document.querySelector<HTMLInputElement>('.ap-ruler input')?.value)
        const chart = Number(document.querySelector<HTMLInputElement>('.ap-plot input')?.value)
        const stamp = document.querySelector('.ap-clock span')?.textContent
        const expected = new Date(t).toISOString().slice(11, 19)
        minRate = Math.min(minRate, a.clock.rate)
        const delta = Math.max(Math.abs(chart - t), Math.abs(ruler - t))
        maxDelta = Math.max(delta, maxDelta)
        if (
          (!chart ||
            delta > 0.5 ||
            ruler !== chart ||
            a.sample?.t !== t ||
            stamp !== `${expected} UTC`) &&
          mismatches.length < 3
        )
          mismatches.push({ chart, ruler, stamp, t, expected })
        // Wait for the semantic boundary, including on software renderers
        // where the atlas slows playback to avoid outrunning new positions.
        const crossed = t >= Date.UTC(2014, 0, 24)
        if (now - start < 1150 || (now - start < 12000 && (frames < 6 || !crossed)))
          requestAnimationFrame(frame)
        else resolve()
      }
      requestAnimationFrame(frame)
    })
    a.rate(0)
    return { mismatches, minRate, maxDelta, frames }
  })
  expect(result.mismatches).toEqual([])
  expect(result.frames).toBeGreaterThan(5)
  expect(result.maxDelta).toBeLessThanOrEqual(0.5)
  await expect(page.locator('.ap-clock')).toContainText('24 Jan 2014')
})

test('catalog keeps virtual rows separate at 200% text, paging and sorting use the same members', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  await page.addStyleTag({ content: 'html {font-size: 200% !important}' })
  await button(page, 'Catalog').click()
  const list = page.locator('.catalog .virtual')
  await expect(list).toBeVisible()
  const sorted = page.getByLabel('Sort catalog')
  const rows = page.locator('.catalog .object-row')
  const firstNameId = await page.evaluate(() => {
    const { s, population } = window.__leoToGeo.atlas
    if (population?.index?.byName.length !== s.entries.length) throw Error('Missing worker order')
    const first = s.members.matches.reduce((i, j) => (s.entries[i].name <= s.entries[j].name ? i : j))
    return s.entries[first].id
  })
  await expect(rows.first()).toContainText(firstNameId)
  await sorted.selectOption('altitude')
  await expect(rows.first()).toBeVisible()
  const overlap = () =>
    rows.evaluateAll((items) =>
      items
        .slice(0, 10)
        .some(
          (node, i) =>
            i > 0 &&
            node.getBoundingClientRect().top < items[i - 1].getBoundingClientRect().bottom - 0.5,
        ),
    )
  await expect.poll(overlap).toBe(false)
  await list.evaluate((node) => {
    node.scrollTop = 2500
  })
  await expect
    .poll(() =>
      rows.first().evaluate((node) => Number(node.parentElement?.getAttribute('aria-posinset'))),
    )
    .toBeGreaterThan(4)
  expect(await overlap()).toBe(false)
  await button(page, 'Change to descending').click()
  const worst = await page.evaluate(() => {
    const m = window.__leoToGeo.atlas.s.members
    const id = m.matches.reduce((a, b) => (m.heights[a] > m.heights[b] ? a : b))
    return window.__leoToGeo.atlas.s.entries[id].id
  })
  await expect(rows.first()).toContainText(worst)
  await button(page, 'Use pages').click()
  await expect(rows).toHaveCount(10)
  await expect(rows.first()).toContainText(worst)
  await button(page, 'Next page').click()
  await expect(rows.first()).not.toContainText(worst)
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
})

test('zoomed high-orbit follow keeps its effective camera on stop and link replay', async ({ page }) => {
  await open(page)
  await pause(page)
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: /Search name/ }).fill('900000024')
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: /Reveal 900000024/ }).click()
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('900000024')
  await button(page, 'Follow').click()
  await settle(page)
  if (await page.evaluate(() => window.__leoToGeo.atlas.s.context === 'globe')) {
    const close = await page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      a.zoom(50)
      return a.s.selected?.id
    })
    expect(close).toBe('900000024')
    await settle(page)
    const before = await page.evaluate(() => window.__leoToGeo.atlas.rig.camera.position.length())
    await button(page, 'Stop following').click()
    await settle(page)
    const after = await page.evaluate(() => window.__leoToGeo.atlas.rig.camera.position.length())
    expect(after).toBeCloseTo(before, 6)
    await page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      a.restore(a.scene())
    })
    await settle(page)
    await expect(page.locator('.target')).toHaveJSProperty('hidden', false)
    expect(await page.evaluate(() => window.__leoToGeo.atlas.rig.camera.position.length())).toBeCloseTo(
      before,
      6,
    )
  }
})

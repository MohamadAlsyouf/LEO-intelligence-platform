import {
  test,
  expect,
  open,
  ready,
  station,
  mock,
  pause,
  wall,
  historical,
  jump,
  button,
  settle,
  records,
  independent,
  sentinel,
} from './model'
import { decodeScene, encodeScene } from '../../src/core/preferences'
import { createOrbit, sampleAt, eclipses, meanOrbit } from '../../src/physics'

test('static color changes reuse positions while altitude and seeks resample', async ({ page }) => {
  await open(page)
  await pause(page)
  await settle(page)
  const result = await page.evaluate(async () => {
    const a = window.__leoToGeo.atlas
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const initial = a.s.members
    a.layer({ color: 'inclination' })
    await frame()
    const colored = a.s.members
    a.layer({ color: 'altitude' })
    await frame()
    const altitude = a.s.members
    a.seek(a.t + 1_000)
    a.layer({ color: 'category' })
    return {
      heights: colored.heights === initial.heights,
      instant: colored.instant === initial.instant,
      matches: colored.matches === initial.matches && colored.mask === initial.mask,
      changed: colored.rgba.some((v, i) => v !== initial.rgba[i]),
      resampled: altitude.heights !== colored.heights && altitude.instant === initial.instant,
      target: initial.instant + 1_000,
    }
  })
  expect(result).toMatchObject({
    heights: true,
    instant: true,
    matches: true,
    changed: true,
    resampled: true,
  })
  await page.waitForFunction((t) => {
    const a = window.__leoToGeo.atlas
    return !a.s.computing && a.s.members.instant === t && a.t === t
  }, result.target)
})

test('Guest to ISS, UTC, orbit path, bookmark, Now and private shared scene', async ({
  page,
  browser,
}) => {
  const manifest = await (async () => {
    await page.clock.setFixedTime(wall)
    return mock(page)
  })()
  await page.goto('/?lab=1')
  await ready(page, 'public')
  await expect(page.getByText('Guest', { exact: true })).toBeVisible()
  await expect(button(page, 'Now')).toBeVisible()
  const before = await page.evaluate(() => window.__leoToGeo.atlas.rig.snapshot)
  await page.mouse.move(720, 420)
  await page.mouse.down()
  await page.mouse.move(525, 500, { steps: 13 })
  await page.mouse.up()
  await page.mouse.wheel(0, -110)
  await settle(page)
  const data = await page.evaluate(() => ({
    ctx: window.__leoToGeo.atlas.s.context,
    cam: window.__leoToGeo.atlas.rig.snapshot,
  }))
  if (data.ctx === 'globe') {
    expect(data.cam.lon).not.toBeCloseTo(before.lon)
    expect(data.cam.zoom).toBeGreaterThan(before.zoom)
  }
  await station(page)
  await button(page, 'Follow').click()
  await settle(page)
  expect(await page.evaluate(() => window.__leoToGeo.display.stats().point)).toBeTruthy()
  await pause(page)
  await button(page, 'Ground track').click()
  const sat = createOrbit(records[0])
  const crossing = eclipses(sat, wall - 3600_000, wall + 3600_000).find(
    ([start]) => Math.abs(start - wall) < 3200_000,
  )?.[0]
  expect(crossing).toBeTruthy()
  const t = Math.floor((crossing ?? 0) / 1000) * 1000
  await jump(page, new Date(t + 35000).toISOString().slice(0, 19))
  const ruler = page.getByRole('slider', { name: 'Simulation time ruler' })
  await ruler.focus()
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction((t) => window.__leoToGeo.atlas.t === t && !!window.__leoToGeo.atlas.pair, t - 25000)
  const sun = await page.evaluate(() => window.__leoToGeo.atlas.sample?.shadow)
  expect(sun).toBeLessThan(0.5)
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction((t) => window.__leoToGeo.atlas.t === t && !!window.__leoToGeo.atlas.pair, t + 35000)
  const direct = sampleAt(sat, t + 35000)
  const snapshot = await page.evaluate(() => {
    const { atlas: a, display: d } = window.__leoToGeo
    return {
      id: a.s.selected?.id,
      altitude: a.sample?.height,
      speed: a.sample?.speed,
      shadow: a.sample?.shadow,
      epoch: a.s.selected?.epoch,
      units: a.s.prefs.units,
      point: d.stats().point,
      t: a.t,
    }
  })
  expect(snapshot.id).toBe('25544')
  expect(snapshot.epoch).toBe(records[0].epoch)
  expect(snapshot.units).toBe('metric')
  expect(snapshot.point).toBeTruthy()
  expect(snapshot.altitude).toBeCloseTo(direct?.height ?? 0, 5)
  expect(snapshot.shadow).toBeGreaterThan(0.5)
  expect(snapshot.speed).toBeCloseTo(direct?.speed ?? 0, 6)
  await expect(page.getByRole('slider', { name: /Altitude chart/ })).toHaveValue(String(snapshot.t))
  await expect(ruler).toHaveValue(String(snapshot.t))
  await expect(page.locator('.ap-clock')).toContainText(new Date(snapshot.t).toISOString().slice(11, 19))
  await button(page, 'Now').click()
  await expect(button(page, 'Pause')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.t)).toBeGreaterThanOrEqual(wall)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBeLessThan(wall + 4000)
  await button(page, 'Add to watchlist').click()
  await page.reload()
  await ready(page, 'public')
  await station(page, '25544')
  await expect(button(page, 'Remove from watchlist')).toBeVisible()
  await pause(page)
  await button(page, 'Ground track').click()
  await settle(page)
  await button(page, 'Share').click()
  const url = await page.getByLabel('View link').inputValue()
  const scene = decodeScene(new URL(url).hash)
  expect(scene.snapshot).toBe(manifest.id)
  expect(scene.selection).toBe('25544')
  expect(scene.layers.track).toBe(true)
  const fresh = await browser.newPage()
  await mock(fresh)
  await fresh.goto(url)
  await expect(fresh.locator('[data-leo-to-geo-panel=inspect]')).toContainText('ISS (ZARYA)')
  await expect(button(fresh, 'Play')).toBeVisible()
  await expect(fresh.getByRole('slider', { name: 'Simulation time ruler' })).toHaveValue(String(scene.t))
  await expect(button(fresh, 'Ground track')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(fresh, 'Add to watchlist')).toBeVisible()
  await fresh.close()
})

test('brush preview is reversible, chart/list/pins agree with independent membership, keyboard recovers', async ({
  page,
}) => {
  await open(page, true)
  await pause(page)
  await station(page)
  await button(page, 'Altitude').click()
  const min = page.getByLabel('Minimum altitude in km')
  const max = page.getByLabel('Maximum altitude in km')
  const bars = await page.locator('.bars').boundingBox()
  if (!bars) throw Error('No distribution')
  await page.mouse.move(bars.x + 0.3 * bars.width, bars.y + 55)
  await page.mouse.down()
  await page.mouse.move(bars.x + 0.4 * bars.width, bars.y + 33, { steps: 6 })
  await page.mouse.up()
  expect(Math.abs(Number(await min.inputValue()) - 500)).toBeLessThan(7)
  expect(Math.abs(Number(await max.inputValue()) - 600)).toBeLessThan(7)
  await min.fill('500')
  await max.fill('600')
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.preview)).toEqual([500, 600])
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.selected?.id)).toBe('25544')
  await button(page, 'Cancel').click()
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
  await button(page, 'Altitude').click()
  await min.fill('500')
  await max.fill('600')
  const t = await page.evaluate(() => window.__leoToGeo.atlas.t)
  const all = independent(t)
  const expected = Array.from({ length: 50 }, () => [0, 0])
  for (const entry of records) {
    const orbit = meanOrbit(entry)
    const h = sampleAt(createOrbit(entry), t)?.height ?? 0
    if (orbit.perigee <= 0 || orbit.apogee > 2000 || h < 200 || h > 1200) continue
    const index = Math.min(49, Math.floor((h - 200) / 20))
    expected[index][0]++
    if (h >= 500 && h <= 600) expected[index][1]++
  }
  const bins = () =>
    page
      .locator('.brush tbody tr')
      .evaluateAll((rows) =>
        rows.map((r) =>
          Array.from(r.querySelectorAll('td'), (td) => Number(td.textContent?.replaceAll(',', ''))),
        ),
      )
  await expect.poll(bins).toEqual(expected)
  await button(page, `Show ${all.length} objects`).click()
  await expect(page.getByText('Selection is outside the current filters.')).toBeVisible()
  const members = () =>
    page.evaluate(() => {
      const { s } = window.__leoToGeo.atlas
      return {
        ids: s.members.matches.map((i) => s.entries[i].id).sort(),
        valid: s.members.mask.every((v, i) =>
          v === 2 ? s.members.rgba[4 * i + 3] === 255 : s.members.rgba[4 * i + 3] === 0,
        ),
        count: s.members.categoryCounts.reduce((a, b) => a + b, 0),
      }
    })
  expect(await members()).toEqual({ ids: all, valid: true, count: all.length })
  for (const type of ['Rocket body', 'Unknown', 'Debris']) await button(page, type).click()
  const payloads = independent(t, true)
  await expect.poll(async () => (await members()).ids).toEqual(payloads)
  await settle(page)
  const pins = await page.evaluate(() => {
    const { atlas: a, display: d } = window.__leoToGeo
    const grid = d as unknown as { pick: (x: number, y: number, r: number) => { index: number }[] }
    const result = new Set<string>()
    for (let x = a.rig.cx - 320; x < a.rig.cx + 320; x += 13)
      for (let y = a.rig.cy - 320; y < a.rig.cy + 320; y += 13)
        for (const p of grid.pick(x, y, 10)) result.add(a.s.entries[p.index].id)
    return [...result]
  })
  expect(pins.length).toBeGreaterThan(5)
  expect(pins.every((id) => payloads.includes(id))).toBe(true)
  await button(page, 'Catalog').click()
  await expect(page.locator('.catalog')).toContainText(`${payloads.length} objects`)
  await button(page, 'Use pages').click()
  await expect(page.locator('.pages li')).toHaveCount(Math.min(10, payloads.length))
  await page.getByLabel('Sort catalog').selectOption('id')
  await expect(page.locator('.pages li').first()).toContainText(
    payloads.sort((a, b) => Number(a) - Number(b))[0],
  )
  await page.keyboard.press('Escape')
  await button(page, 'Altitude').click()
  await min.fill('1990')
  await max.fill('1991')
  await max.press('Enter')
  await button(page, 'No matches · Reset filters').click()
  await expect.poll(async () => (await members()).ids.length).toBeGreaterThan(1000)
})

test('late feed preserves historical scene and interval, checks Skyfield pass and URL privacy', async ({
  page,
}) => {
  let release = () => {}
  let started = () => {}
  const delay = new Promise<void>((r) => {
    release = r
  })
  const requested = new Promise<void>((r) => {
    started = r
  })
  await page.clock.setFixedTime(wall)
  await mock(page, delay, started)
  await page.goto('/?lab=1')
  await ready(page)
  await requested
  await historical(page)
  release()
  await button(page, 'Reset demo').click()
  await pause(page)
  const anchor = Date.UTC(2014, 0, 23)
  const t = await page.evaluate(() => window.__leoToGeo.atlas.clock.at())
  expect(t).toBeGreaterThanOrEqual(anchor)
  expect(t).toBeLessThan(anchor + 3000)
  await button(page, 'Ground view').click()
  await page.getByLabel('Latitude (°)').fill('40.8939')
  await page.getByLabel('Longitude (°)').fill('-83.8917')
  await page.getByLabel('Min elevation (°)').fill('30')
  await button(page, 'Find passes · next 24 h').click()
  await expect(page.locator('.pass')).toHaveCount(2)
  await page.locator('.pass').first().getByRole('button', { name: /Peak/ }).click()
  await expect(button(page, 'Play')).toBeVisible()
  await settle(page)
  const peak = await page.evaluate(() => window.__leoToGeo.atlas.t)
  expect(Math.abs(peak - Date.parse('2014-01-23T06:26:58Z'))).toBeLessThan(5000)
  await expect(page.locator('.readings')).toContainText('54.4°')
  await button(page, 'Return to orbit').click()
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toBeVisible()
  await button(page, 'Share').click()
  const hash = new URL(await page.getByLabel('View link').inputValue()).hash
  const raw = JSON.stringify(decodeScene(hash))
  expect(raw).not.toMatch(/camera|latitude|longitude|40\.8939|83\.8917|observer/i)
  await page.keyboard.press('Escape')
  await button(page, 'Reset demo').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.kind)).toBe('historical')
  await expect(button(page, 'Current data ready')).toBeVisible()
  await button(page, 'Current data ready').click()
  await ready(page, 'public')
  await expect(button(page, 'Now')).toBeVisible()
})
test('private import, invalid data and delayed selection cannot leak into a scene', async ({ page }) => {
  await open(page)
  await page.setInputFiles('#local-gp', {
    name: 'private.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{ ...records[1].omm, OWNER: sentinel }])),
  })
  await ready(page, 'import')
  await button(page, 'Filters').click()
  await page.getByLabel('Owner code').selectOption(sentinel)
  await expect(page.getByText(/Saving searches is disabled/)).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Share').click()
  await expect(page.getByText(/Private files and benchmark objects/)).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(sentinel)
  await page.keyboard.press('Escape')
  await page.setInputFiles('#local-gp', {
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('[{}]'),
  })
  await expect(page.locator('.toast')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.kind)).toBe('import')
  await page.locator('.source').click()
  await button(page, 'Synthetic demo').click()
  await ready(page)
  const link = await page.evaluate(() => window.__leoToGeo.atlas.scene())
  expect(JSON.stringify(decodeScene(encodeScene(link)))).not.toContain(sentinel)
})
test('keyboard focus, stale search reveal, reverse playback, scope, color dimensions and shortcuts', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await button(page, 'Payload').click()
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: /Search name/ }).fill('1998-067A')
  await page.keyboard.press('Enter')
  const reveal = page.getByRole('button', { name: /Reveal 25544/ })
  await expect(reveal).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
  await page.getByLabel('Playback speed and direction').selectOption('-10')
  const start = await page.evaluate(() => window.__leoToGeo.atlas.t)
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.t)).toBeLessThan(start - 500)
  await button(page, 'Layers').click()
  for (const key of ['altitude', 'owner', 'group', 'inclination', 'period', 'perigee', 'category']) {
    await page.getByLabel('Color objects by').selectOption(key)
    await expect(page.getByLabel('Color objects by')).toHaveValue(key)
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.locator('.scope-button').click()
  await page.getByRole('button', { name: /All loaded orbits/ }).click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '4800')
  await page.locator('.viewport').focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Play')).toBeVisible()
  await page.keyboard.press('?')
  await expect(page.locator('.ap-help')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-leo-to-geo-panel]')).toHaveCount(0)
})

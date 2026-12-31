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
  button,
  settle,
  sentinel,
} from './model'
import { decodeScene, encodeScene } from '../../src/core/preferences'
import type { WorkerRequest } from '../../src/core/buffers'
import { SPAN } from '../../src/core/policy'
import { DEMO_ID } from '../../src/core/generate'
import { readFile } from 'node:fs/promises'

test('existing profiles, lessons and shared scenes survive the name change', async ({ page }) => {
  await open(page)
  await station(page)
  const previous = String.fromCharCode(97, 112, 115, 101)
  const scene = await page.evaluate((prefix) => {
    const a = window.__leoToGeo.atlas
    const prefs = { ...a.s.prefs, profile: 'Luna', watch: ['25544'] }
    const study = { current: 'sso', saved: ['orbit'], answers: { orbit: 1 } }
    localStorage.setItem(`${prefix}.profile.1`, JSON.stringify(prefs))
    localStorage.setItem(`${prefix}.study.1`, JSON.stringify(study))
    return a.scene()
  }, previous)
  const payload = Buffer.from(JSON.stringify(scene)).toString('base64url')
  await page.goto(`/?lab=1&upgrade=1#${previous}1=${payload}`)
  await ready(page)
  await expect(button(page, 'Profile · Luna')).toBeVisible()
  await expect(button(page, 'Remove from watchlist')).toBeVisible()
  await button(page, 'Share').click()
  const hash = new URL(await page.getByLabel('View link').inputValue()).hash
  expect(hash).toMatch(/^#leo-to-geo1=/)
  expect(decodeScene(hash).selection).toBe('25544')
  await page.keyboard.press('Escape')
  await page.locator('.ap-sections').getByRole('button', { name: 'Field guide' }).click()
  await expect(page.locator('dialog.workspace h1')).toContainText('SSO')
  const stored = await page.evaluate(() => ({ ...localStorage }))
  expect(JSON.parse(stored['leo-to-geo.profile.1'])).toMatchObject({ profile: 'Luna', watch: ['25544'] })
  expect(JSON.parse(stored['leo-to-geo.study.1'])).toMatchObject({
    saved: ['orbit'],
    answers: { orbit: 1 },
  })
  expect(stored[`${previous}.profile.1`]).toBeUndefined()
  expect(stored[`${previous}.study.1`]).toBeUndefined()
})

test('an offline restart reads IndexedDB without re-requesting the snapshot and preserves an explicit choice', async ({
  page,
}) => {
  await open(page, true)
  const id = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)
  await page.unrouteAll()
  let attempted = 0
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { status: 'Local service offline', manifest: null } }),
  )
  await page.route('**/api/snapshots/*', (route) => {
    attempted++
    return route.fulfill({ status: 503 })
  })
  await page.reload()
  await ready(page, 'public')
  expect(attempted).toBe(0)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(id)
  await historical(page)
  await button(page, 'Current data ready').click()
  await ready(page, 'public')
  expect(attempted).toBe(0)
})

test('invalid and missing links, fallback without storage, unavailable clipboard and snapshot substitution', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const deny = () => {
      throw new DOMException('Storage disabled', 'SecurityError')
    }
    Object.defineProperty(window, 'localStorage', { get: deny })
    Object.defineProperty(window, 'indexedDB', { get: deny })
    Object.defineProperty(navigator, 'clipboard', { get: deny })
  })
  await page.route('**/api/manifest', (route) => route.abort('failed'))
  await page.goto('/?lab=1#leo-to-geo9=unknown')
  await ready(page)
  await expect(page.locator('.toast')).toContainText('invalid or from an unsupported version')
  await button(page, 'Dismiss message').click()
  await station(page)
  await button(page, 'Add to watchlist').click()
  await expect(page.locator('.toast')).toContainText('Storage blocked')
  await button(page, 'Dismiss message').click()
  await button(page, 'Share').click()
  await button(page, 'Copy link').click()
  await expect(page.getByText(/selected link manually/)).toBeVisible()
  const field = page.getByLabel('View link')
  await expect(field).toBeFocused()
  const url = await field.inputValue()
  expect(await field.evaluate((el) => (el as HTMLTextAreaElement).selectionEnd)).toBe(url.length)
  const spec = decodeScene(new URL(url).hash)
  const missing = encodeScene({ ...spec, snapshot: `ct-${'1'.repeat(32)}` })
  const checkFallback = async () => {
    await expect(
      page.getByText('Linked snapshot unavailable. Showing a synthetic demo at its own epoch.', {
        exact: true,
      }),
    ).toBeVisible()
    await ready(page)
    await expect(button(page, 'Play')).toBeVisible()
    await expect(field).toHaveCount(0)
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(DEMO_ID)
    expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(wall)
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.selected)).toBeNull()
  }
  // Exercise the existing document and a fresh startup independently.
  await page.evaluate((hash) => {
    location.hash = hash
  }, missing)
  await checkFallback()
  await page.reload()
  await checkFallback()
})

test('a missing shared edition labels the substitute only after the demo is ready', async ({ page }) => {
  await open(page, true)
  await pause(page)
  await station(page)
  const scene = await page.evaluate(() => window.__leoToGeo.atlas.scene())
  const link = encodeScene({ ...scene, snapshot: `ct-${'2'.repeat(32)}`, t: wall + 3600_000 })
  await page.evaluate((hash) => {
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (this: Worker, msg: WorkerRequest, ...args: unknown[]) {
      if (msg.type !== 'load' || msg.source.kind !== 'demo')
        return Reflect.apply(post, this, [msg, ...args])
      Worker.prototype.postMessage = post
      window.addEventListener('release-substitute', () => Reflect.apply(post, this, [msg, ...args]), {
        once: true,
      })
      document.documentElement.dataset.demoHeld = '1'
    }
    location.hash = hash
  }, link)
  await expect(page.locator('html')).toHaveAttribute('data-demo-held', '1')
  const message = page.getByText(/Linked snapshot unavailable/)
  await expect(message).toHaveCount(0)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(scene.snapshot)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.selected?.id)).toBe('25544')
  await page.evaluate(() => window.dispatchEvent(new Event('release-substitute')))
  await ready(page)
  await expect(message).toContainText('Showing a synthetic demo at its own epoch')
  await expect(button(page, 'Play')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(wall)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.selected)).toBeNull()
  await button(page, 'Current data ready').click()
  await ready(page, 'public')
  await expect(message).toHaveCount(0)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(scene.snapshot)
})

test('profile, saved filter and scene survive local export/import and reject unrelated fields', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  await station(page)
  await button(page, 'Add to watchlist').click()
  await button(page, 'Profile · Guest').click()
  await page.getByLabel('Display name').fill(sentinel)
  await button(page, 'Save name').click()
  await page.getByLabel('Scene name').fill('Station at rest')
  await button(page, 'Save scene').click()
  await expect(button(page, 'Station at rest')).toBeVisible()
  await button(page, 'Filters').click()
  await page.getByLabel('Minimum altitude', { exact: true }).fill('500')
  await page.getByLabel('Maximum altitude', { exact: true }).fill('600')
  await page.getByPlaceholder('Search name', { exact: true }).fill('Band')
  await button(page, 'Save filters').click()
  await button(page, 'Settings').click()
  await page.getByRole('combobox', { name: 'Units', exact: true }).selectOption('imperial')
  await page.getByLabel('Graphics quality').selectOption('battery')
  await page.getByLabel('Type palette').selectOption('safe')
  await page.getByRole('combobox', { name: 'Motion', exact: true }).selectOption('reduced')
  const download = page.waitForEvent('download')
  await button(page, 'Export').click()
  const output = await download
  expect(output.suggestedFilename()).toBe('leo-to-geo-preferences.json')
  const bytes = await readFile(await output.path())
  const prefs = JSON.parse(bytes.toString())
  expect(prefs).toMatchObject({
    profile: sentinel,
    watch: ['25544'],
    units: 'imperial',
    quality: 'battery',
    palette: 'safe',
    motion: 'reduced',
  })
  expect(prefs.scenes[0].value.selection).toBe('25544')
  expect(prefs.searches[0].value.altitude).toEqual([500, 600])
  const file = page.locator('[data-leo-to-geo-panel] input[type=file]')
  await file.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...prefs, account: 'bad' })),
  })
  await expect(page.getByText(/Invalid preferences/)).toBeVisible()
  await button(page, 'Reset preferences').click()
  await button(page, 'Clear all').click()
  await expect(button(page, 'Profile · Guest')).toBeVisible()
  await file.setInputFiles({ name: 'good.json', mimeType: 'application/json', buffer: bytes })
  await expect(page.getByText('Preferences imported locally.')).toBeVisible()
  await page.reload()
  await ready(page)
  await button(page, `Profile · ${sentinel}`).click()
  await button(page, 'Band').click()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.filters.altitude)).toEqual([500, 600])
  await button(page, `Profile · ${sentinel}`).click()
  await button(page, 'Station at rest').click()
  await expect(button(page, 'Remove from watchlist')).toBeVisible()
  await expect(button(page, 'Play')).toBeVisible()
  await button(page, 'Share').click()
  const scene = decodeScene(new URL(await page.getByLabel('View link').inputValue()).hash)
  expect(scene.units).toBe('metric')
  expect(JSON.stringify(scene)).not.toContain(sentinel)
})

test('paused fast playback, exact model boundary, midnight and interrupted orbit preview agree', async ({
  page,
}) => {
  await open(page)
  await historical(page)
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.seek(a.s.entries[0].epoch)
    a.filter({ ...a.s.filters, altitude: [420, 430] })
  })
  await page.waitForFunction(() => window.__leoToGeo.atlas.s.members.matches.length === 1)
  await page.getByLabel('Playback speed and direction').selectOption('600')
  // Pause on the first qualifying frame. A separate input round trip at
  // 600× can move past the altitude band again on a busy runner.
  await page.waitForFunction(() => {
    const a = window.__leoToGeo.atlas
    if (a.t - a.s.entries[0].epoch < 500000) return false
    a.rate(0)
    return true
  })
  await expect(button(page, 'Play')).toBeVisible()
  await settle(page)
  const state = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    return {
      t: a.t,
      member: a.s.members.instant,
      h: a.s.members.heights[0],
      n: a.s.members.matches.length,
    }
  })
  expect(state.member).toBe(state.t)
  expect(state.h).toBeLessThan(420)
  expect(state.n).toBe(0)
  await page.evaluate((limit) => {
    const a = window.__leoToGeo.atlas
    a.filter({ ...a.s.filters, altitude: undefined })
    a.seek(a.s.entries[0].epoch + limit - 1000)
    a.select({ id: '25544' })
  }, SPAN)
  await page.waitForFunction(() => {
    const a = window.__leoToGeo.atlas
    return a.pair && a.t === a.s.members.instant && !!a.sample
  })
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.members.mask[0])).toBe(2)
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
  await button(page, 'Play one orbit').click()
  await expect(page.locator('.toast')).toContainText('exceed the 14-day model limit')
  await button(page, 'Dismiss message').click()
  await button(page, 'Follow').click()
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.seek(a.t + 2001)
  })
  await expect(page.getByText(/Outside the ±14 day/)).toBeVisible()
  await button(page, 'Stop following').click()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.following)).toBe(false)
  await button(page, 'Go to element epoch').click()
  await expect(button(page, 'Play one orbit')).toBeEnabled()
  await page.evaluate(() => window.__leoToGeo.atlas.seek(Date.UTC(2014, 0, 23, 23, 59, 45)))
  await button(page, 'Play one orbit').click()
  await expect(page.locator('.ap-clock')).toContainText('24 Jan 2014')
  await button(page, 'Altitude').click()
  const bars = await page.locator('.bars').boundingBox()
  if (!bars) throw Error('No bars')
  await page.mouse.move(bars.x + 60, bars.y + 33)
  await page.mouse.down()
  await page.mouse.move(bars.x + 120, bars.y + 33)
  await page.waitForFunction(() => {
    const a = window.__leoToGeo.atlas
    return !a.clock.rate && a.t === a.s.members.instant
  })
  const frozen = await page.evaluate(() => window.__leoToGeo.atlas.t)
  await page.waitForTimeout(160)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(frozen)
  await page.mouse.up()
  await button(page, 'Cancel').click()
  await button(page, 'Stop orbit').click()
  await expect(button(page, 'Play')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.clock.orbit)).toBeNull()
})

test('manual observer wins over a delayed device callback and Home protects the camera', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition(callback: (place: unknown) => void) {
          window.addEventListener(
            'supply-position',
            () => callback({ coords: { longitude: 1, latitude: 2, altitude: 350 } }),
            { once: true },
          )
        },
      },
    })
  })
  await open(page)
  await historical(page)
  await button(page, 'Ground view').click()
  await expect(button(page, 'Use device')).toBeEnabled()
  await button(page, 'Use device').click()
  await button(page, 'Use Skyfield example site · 30°').click()
  await page.evaluate(() => window.dispatchEvent(new Event('supply-position')))
  await expect(page.getByLabel('Longitude (°)')).toHaveValue('-83.8917')
  const data = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    const before = a.scene()
    a.rig.go({ lon: -1.4640994, lat: 0.7123042, zoom: 10 }, true)
    a.home()
    a.interrupt()
    return { before, after: a.scene(), site: a.s.observer }
  })
  expect(data.site?.longitude).toBeCloseTo(-83.8917)
  expect(data.before.camera).toBeUndefined()
  expect(data.after.camera?.zoom).toBe(1)
  expect(JSON.stringify(data.after)).not.toMatch(/1\.4640994|83\.8917|observer/)
})

test('restoring the active saved scene supersedes an explicit source request in flight', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  await station(page)
  const saved = await page.evaluate(() => window.__leoToGeo.atlas.scene())
  expect(saved.snapshot).toEqual(DEMO_ID)
  let reply = () => {},
    start = () => {}
  const wait = new Promise<void>((r) => {
    reply = r
  })
  const request = new Promise<void>((r) => {
    start = r
  })
  await mock(page, wait, start)
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await button(page, 'Current data ready').click()
  await request
  await page.evaluate((saved) => window.__leoToGeo.atlas.restore(saved), saved)
  reply()
  await settle(page)
  await page.waitForTimeout(350)
  const after = await page.evaluate(() => window.__leoToGeo.atlas.scene())
  expect(after).toEqual(saved)
})

test('a failed import before startup cannot strand an empty globe and startup preserves pause', async ({
  page,
}) => {
  await page.clock.setFixedTime(wall)
  let count = 0,
    release = () => {}
  const waiting = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/assets/population.worker-*.js', async (route) => {
    if (count++ === 0) await waiting
    await route.continue().catch(() => {})
  })
  await page.goto('/?lab=1', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => count).toBeGreaterThan(0)
  await pause(page)
  await page.setInputFiles('#local-gp', {
    name: 'invalid.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('a,b\n1,2'),
  })
  release()
  await ready(page)
  await expect(page.locator('.toast')).toContainText(/No usable|Invalid|Missing|GP|CSV/i)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(button(page, 'Find ISS')).toBeVisible()
})

test('same-origin service denies undocumented endpoints, cross-site reads, secrets and uploads', async ({
  request,
}) => {
  for (const path of [
    '/leo-to-geo-brief/BUILD.md',
    '/.env',
    '/server/main.ts',
    '/.cache/catalog/ledger.json',
    '/api/leo',
    '/api/proxy',
    '/api/snapshots/x',
  ]) {
    const r = await request.get(path)
    expect(r.status()).toBe(404)
    expect(await r.text()).not.toContain(sentinel)
  }
  expect(
    (await request.get('/api/manifest', { headers: { Origin: 'https://other.example' } })).status(),
  ).toBe(403)
  expect(
    (await request.get('/api/manifest', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status(),
  ).toBe(403)
  expect((await request.post('/api/manifest')).status()).toBe(405)
  const response = await request.get('/api/manifest')
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(await response.json()).toMatchObject({ manifest: null, status: 'Offline mode' })
  const first = await request.get('/maps/day.webp')
  const etag = first.headers().etag
  expect(etag).toBeTruthy()
  const warm = await request.get('/maps/day.webp', { headers: { 'If-None-Match': etag } })
  expect(warm.status()).toBe(304)
  expect((await warm.body()).byteLength).toBe(0)
  expect((await request.get('/maps/night.webp', { headers: { 'If-None-Match': etag } })).status()).toBe(
    200,
  )
})

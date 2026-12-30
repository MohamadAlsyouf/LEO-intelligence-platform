import {
  test,
  expect,
  open,
  ready,
  wall,
  fake,
  mock,
  pause,
  button,
  settle,
  historical,
  station,
} from './model'
import { DEMO_ID } from '../../src/core/generate'
import { DAY } from '../../src/core/policy'

test('a previous installation can open and migrate its verified public catalog offline', async ({
  page,
}) => {
  await open(page)
  const { bytes, manifest } = await fake()
  await page.evaluate(
    ({ encoded, manifest }) =>
      new Promise<void>((resolve, reject) => {
        const name = String.fromCharCode(97, 112, 115, 101)
        const request = indexedDB.open(`${name}.public`, 1)
        request.onerror = () => reject(request.error)
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('snapshot')
          const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
          store.put(manifest, 'meta')
          store.put({ id: manifest.id, bytes }, 'last')
        }
        request.onsuccess = () => {
          request.result.close()
          resolve()
        }
      }),
    { encoded: bytes.toString('base64'), manifest },
  )
  await page.reload()
  await ready(page, 'public')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(manifest.id)
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const request = indexedDB.open('leo-to-geo.public', 1)
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const result = db.transaction('snapshot').objectStore('snapshot').get('last')
          result.onsuccess = () => resolve(result.result?.id)
          result.onerror = () => reject(result.error)
          db.close()
        }
      }),
  )
  expect(stored).toBe(manifest.id)
})

test('manifest polls leave an in-flight public transfer intact and refuse automatic downgrades', async ({
  page,
}) => {
  await page.clock.setFixedTime(wall)
  let release = () => {},
    attempts = 0
  const delay = new Promise<void>((r) => {
    release = r
  })
  const feed = await mock(page, delay, () => attempts++)
  await page.goto('/?lab=1')
  await ready(page, 'demo')
  await expect.poll(() => attempts).toBe(1)
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await page.waitForTimeout(150)
  release()
  await ready(page, 'public')
  expect(attempts).toBe(1)
  const old = await fake(wall - 120_000)
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest: old.manifest, status: 'Previous publication' } }),
  )
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await expect
    .poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.status))
    .toContain('older publication')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(feed.id)
  expect(attempts).toBe(1)
})

test('restart prefers newer verified browser data and falls back to the service if its bytes are damaged', async ({
  page,
}) => {
  await open(page, true)
  const edition = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)
  const older = await fake(wall - 120_000)
  expect(edition).not.toBe(older.manifest.id)
  await page.unrouteAll()
  await page.route('**/api/manifest', (r) =>
    r.fulfill({ json: { manifest: older.manifest, status: 'Previous publication' } }),
  )
  const calls: string[] = []
  await page.route('**/api/snapshots/*', (r) => {
    calls.push(r.request().url().split('/').pop() ?? '')
    return r.fulfill({ body: older.bytes, contentType: 'application/json' })
  })
  await page.reload()
  await ready(page, 'public')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(edition)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.status)).toContain('newer local snapshot')
  expect(calls).toEqual([])
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('leo-to-geo.public', 1)
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('snapshot', 'readwrite')
          tx.objectStore('snapshot').put({ id, bytes: new Uint8Array([0, 1]) }, 'last')
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    edition,
  )
  await page.reload()
  await ready(page, 'public')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(older.manifest.id)
  expect(calls).toEqual([older.manifest.id])
  // The valid fallback also repairs the offline store for subsequent starts.
  await page.route('**/api/manifest', (r) => r.fulfill({ json: { manifest: null, status: 'Offline' } }))
  await page.reload()
  await ready(page, 'public')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(older.manifest.id)
  expect(calls).toEqual([older.manifest.id])
})

test('a broken new public edition preserves the last verified stored edition on untouched startup', async ({
  page,
}) => {
  await open(page, true)
  const id = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)
  const latest = await fake(wall + 30000)
  expect(id).not.toEqual(latest.manifest.id)
  await page.unrouteAll()
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest: latest.manifest, status: 'Updated' } }),
  )
  let attempts = 0
  await page.route('**/api/snapshots/*', (route) => {
    attempts++
    return route.fulfill({ status: 503 })
  })
  await page.reload()
  await ready(page, 'public')
  await expect(page.locator('.toast')).toContainText('last verified snapshot')
  await expect(button(page, 'Retry public data')).toBeVisible()
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  const [active, available] = await page.evaluate(() => [
    window.__leoToGeo.atlas.s.manifest?.id,
    window.__leoToGeo.atlas.s.latest?.id,
  ])
  expect(active).toEqual(id)
  expect(available).toEqual(latest.manifest.id)
  expect(attempts).toBe(1)
  await page.route('**/api/snapshots/*', (r) =>
    r.fulfill({ body: latest.bytes, contentType: 'application/json' }),
  )
  await button(page, 'Retry public data').click()
  await page.waitForFunction((id) => window.__leoToGeo.atlas.s.manifest?.id === id, latest.manifest.id)
})

test('a later object selection supersedes an explicit source switch', async ({ page }) => {
  await open(page)
  await pause(page)
  let release = () => {},
    entered = false
  const delay = new Promise<void>((r) => {
    release = r
  })
  await mock(page, delay, () => {
    entered = true
  })
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await button(page, 'Current data ready').click()
  await expect.poll(() => entered).toBe(true)
  await station(page)
  release()
  await settle(page)
  await page.waitForTimeout(450)
  const result = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    return { snapshot: a.s.manifest?.id, selected: a.s.selected?.id, rate: a.clock.rate, busy: a.s.busy }
  })
  expect(result).toEqual({ snapshot: DEMO_ID, selected: '25544', rate: 0, busy: '' })
})

test('short desktop shows a stale warning, source and epoch together before scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.clock.setFixedTime(wall + DAY / 3)
  await mock(page)
  await page.goto('/?lab=1')
  await ready(page, 'public')
  await station(page)
  await settle(page)
  await expect(page.locator('.ap-warning')).toHaveText('Snapshot is over 6 hours old.')
  await expect(page.locator('.ap-warning')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ap-provenance')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ap-provenance time')).toHaveText(/UTC$/)
  expect(await page.locator('.panel-body').evaluate((el) => el.scrollTop)).toBe(0)
})

test('an expired public snapshot offers an explicit jump near epoch without changing Now', async ({
  page,
}) => {
  await open(page, true)
  await page.unrouteAll()
  await page.clock.setFixedTime(wall + 20 * DAY)
  await page.reload()
  await ready(page, 'public')
  const recover = button(page, 'No valid positions · Jump to latest epoch')
  await expect(recover).toBeVisible()
  await recover.click()
  await page.waitForFunction(() => window.__leoToGeo.atlas.s.members.matches.length > 0)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(wall)
  await button(page, 'Now').click()
  await expect(recover).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.clock.live)).toBe(true)
})

test('map picking uses the edited elevation and refreshes the prediction after leaving its time span', async ({
  page,
}) => {
  await open(page)
  await historical(page)
  await pause(page)
  await button(page, 'Ground view').click()
  const threshold = page.getByLabel('Min elevation (°)')
  await expect(threshold).toHaveValue('30')
  await threshold.fill('45')
  await button(page, 'Pick on Earth').click()
  await page.mouse.click(640, 430)
  await expect(page.getByText('Passes above 45°')).toBeVisible()
  await expect(threshold).toHaveValue('45')
  await page.waitForFunction(() => !!window.__leoToGeo.atlas.analysis.passes)
  await button(page, 'Return to orbit').click()
  const at = await page.evaluate((day) => {
    const a = window.__leoToGeo.atlas
    const t = a.t + 2 * day
    a.seek(t)
    return t
  }, DAY)
  await settle(page)
  await button(page, 'Ground view').click()
  await page.waitForFunction(() => !!window.__leoToGeo.atlas.analysis.passes)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.prediction)).toBe(at)
  await expect(threshold).toHaveValue('45')
})

import type { Page } from '@playwright/test'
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
import type { WorkerRequest } from '../../src/core/buffers'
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
  const old = await fake(wall - 120_000)
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest: old.manifest, status: 'Previous publication' } }),
  )
  // The newer edition is still downloading. An older poll must not replace it.
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  const pending = await page.evaluate(() => window.__leoToGeo.atlas.s.latest?.id)
  release()
  expect(pending).toBe(feed.id)
  await ready(page, 'public')
  expect(attempts).toBe(1)
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await expect
    .poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.status))
    .toContain('older publication')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(feed.id)
  expect(attempts).toBe(1)
})

for (const action of ['download', 'cached fallback', 'pause', 'search', 'seek'] as const) {
  test(`a failed startup demo releases the pending public catalog · ${action}`, async ({ page }) => {
    let prior: string | undefined
    if (action === 'cached fallback') {
      await open(page, true)
      prior = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)
      expect(prior).toBeTruthy()
      await page.unrouteAll()
    } else await page.clock.setFixedTime(wall + 60000)
    // Hold only the demo load. The public worker can start its real transfer immediately.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, msg: WorkerRequest, ...args: unknown[]) {
        if (msg.type !== 'load' || msg.source.kind !== 'demo')
          return Reflect.apply(post, this, [msg, ...args])
        Worker.prototype.postMessage = post
        window.addEventListener(
          'fail-demo',
          () => {
            const data = { type: 'error', catalog: msg.catalog, message: 'Demo unavailable' }
            this.dispatchEvent(new MessageEvent('message', { data }))
            document.documentElement.dataset.demoFailed = '1'
          },
          { once: true },
        )
      }
    })
    let release = () => {},
      attempts = 0
    const delay = new Promise<void>((r) => {
      release = r
    })
    let id: string
    if (action === 'cached fallback') {
      const { manifest } = await fake(wall + 30000)
      id = manifest.id
      await page.route('**/api/manifest', (r) => r.fulfill({ json: { manifest, status: 'Updated' } }))
      await page.route('**/api/snapshots/*', async (r) => {
        attempts++
        await delay
        return r.fulfill({ status: 503 })
      })
    } else id = (await mock(page, delay, () => attempts++)).id
    await page.goto('/?lab=1')
    await page.waitForFunction((id) => window.__leoToGeo?.atlas.s.latest?.id === id, id)
    await page.evaluate(() => window.dispatchEvent(new Event('fail-demo')))
    await expect(page.locator('html')).toHaveAttribute('data-demo-failed', '1')
    if (action === 'pause') await pause(page)
    if (action === 'seek') await page.evaluate((t) => window.__leoToGeo.atlas.seek(t), wall + DAY)
    if (action === 'search') {
      await page.keyboard.press('Control+k')
      await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
    }
    release()
    await expect.poll(() => attempts).toBe(1)
    await page.waitForFunction(
      () =>
        !window.__leoToGeo.atlas.s.busy &&
        (!!window.__leoToGeo.atlas.s.manifest || !window.__leoToGeo.atlas.retryPublic),
    )
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(prior ?? id)
    await ready(page, 'public')
    if (action === 'search')
      await expect(page.getByRole('combobox', { name: /Search name/ })).toHaveValue('ISS')
    if (action === 'pause')
      expect(await page.evaluate(() => window.__leoToGeo.atlas.clock.at())).toBe(wall + 60000)
    if (action === 'seek')
      expect(await page.evaluate(() => window.__leoToGeo.atlas.clock.at())).toBe(wall + DAY)
    const active = await page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      return {
        available: a.s.latest?.id,
        matches: a.s.members.matches.length,
        live: a.clock.live,
        rate: a.clock.rate,
      }
    })
    expect(active).toMatchObject({
      available: id,
      live: action !== 'pause' && action !== 'seek',
      rate: action === 'pause' || action === 'seek' ? 0 : 1,
    })
    expect(active.matches).toBeGreaterThan(0)
    expect(attempts).toBe(1)
  })
}

async function damageCopy(
  page: Page,
  edition: string,
  damage: 'missing' | 'changed' | 'mismatched' = 'changed',
) {
  await page.evaluate(
    ({ id, damage }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('leo-to-geo.public', 1)
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('snapshot', 'readwrite')
          const store = tx.objectStore('snapshot')
          if (damage === 'missing') store.delete('last')
          else if (damage === 'mismatched') {
            const request = store.get('last')
            request.onsuccess = () =>
              store.put({ ...request.result, id: `ct-${'9'.repeat(32)}` }, 'last')
          } else store.put({ id, bytes: new Uint8Array([0, 1]) }, 'last')
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
    { id: edition, damage },
  )
}

test('matching saved bytes skip a second transfer, damaged bytes are repaired once', async ({
  page,
}) => {
  await page.clock.setFixedTime(wall)
  let requests = 0
  const feed = await mock(page, undefined, () => requests++)
  await page.goto('/?lab=1')
  await ready(page, 'public')
  const reopen = async () => {
    await page.reload()
    await ready(page, 'public')
    const result = await page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      return [a.s.manifest?.id, a.s.latest?.id, a.retryPublic]
    })
    expect(result).toEqual([feed.id, feed.id, false])
  }
  await reopen()
  expect(requests).toBe(1)
  await damageCopy(page, feed.id)
  await reopen()
  expect(requests).toBe(2)
  await reopen()
  expect(requests).toBe(2)
})

for (const damage of ['changed', 'missing', 'mismatched'] as const) {
  test(`restart prefers newer verified browser data and repairs a ${damage} copy`, async ({ page }) => {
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
    await damageCopy(page, edition ?? '', damage)
    await page.reload()
    await ready(page, 'public')
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(older.manifest.id)
    expect(calls).toEqual([older.manifest.id])
    // The valid fallback also repairs the offline store for subsequent starts.
    await page.route('**/api/manifest', (r) =>
      r.fulfill({ json: { manifest: null, status: 'Offline' } }),
    )
    await page.reload()
    await ready(page, 'public')
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(older.manifest.id)
    expect(calls).toEqual([older.manifest.id])
  })
}

test('opening an older edition leaves an intact newer offline copy in place', async ({ page }) => {
  await open(page, true)
  const fresh = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)
  const old = await fake(wall - 120_000)
  expect(fresh).toBeTruthy()
  expect(fresh).not.toBe(old.manifest.id)
  await page.route('**/api/snapshots/*', (r) =>
    r.fulfill({ body: old.bytes, contentType: 'application/json' }),
  )
  await page.evaluate(
    (id) => window.__leoToGeo.atlas.switchSource({ kind: 'public', id }),
    old.manifest.id,
  )
  await page.waitForFunction((id) => window.__leoToGeo.atlas.s.manifest?.id === id, old.manifest.id)
  await ready(page, 'public')
  await page.route('**/api/manifest', (r) => r.fulfill({ json: { manifest: null, status: 'Offline' } }))
  await page.reload()
  await ready(page, 'public')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toBe(fresh)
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

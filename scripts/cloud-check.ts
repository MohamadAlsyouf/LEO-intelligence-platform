import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { server } from './local'
import { chromium, expect, type Page } from '@playwright/test'
import { validateManifest } from '../src/catalog/snapshot'

// Exercise the actual public-only artifact before allowing its upload.
const manifest = validateManifest(JSON.parse(await readFile('dist/catalog/manifest.json', 'utf8')))
const bytes = gunzipSync(await readFile(`dist/catalog/${manifest.id}.bin`))
const app = await server(4197, false, true)
const url = `${app.url}/?lab=1&graphics=map`

async function displayed(page: Page) {
  await page.waitForFunction(
    (id) => {
      const atlas = window.__leoToGeo?.atlas
      return atlas?.s.manifest?.id === id && atlas.s.members.matches.length > 0
    },
    manifest.id,
    { timeout: 45_000 },
  )
  await expect(page.locator('.source-block')).not.toContainText(/ago|Load GP file/)
}

try {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let checks = 0
    let downloads = 0
    const workers: string[] = []
    await page.route('**/assets/population.worker-*', (route) => {
      workers.push(route.request().url())
      if (workers.length === 1)
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
      return route.continue()
    })
    await page.route('**/api/manifest', (route) => {
      checks++
      return route.fulfill({ json: { manifest } })
    })
    await page.route('**/api/snapshots/*', (route) => {
      downloads++
      return route.fulfill({ contentType: 'application/json', body: bytes })
    })
    await page.goto(url)
    await displayed(page)
    assert.equal(workers.length, 2)
    assert.match(workers[1], /[?&]retry=/)
    await page.reload()
    await displayed(page)
    assert.equal(checks, 2)
    assert.equal(downloads, 1, 'reuse verified bytes only for an unchanged ID')
    await page.close()

    for (const outage of ['manifest', 'snapshot']) {
      // A new context has neither IndexedDB nor an HTTP cache to fall back on.
      const cold = await browser.newPage()
      let backup = false
      cold.on('response', (r) => {
        if (r.url().endsWith(`/catalog/${manifest.id}.bin`) && r.ok()) backup = true
      })
      await cold.route('**/api/manifest', (route) =>
        outage === 'manifest' ? route.fulfill({ status: 503 }) : route.fulfill({ json: { manifest } }),
      )
      await cold.route('**/api/snapshots/*', (route) => route.fulfill({ body: 'damaged' }))
      await cold.goto(url)
      await displayed(cold)
      assert.ok(backup, `missing backup after ${outage} failure`)
      assert.equal(await cold.evaluate(() => window.__leoToGeo.atlas.s.latest?.id), manifest.id)
      await cold.close()
    }
    // A second check succeeds while the deployment backup is still loading.
    // If the backup then fails, the prepared worker must take over immediately.
    const overlap = await browser.newPage()
    let polls = 0
    await overlap.route('**/api/manifest', (r) =>
      ++polls === 1 ? r.fulfill({ status: 503 }) : r.fulfill({ json: { manifest } }),
    )
    await overlap.route('**/api/snapshots/*', (r) =>
      r.fulfill({ contentType: 'application/json', body: bytes }),
    )
    let release!: () => void
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await overlap.route('**/catalog/*.bin', async (r) => {
      await hold
      await r.fulfill({ status: 503 })
    })
    const started = overlap.waitForRequest('**/catalog/*.bin')
    await overlap.goto(url)
    await started
    await overlap.evaluate(() => window.__leoToGeo.atlas.refresh())
    release()
    await displayed(overlap)
    assert.equal(polls, 2)
    await overlap.close()
    // No usable source on the first attempt. The same content ID must be
    // retried automatically, without user interaction or a page reload.
    const recovering = await browser.newPage()
    let attempts = 0
    await recovering.route('**/api/manifest', (r) => r.fulfill({ json: { manifest } }))
    await recovering.route('**/api/snapshots/*', (r) =>
      ++attempts === 1
        ? r.fulfill({ status: 503 })
        : r.fulfill({ contentType: 'application/json', body: bytes }),
    )
    await recovering.route('**/catalog/**', (r) => r.fulfill({ status: 503 }))
    await recovering.goto(url)
    await displayed(recovering)
    assert.equal(attempts, 2)
    await recovering.close()
    console.log('Verified worker recovery, reload, backup startup and automatic same-edition retry.')
  } finally {
    await browser.close()
  }
} finally {
  app.close()
}

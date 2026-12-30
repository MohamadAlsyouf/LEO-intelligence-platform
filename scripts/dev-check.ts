import './local'
import { strict as assert } from 'node:assert'
import { chromium } from '@playwright/test'
import { server } from './local'
import { sentinel } from './test-marker'

// Exercise the same Vite + React StrictMode route used by npm start without
// relying on a cache or contacting an upstream provider.
const app = await server(4193, false, true, true)
const failures: string[] = []
try {
  const browser = await chromium.launch({ channel: 'chromium' })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (e) => failures.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') failures.push(m.text().slice(0, 200))
    })
    page.on('request', (r) => {
      if (r.url().startsWith('http') && new URL(r.url()).origin !== app.url)
        failures.push('Unexpected external request')
    })
    await page.goto(`${app.url}/?lab=1`)
    await page.waitForFunction(
      () => window.__leoToGeo?.atlas.s.manifest?.kind === 'demo' && window.__leoToGeo.atlas.pair,
    )
    await page.keyboard.press('/')
    await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
    await page.getByRole('option').first().waitFor()
    await page.keyboard.press('Enter')
    await page.waitForFunction(
      () =>
        window.__leoToGeo.atlas.s.selected?.id === '25544' &&
        window.__leoToGeo.atlas.analysis.samples.length &&
        window.__leoToGeo.display.stats().point,
    )
    assert.equal(await page.locator('.viewport canvas').count(), 2)
    assert.equal(await page.locator('.viewport canvas:visible').count(), 1)
    assert.equal(await page.locator('.viewport .target').count(), 1)
    assert.equal(page.workers().length, 2)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !window.__leoToGeo.atlas.s.selected)
    await page.waitForTimeout(300)
    assert.equal(page.workers().length, 1)
    const counts = await page.evaluate(() => ({
      catalog: window.__leoToGeo.atlas.s.entries.length,
      graphics: window.__leoToGeo.atlas.s.context,
      draws: window.__leoToGeo.display.stats().draws,
    }))
    assert.equal(counts.catalog, 4800)
    const manifest = await page.request.get(`${app.url}/api/manifest`)
    assert.equal((await manifest.json()).manifest, null)
    const content = await page.content()
    assert.ok(!content.includes(sentinel))
    for (const name of [
      'server/main.ts',
      'leo-to-geo-brief/BUILD.md',
      '.env.example',
      'tests/fixtures/tiny.csv',
    ]) {
      const r = await page.request.get(`${app.url}/${name}`, { headers: { accept: 'text/plain' } })
      assert.ok([403, 404].includes(r.status()), `Should not serve ${name} (HTTP ${r.status()})`)
    }
    assert.deepEqual(failures, [])
    console.log(
      'Verified offline development start, StrictMode remount, ISS, worker teardown and private routes.',
      counts,
    )
  } finally {
    await browser.close()
  }
} finally {
  app.close()
}

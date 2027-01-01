import './local'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { chromium, expect, type Page } from '@playwright/test'
import { server } from './local'
import { sentinel } from './test-marker'

// Exercise the same Vite + React StrictMode route used by npm start without
// relying on a cache or contacting an upstream provider.
const app = await server(4193, false, true, true)
const failures: string[] = []

// StrictMode runs layout effects twice. On a slow first download neither
// pass should pull focus back from a control reached with Tab.
async function delayedFocus(page: Page, view: 'Guide' | 'Rankings') {
  const guide = view === 'Guide'
  const chunk = guide ? /\/study\/Guide\.tsx/ : /\/ui\/Rankings\.tsx/
  await page.setViewportSize({ width: guide ? 900 : 390, height: 798 })
  let resume!: () => void
  const hold = new Promise<void>((resolve) => {
    resume = resolve
  })
  await page.route(chunk, async (route) => {
    await hold
    await route.continue()
  })
  try {
    await page.goto(`${app.url}/?lab=1&graphics=map`)
    await page.waitForFunction(() => !!window.__leoToGeo?.atlas.pair)
    const request = page.waitForRequest(chunk)
    if (guide) {
      await page.locator('.ap-sections').getByRole('button', { name: 'Field guide' }).click()
    } else {
      // Start in a narrow ranking detail, which normally focuses its Back button.
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        const id = a.s.entries.find((entry) => entry.owner)?.owner ?? 'DEMO'
        a.workspace({ page: 'rankings', association: { by: 'owner', id } })
      })
    }
    await request
    const dialog = page.locator('dialog.workspace')
    await dialog.getByRole('status').waitFor()
    await dialog.getByRole('button', { name: 'Rankings', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Directory', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    const tab = dialog.getByRole('button', { name: 'Field guide', exact: true })
    await expect(tab).toBeFocused()
    resume()
    await dialog
      .locator(guide ? '.guide-main' : '.rank-detail > button')
      .first()
      .waitFor()
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    await expect(tab).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  } finally {
    resume()
    await page.unroute(chunk)
  }
}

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
      'docs/brief/BUILD.md',
      'server/.env.example',
      'tests/fixtures/tiny.csv',
    ]) {
      // Paths outside src/ must also be denied through Vite's filesystem route.
      for (const path of [name, `@fs/${resolve(name).replaceAll('\\', '/')}`]) {
        const r = await page.request.get(`${app.url}/${path}`, { headers: { accept: 'text/plain' } })
        assert.ok([403, 404].includes(r.status()), `Should not serve ${path} (HTTP ${r.status()})`)
      }
    }
    await delayedFocus(page, 'Guide')
    await delayedFocus(page, 'Rankings')
    assert.deepEqual(failures, [])
    console.log(
      'Verified offline development start, StrictMode focus, ISS, worker teardown and private routes.',
      counts,
    )
  } finally {
    await browser.close()
  }
} finally {
  app.close()
}

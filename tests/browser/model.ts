import { test as base, expect, type Page } from '@playwright/test'
import { sentinel } from '../../scripts/test-marker'
import { StagedCatalog } from '../../server/providers/data'
import { generated, DEMO_UTC } from '../../src/core/generate'
import { createOrbit, sampleAt, meanOrbit } from '../../src/physics'
import type { GPRecord } from '../../src/shared'

export const wall = DEMO_UTC
export { sentinel }
export const records = generated(1400).records
records[0].name = records[0].omm.OBJECT_NAME = 'ISS (ZARYA)'
records[1].name = records[1].omm.OBJECT_NAME = 'ISS MODULE'
function csv(group: GPRecord[]) {
  const headers = [...Object.keys(records[0].omm), 'OBJECT_TYPE', 'OWNER']
  return `${[headers.join(','), ...group.map((e) => [...Object.values(e.omm), e.category, e.owner ?? ''].join(','))].join('\n')}\n`
}
export async function fake(t = wall) {
  const stage = new StagedCatalog()
  stage.add('gp', 'active', csv(records.filter((x) => x.category !== 'Debris')), t, 1)
  stage.add('gp', 'iridium-33-debris', csv(records.filter((x) => x.category === 'Debris')), t, 1)
  return stage.encode(t)
}
export function independent(t: number, onlyPayload = false) {
  return records
    .filter((r) => {
      const { apogee, perigee } = meanOrbit(r)
      const h = sampleAt(createOrbit(r), t)?.height ?? -1
      return (
        (!onlyPayload || r.category === 'Payload') &&
        perigee > 0 &&
        apogee <= 2000 &&
        h >= 500 &&
        h <= 600
      )
    })
    .map((r) => r.id)
    .sort()
}
export const test = base.extend<{ observeErrors: undefined }>({
  observeErrors: [
    async ({ page, browser }, use, info) => {
      const errors: string[] = []
      info.annotations.push({ type: 'engine', description: browser.version() })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400 && !r.url().includes('/api/')) errors.push(`Missing asset ${r.url()}`)
      })
      page.on('requestfailed', (r) => {
        const detail = r.failure()?.errorText ?? ''
        if (!r.url().includes('/api/') && !/ABORT|cancel|NS_BINDING/i.test(detail))
          errors.push(`Request failed ${r.url()} ${detail}`)
      })
      page.on('console', (m) => {
        if (m.text().includes(sentinel)) errors.push('Test marker leaked to the console')
        if (
          m.type() === 'error' &&
          !m.location().url.includes('/api/') &&
          !/WebGL context was lost/.test(m.text())
        )
          errors.push(m.text().slice(0, 300))
      })
      page.on('request', (r) => {
        if (!r.url().startsWith('http://127.0.0.1:4194/') && !/^(?:blob:|data:)/.test(r.url()))
          errors.push('Unexpected external request')
      })
      await use(undefined)
      expect(errors, 'browser errors').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
export async function mock(page: Page, delay?: Promise<unknown>, started?: () => void) {
  const { bytes, manifest } = await fake()
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest, status: 'Fixture', refreshing: false } }),
  )
  await page.route('**/api/snapshots/*', async (route) => {
    started?.()
    if (delay) await delay
    if (route.request().url().endsWith(manifest.id))
      await route.fulfill({ body: bytes, contentType: 'application/json' })
    else await route.fulfill({ status: 404 })
  })
  return manifest
}
export async function ready(page: Page, kind = 'demo') {
  await page.waitForFunction(
    (k) =>
      window.__leoToGeo?.atlas.s.manifest?.kind === k &&
      !!window.__leoToGeo.atlas.pair &&
      !window.__leoToGeo.atlas.s.computing,
    kind,
  )
  await page.evaluate(() => document.fonts.ready)
}
export async function open(page: Page, current = false, query = '') {
  await page.clock.setFixedTime(wall)
  if (current) await mock(page)
  await page.goto(`/?lab=1${query}`)
  await ready(page, current ? 'public' : 'demo')
}
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export async function station(page: Page, id = 'ISS') {
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: /Search name/ }).fill(id)
  await expect(page.getByRole('option').first()).toContainText('25544')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
}
export async function historical(page: Page) {
  await page.locator('.source').click()
  await button(page, 'Historical ISS · 2014').click()
  await ready(page, 'historical')
  await expect(page.getByText('ISS (ZARYA)', { exact: true }).first()).toBeVisible()
}
export async function pause(page: Page) {
  await button(page, 'Pause').click()
  await expect(button(page, 'Play')).toBeVisible()
}
export async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await page.waitForFunction(
    () =>
      !window.__leoToGeo.atlas.reveal &&
      Math.abs(window.__leoToGeo.atlas.rig.box.width - innerWidth) < 1 &&
      Math.abs(window.__leoToGeo.atlas.rig.box.height - innerHeight) < 1 &&
      !window.__leoToGeo.display.stats().moving &&
      !!window.__leoToGeo.atlas.pair &&
      !window.__leoToGeo.atlas.s.computing,
  )
}
export async function jump(page: Page, time: string) {
  await page.locator('.ap-clock').click()
  await page.locator('input[type=datetime-local]').fill(time)
  await button(page, 'Jump').click()
  await page.waitForFunction(
    (t) => window.__leoToGeo.atlas.t === t && !!window.__leoToGeo.atlas.pair,
    Date.parse(`${time}Z`),
  )
}

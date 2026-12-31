import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { createOrbit, fixed, sampleAt } from '../../src/physics'
import type { GroundMap } from '../../src/scene/map'
import { expect, open, pause, records, settle, test, wall } from './model'

async function isolateStation(page: Page, view: 'globe' | 'map') {
  await open(page, false, view === 'map' ? '&graphics=map' : '')
  await pause(page)
  const context = await page.evaluate(() => window.__leoToGeo.atlas.s.context)
  test.skip(view === 'globe' && context === 'map', 'WebGL2 unavailable')
  expect(context).toBe(view)

  // Aim at the direct propagation so the expected center is independent of the pick index.
  const station = sampleAt(createOrbit(records[0]), wall)
  if (!station) throw Error('Missing demo station')
  const { x, y, z } = fixed(station.position, wall)
  await page.evaluate(
    ({ t, camera }) => {
      const a = window.__leoToGeo.atlas
      a.seek(t)
      a.filter({ ...a.s.filters, group: 'Crewed analogue', inclination: [51, 52] })
      a.rig.go(camera, true)
    },
    { t: wall, camera: { lon: Math.atan2(y, x), lat: Math.atan2(z, Math.hypot(x, y)), zoom: 3 } },
  )
  await settle(page)
  return page.evaluate((sample) => {
    const { atlas, display } = window.__leoToGeo
    if (atlas.s.members.matches.length !== 1) throw Error('Expected one pickable station')
    const { map } = display as unknown as { map?: GroundMap }
    return map ? map.position(sample) : { x: atlas.rig.cx, y: atlas.rig.cy }
  }, station)
}

for (const view of ['globe', 'map'] as const) {
  test(`${view} renders a visible station silhouette`, async ({ page }) => {
    const { x, y } = await isolateStation(page, view)
    const clip = { x: Math.floor(x) - 18, y: Math.floor(y) - 18, width: 36, height: 36 }
    // Compare the same view with the station filtered out. The detailed
    // solar arrays can be darker than Earth while the truss is brighter.
    async function crop() {
      const image = await page.screenshot({ scale: 'css', clip })
      return sharp(image).removeAlpha().raw().toBuffer()
    }
    async function footprint() {
      const full = await crop()
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.filter({ ...a.s.filters, categories: [] })
      })
      await settle(page)
      const background = await crop()
      const columns = new Set<number>()
      let pixels = 0
      for (let i = 0; i < full.length; i += 3) {
        const delta =
          Math.abs(full[i] - background[i]) +
          Math.abs(full[i + 1] - background[i + 1]) +
          Math.abs(full[i + 2] - background[i + 2])
        if (delta > 90) {
          columns.add((i / 3) % clip.width)
          pixels++
        }
      }
      expect(pixels).toBeGreaterThan(28)
      expect(columns.size).toBeGreaterThanOrEqual(9)
      return columns.size
    }
    const close = await footprint()
    if (view === 'globe') {
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.filter({ ...a.s.filters, categories: ['Payload'] })
        a.zoom(1 / 3)
      })
      await settle(page)
      expect(close).toBeGreaterThan((await footprint()) * 1.4)
    }
  })

  test(`${view} hover marks the object center and an off-center click selects it`, async ({ page }) => {
    const { x, y } = await isolateStation(page, view)
    await page.mouse.move(x + 10, y)
    await expect(page.locator('.hover-label strong')).toHaveText('ISS (demo)')
    await expect(page.locator('.hover-label span')).toHaveText('Space station · LEO')
    await expect(page.locator('.hover-label')).toBeVisible()
    const ring = page.locator('.hover-ring')
    await expect(ring).toHaveJSProperty('hidden', false)
    const center = await ring.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })
    expect(Math.hypot(center.x - x, center.y - y)).toBeLessThan(1)
    await page.mouse.click(x + 10, y)
    await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
    const image = await page.locator('.hover-label img').getAttribute('src')
    expect(image).toBeTruthy()
    await expect(page.locator('.target-art')).toHaveAttribute('src', image as string)
    await expect(page.locator('.ap-object img')).toHaveAttribute('src', image as string)
    await expect(ring).toHaveJSProperty('hidden', true)
  })

  test.describe(`${view} touch picking`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 })
    test('a tap 20 CSS pixels from a marker selects the object', async ({ page }) => {
      const { x, y } = await isolateStation(page, view)
      await page.touchscreen.tap(x + 20, y)
      await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('25544')
    })
  })
}

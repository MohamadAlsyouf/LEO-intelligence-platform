import { test, expect, open, ready, station, button, settle, pause } from './model'
import type { Page } from '@playwright/test'
import sharp from 'sharp'

async function onScreen(page: Page) {
  await settle(page)
  // The anchor stays on the direct solution. The artwork is centered inside the ring.
  await expect(page.locator('.target')).toHaveJSProperty('hidden', false)
  expect(await page.locator('.target').evaluate((el) => getComputedStyle(el, '::before').width)).toBe(
    '48px',
  )
  await expect(page.locator('.target-art')).toBeVisible()
  await expect(page.locator('.target-label')).toBeVisible()
  const ok = await page.evaluate(() => {
    const box = (q: string) => document.querySelector(q)?.getBoundingClientRect()
    const label = box('.target-label'),
      panel = box('.ap-frame'),
      header = box('.ap-header'),
      deck = box('.ap-deck')
    const p = window.__leoToGeo.display.stats().point
    if (!label || !panel || !header || !deck || !p) return false
    return (
      label.left >= 0 &&
      label.right <= innerWidth + 1 &&
      label.top >= header.bottom - 1 &&
      label.bottom <= deck.top + 1 &&
      (label.right <= panel.left + 1 || label.bottom <= panel.top + 1) &&
      (p.x < panel.left || p.y < panel.top)
    )
  })
  expect(ok).toBe(true)
}

test('a blocked worker shows an actionable startup message', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined })
  })
  await page.goto('/?lab=1')
  await expect(page.getByRole('alert')).toContainText('web workers')
  await expect(button(page, 'Reload atlas')).toBeEnabled()
})

test('a blocked canvas releases the catalog worker and offers a working reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('canvas-blocked-once')) return
    sessionStorage.setItem('canvas-blocked-once', '1')
    const active = new Set<Worker>()
    const send = Worker.prototype.postMessage
    const close = Worker.prototype.terminate
    Worker.prototype.postMessage = function (...args) {
      active.add(this)
      return Reflect.apply(send, this, args)
    }
    Worker.prototype.terminate = function () {
      active.delete(this)
      close.call(this)
    }
    Object.assign(window, { active })
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null })
  })
  await page.goto('/?lab=1')
  await expect(page.getByRole('alert')).toContainText('2D map')
  expect(await page.evaluate(() => Reflect.get(window, 'active').size)).toBe(0)
  await button(page, 'Reload atlas').click()
  await ready(page)
  await expect(button(page, 'Pause')).toBeEnabled()
})

test('2D fallback keeps catalog, follow, ground trace, observer picking, time and details usable', async ({
  page,
}) => {
  await open(page, false, '&graphics=map')
  await expect(page.locator('.atlas')).toHaveAttribute('data-context', 'map')
  await expect(page.locator('.ground-map')).toBeVisible()
  await pause(page)
  await button(page, 'Catalog').click()
  await page.getByRole('searchbox', { name: 'Filter catalog rows' }).fill('25544')
  await page.locator('.object-row').first().click()
  await button(page, 'Ground track').click()
  await button(page, 'Follow').click()
  await onScreen(page)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.layers.track)).toBe(true)
  await button(page, 'Stop following').click()
  await button(page, 'Ground view').click()
  await button(page, 'Pick on Earth').click()
  await page.mouse.click(627, 420)
  await expect(page.locator('.sky')).toBeVisible()
  await button(page, 'Return to orbit').click()
  await button(page, 'Layers').click()
  await expect(page.getByLabel('Orbit path')).toBeDisabled()
  await expect(page.getByText(/require WebGL/)).toBeVisible()
  await page.keyboard.press('Escape')
  const t = await page.evaluate(() => window.__leoToGeo.atlas.t)
  await button(page, 'Step back one minute').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(t - 60000)
})

test('a far-side seek can reveal the subject without following or changing the instant', async ({
  page,
}) => {
  await open(page)
  await station(page)
  await pause(page)
  await button(page, 'Follow').click()
  await onScreen(page)
  await button(page, 'Stop following').click()
  const target = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    const t = Math.round(a.t + a.s.entries[0].period * 30000)
    a.seek(t)
    return t
  })
  await settle(page)
  if ((await page.evaluate(() => window.__leoToGeo.atlas.s.context)) === 'globe') {
    await button(page, 'Reveal object').click()
    await onScreen(page)
  }
  await expect(button(page, 'Follow')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(target)
})

async function recenterSelection(page: Page, expanded = false) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  test.skip(await page.evaluate(() => window.__leoToGeo.atlas.s.context === 'map'), 'WebGL2 unavailable')
  await station(page)
  await pause(page)
  if (expanded) await button(page, 'Expand sheet').tap()
  await button(page, 'Follow').click()
  await settle(page)
  await button(page, 'Stop following').click()
  const t = await page.evaluate((bottom) => {
    const { atlas: a } = window.__leoToGeo
    const { rig, sample } = a
    if (!sample) throw Error('No station position')
    // Keep the marker center inside the world, 12 CSS pixels from an edge.
    // Solve the perspective projection along the current meridian.
    const { lat, lon } = rig.state
    const { x, y, z } = sample.position
    const radius = Math.hypot(x, y, z) / 6378.137
    const f = rig.box.height / (2 * Math.tan((rig.camera.fov * Math.PI) / 360))
    const d = Math.hypot(1, f / ((rig.radius * 3) / rig.state.zoom))
    const dy = !bottom && lat > 0 ? rig.box.top + 12 - rig.cy : rig.box.bottom - 12 - rig.cy
    const shift = Math.asin((d * dy) / (radius * Math.hypot(f, dy))) - Math.atan(dy / f)
    rig.go({ lon, lat: lat + shift, zoom: 3 }, true)
    a.invalidate()
    return a.t
  }, expanded)
  await settle(page)
  const margin = () =>
    page.evaluate(() => {
      const { atlas, display } = window.__leoToGeo
      const p = display.stats().point
      const { top, bottom } = atlas.rig.box
      return p ? Math.min(p.y - top, bottom - p.y) : -1
    })
  expect(await margin()).toBeCloseTo(12, 1)
  const reveal = button(page, 'Reveal object')
  await expect(reveal).toBeInViewport()
  if (expanded) {
    const control = await reveal.boundingBox()
    const sheet = await page.locator('.ap-frame').boundingBox()
    expect(control && sheet && control.y >= sheet.y && control.height >= 44).toBe(true)
    await reveal.tap()
  } else await reveal.click()
  await onScreen(page)
  expect(await margin()).toBeGreaterThan(24)
  await expect(button(page, 'Reveal object')).toHaveCount(0)
  await expect(button(page, 'Follow')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.t)).toBe(t)
}

test('a partially clipped selection can be recentered without starting Follow', async ({ page }) => {
  await recenterSelection(page)
})

test.describe('phone inspector header', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true })
  test('Reveal stays clear of the marker above an expanded sheet', async ({ page }) => {
    await recenterSelection(page, true)
  })
})

test('decoded detail textures match the image fallback in orientation, light and color', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  test.skip(await page.evaluate(() => window.__leoToGeo.atlas.s.context === 'map'), 'WebGL2 unavailable')
  async function globeRegion() {
    await page.waitForFunction(() => window.__leoToGeo?.atlas.pair)
    await page.evaluate(() => {
      const { atlas: a } = window.__leoToGeo
      a.seek(a.anchor)
      a.home()
    })
    await page.waitForFunction(() => {
      const { display, atlas } = window.__leoToGeo
      const { globe } = display as unknown as {
        globe: { earth: { uniforms: Record<string, { value: { image: { width: number } } }> } }
      }
      return (
        atlas.t === atlas.anchor &&
        ['day', 'night', 'clouds'].every((key) => globe.earth.uniforms[key].value.image?.width > 1024)
      )
    })
    await settle(page)
    const shot = await page.screenshot({
      scale: 'css',
      clip: { x: 465, y: 188, width: 510, height: 510 },
    })
    return sharp(shot).removeAlpha().raw().toBuffer()
  }
  const actual = await globeRegion()
  const decoded = await page.evaluate(() => {
    const display = window.__leoToGeo.display as unknown as {
      globe: { earth: { uniforms: Record<string, { value: { image: unknown } }> } }
    }
    return ['day', 'night', 'clouds'].map((key) =>
      Object.prototype.toString.call(display.globe.earth.uniforms[key].value.image),
    )
  })
  await page.addInitScript(() =>
    Object.defineProperty(window, 'createImageBitmap', { value: undefined }),
  )
  await page.reload()
  const fallback = await globeRegion()
  expect(actual.length).toEqual(fallback.length)
  let changed = 0,
    light = 0,
    dark = 0
  for (let i = 0; i < actual.length; i++) {
    if (Math.abs(actual[i] - fallback[i]) > 12) changed++
    if (actual[i] > 150) light++
    if (actual[i] < 40) dark++
  }
  expect(light / actual.length).toBeGreaterThan(0.05)
  expect(dark / actual.length).toBeGreaterThan(0.1)
  expect(changed / actual.length).toBeLessThan(0.01)
  await info.attach('earth-textures', {
    contentType: 'application/json',
    body: JSON.stringify({ decoded, channels: actual.length, changedOver12: changed, light, dark }),
  })
})

test('lost WebGL context falls back, recovers and preserves the selected ID and clock', async ({
  page,
}) => {
  await open(page)
  await station(page)
  await pause(page)
  await button(page, 'Follow').click()
  await onScreen(page)
  const start = await page.evaluate(() => {
    const context = document.querySelector('canvas')?.getContext('webgl2')
    const ext = context?.getExtension('WEBGL_lose_context')
    if (!ext) return null
    window.addEventListener('restore-gl', () => ext.restoreContext(), { once: true })
    ext.loseContext()
    return window.__leoToGeo.atlas.t
  })
  test.skip(start === null, 'This graphics driver has no WEBGL_lose_context extension')
  await expect(page.locator('.atlas')).toHaveAttribute('data-context', 'lost')
  await expect(page.locator('.ground-map')).toBeVisible()
  await expect(button(page, 'Stop following')).toBeVisible()
  await page.waitForTimeout(250)
  await page.evaluate(() => window.dispatchEvent(new Event('restore-gl')))
  await expect(page.locator('.atlas')).toHaveAttribute('data-context', 'globe')
  await onScreen(page)
  const state = await page.evaluate(() => ({
    t: window.__leoToGeo.atlas.t,
    id: window.__leoToGeo.atlas.s.selected?.id,
    stats: window.__leoToGeo.display.stats(),
  }))
  expect(state.t).toBe(start)
  expect(state.id).toBe('25544')
  expect(state.stats.submitted).toBe(4800)
  expect(state.stats.draws).toBeGreaterThanOrEqual(4)
})

// The demo already starts at a fixed UTC. In these high-DPR interactions
// let the app and Playwright's stability checks use the same native frame
// clock. Installing a mock clock would submit draws on an independent timer.
async function openGraphicsDemo(page: Page) {
  await page.goto('/?lab=1')
  await ready(page, 'demo')
}

for (const dpr of [1, 2]) {
  test.describe(`DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr })
    test('on-canvas dense picks agree with the ranked chooser, label survives keyboard zoom and resize', async ({
      page,
    }) => {
      await openGraphicsDemo(page)
      await pause(page)
      await settle(page)
      const target = await page.evaluate(() => {
        const { atlas: a, display: d } = window.__leoToGeo
        const hit = d as unknown as {
          pick: (x: number, y: number, r: number) => { index: number; distance: number }[]
        }
        for (let x = 440; x < 990; x += 2)
          for (let y = 155; y < 750; y += 2) {
            const points = hit.pick(x, y, 7)
            if (
              points.length > 1 &&
              points[0].distance < 2 &&
              points[1].distance < points[0].distance + 1.5
            )
              return { x, y, ids: points.slice(0, 2).map((p) => a.s.entries[p.index].id) }
          }
        return null
      })
      if (!target) throw Error('Expected overlapping glyphs in dense field')
      await page.mouse.click(target.x, target.y)
      const rows = page.locator('[data-leo-to-geo-panel=candidates] .object-row')
      await expect(rows.first()).toContainText(target.ids[0])
      await expect(rows.nth(1)).toContainText(target.ids[1])
      await rows.nth(1).click()
      await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText(target.ids[1])
      await onScreen(page)
      await button(page, 'Follow').click()
      await onScreen(page)
      await page.setViewportSize({ width: 1280, height: 720 })
      await onScreen(page)
      await page.locator('.viewport').focus()
      await page.keyboard.press('=')
      await onScreen(page)
      await page.setViewportSize({ width: 390, height: 844 })
      await onScreen(page)
    })
  })
}

for (const [width, height] of [
  [390, 844],
  [360, 800],
]) {
  test.describe(`${width} px touch input`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 2 })
    test('mobile ISS, sheet stops, UTC controls, altitude cancel and apply, landscape', async ({
      page,
    }) => {
      await openGraphicsDemo(page)
      await button(page, 'Search objects').tap()
      await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
      await page.getByRole('option').first().tap()
      const sheet = page.locator('.ap-frame')
      await expect(sheet).toHaveAttribute('data-size', 'half')
      await onScreen(page)
      await button(page, 'Follow').tap()
      await button(page, 'Collapse sheet').tap()
      await expect(sheet).toHaveAttribute('data-size', 'peek')
      await button(page, 'Expand sheet').tap()
      await button(page, 'Expand sheet').tap()
      await expect(sheet).toHaveAttribute('data-size', 'full')
      await button(page, 'Collapse sheet').tap()
      await page.locator('.ap-clock').tap()
      await expect(page.getByRole('slider', { name: 'Simulation time ruler' })).toBeVisible()
      await button(page, 'Zoom out timeline').tap()
      await button(page, 'Close time controls').tap()
      await button(page, 'Close Selected object').tap()
      await button(page, 'Altitude').tap()
      await page.locator('.bars').tap({ position: { x: 110, y: 56 } })
      await expect(page.getByLabel('Minimum altitude in km')).not.toHaveValue('')
      await button(page, 'Cancel').tap()
      expect(await page.evaluate(() => window.__leoToGeo.atlas.s.preview)).toBeUndefined()
      await button(page, 'Altitude').tap()
      await button(page, '500–600 km').tap()
      await page.getByRole('button', { name: /Show .* objects/ }).tap()
      await expect(sheet).toHaveCount(0)
      expect(await page.evaluate(() => window.__leoToGeo.atlas.s.filters.altitude)).toEqual([500, 600])
      await button(page, 'Reset').tap()
      await page.setViewportSize({ width: height, height: width })
      if (height > 760) {
        const source = await page.locator('.source').boundingBox()
        const catalog = await button(page, 'Catalog').boundingBox()
        expect(source && catalog && source.y >= catalog.y + catalog.height).toBe(true)
      }
      await station(page)
      await button(page, 'Follow').click()
      await onScreen(page)
      await button(page, 'Ground view').click()
      await expect(page.getByLabel('Latitude (°)')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveAttribute('data-leo-to-geo-panel', 'inspect')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(height)
    })
  })
}

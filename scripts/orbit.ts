import './local'
import { server } from './local'
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const service = await server(4195, false, true)
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, timezoneId: 'UTC' })
await page.addInitScript({ content: 'window.__name = function(fn){ return fn }' })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
try {
  await page.goto(`${service.url}/?lab=1`)
  await page.waitForFunction(() => window.__leoToGeo?.atlas.pair)
  await page.locator('.source').click()
  await page.getByRole('button', { name: 'Historical ISS · 2014' }).click()
  await page.waitForFunction(
    () => window.__leoToGeo.atlas.s.manifest?.kind === 'historical' && !!window.__leoToGeo.atlas.pair,
  )
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.seek(a.anchor)
    a.follow()
    a.layer({ track: true })
  })
  await page.waitForFunction(
    () => !window.__leoToGeo.display.stats().moving && window.__leoToGeo.atlas.analysis.intervals.length > 0,
  )
  const key = page.getByRole('button', { name: 'Play one orbit' })
  await key.waitFor()
  const start = await page.evaluate(() => performance.now())
  await key.click()
  const data = await page.evaluate(async (start) => {
    const { atlas: a, display: d } = window.__leoToGeo
    let missing = 0,
      offscreen = 0,
      stale = 0,
      mismatch = 0,
      maxTimeErrorMs = 0,
      frames = 0,
      lit = 0,
      dark = 0,
      maxDepth = 0
    const timeline: unknown[] = []
    let last = -1000
    const period = (a.s.selected?.period ?? 0) * 60000
    const t0 = a.clock.orbit?.start ?? 0
    const rate = a.clock.rate
    const initial = d.stats()
    await new Promise<void>((resolve, reject) => {
      function frame(now: number) {
        const elapsed = now - start
        if (elapsed > 96000) {
          reject(Error('One orbit exceeded 96 s'))
          return
        }
        frames++
        maxDepth = Math.max(maxDepth, a.population?.depth ?? 0)
        if (!a.pair) missing++
        if (!d.stats().point) offscreen++
        if (!a.sample || a.sample.t !== a.t || a.s.selected?.id !== '25544') stale++
        if (a.sample && a.sample.shadow > 0.5) dark++
        else lit++
        if (elapsed - last >= 1000 || a.clock.orbit?.status === 'ended') {
          last = elapsed
          const ruler = Number(document.querySelector<HTMLInputElement>('.ap-ruler input')?.value)
          const chart = Number(document.querySelector<HTMLInputElement>('.ap-plot input')?.value)
          const clock = document.querySelector('.ap-clock span')?.textContent
          const stamp = new Date(a.t).toISOString()
          const delta = Math.abs(chart - a.t)
          maxTimeErrorMs = Math.max(maxTimeErrorMs, delta)
          if (ruler !== chart || !chart || delta > 0.5 || clock !== `${stamp.slice(11, 19)} UTC`)
            mismatch++
          timeline.push({
            elapsed,
            utc: stamp,
            clock,
            delta,
            chart,
            ruler,
            altitude: a.sample?.height,
            shadow: a.sample?.shadow,
            samples: a.analysis.samples.length,
            eclipseBands: a.analysis.intervals.length,
            draws: d.stats().draws,
          })
        }
        if (a.clock.orbit?.status === 'ended') resolve()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    return {
      wallMs: performance.now() - start,
      period,
      t0,
      rate,
      frames,
      initial,
      end: a.t,
      stopped: a.clock.rate === 0,
      matchedTo: a.s.members.instant,
      missing,
      offscreen,
      stale,
      mismatch,
      maxTimeErrorMs,
      lit,
      dark,
      maxDepth,
      timeline,
    }
  }, start)
  await page.getByRole('button', { name: 'Return to start' }).click()
  await page.waitForFunction(
    (t) => window.__leoToGeo.atlas.t === t && window.__leoToGeo.atlas.pair && !window.__leoToGeo.atlas.clock.orbit,
    data.t0,
  )
  const returned = await page.evaluate(() => window.__leoToGeo.atlas.t)
  await mkdir('docs/results', { recursive: true })
  const record = {
    fixture: 'Historical ISS · Jan 23, 2014 · 1280 × 720',
    browser: browser.version(),
    ...data,
    returned,
    errors,
  }
  await writeFile('docs/results/orbit.json', `${JSON.stringify(record, null, 2)}\n`)
  const { timeline, ...summary } = record
  console.log(summary)
  if (
    !data.lit ||
    !data.dark ||
    !data.stopped ||
    returned !== data.t0 ||
    Math.abs(data.end - data.t0 - data.period) > 0.001 ||
    Math.abs(data.wallMs - 90000) > 1000 ||
    data.end !== data.matchedTo ||
    data.offscreen ||
    data.stale ||
    data.missing ||
    data.mismatch ||
    errors.length
  )
    throw Error('Orbit replay did not satisfy all checks')
} finally {
  await browser.close()
  service.close()
}

// Configure the local Playwright cache before loading the browser.
import './local.ts'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { SPAN } from '../src/core/policy.ts'
import { server } from './local.ts'

// Short hardware characterization, independent of the 10-minute run.
// Stale selections, wrong time bounds or extrapolation are always errors.
// Report waits and any announced speed reductions even on slower devices.
const service = await server(4226, false, true)
let browser
try {
  browser = await chromium.launch({ channel: 'chromium' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${service.url}/?bench=100000`)
  await page.waitForFunction(
    () => {
      const a = window.__leoToGeo?.atlas
      return a?.s.entries.length === 100000 && a.pair && !a.s.computing
    },
    undefined,
    { timeout: 45000 },
  )
  const report = {
    time: new Date(),
    engine: browser.version(),
    method:
      'Offline production Chromium, 1440 × 900, DPR 1. The seeded 100,000-object catalog runs in both directions. Every trial seeks, then starts playback on the same turn. Durations use the animation callback clock in milliseconds. Initial wait ends when the first pair covers the clock. Later waits begin on callbacks without a valid pair. Each callback checks the displayed time against the clock, selection time, pair coverage and queued population work. For a constant rate the change in UTC must also match elapsed callback time times the requested rate. The boundary check pauses at exactly 14 days on each side of epoch and one millisecond outside.',
    errors,
    ...(await page.evaluate(async (span) => {
      const a = window.__leoToGeo.atlas
      const next = () => new Promise(requestAnimationFrame)
      const trials = []
      const edges = []
      const round = (x) => Math.round(x * 10) / 10
      const id = '25544'
      a.rate(0)
      a.select({ id })
      await next()
      if (a.s.selected?.id !== id) throw Error('Missing benchmark station')
      const epoch = a.s.selected.epoch
      const intervalMs = a.pair.end - a.pair.start
      const gl = document.querySelector('canvas').getContext('webgl2')
      const extension = gl?.getExtension('WEBGL_debug_renderer_info')
      const gpu = extension && gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)
      for (const rate of [60, -60, 120, -120, -60, 60, -120, 120, 60, -60, 120, -120]) {
        const t = epoch + (trials.length - 6) * 2400000
        const start = await next()
        a.seek(t)
        a.rate(rate)
        const running = performance.now()
        let reference
        let clockErrors = 0
        let now = start
        let first
        let wait
        let peak = 0
        let wrong = 0
        let frames = 0
        let stale = 0
        let invalid = 0
        const waits = []
        do {
          now = await next()
          frames++
          if (a.t !== a.clock.at(now)) clockErrors++
          if (now >= running) reference ??= { now, t: a.t }
          peak = Math.max(peak, a.population.depth)
          if (a.clock.rate !== rate) wrong++
          if (a.s.selected?.id !== id || a.sample?.t !== a.t) stale++
          if (a.pair) {
            if (a.t < a.pair.start || a.t > a.pair.end) invalid++
            first ??= now
            if (wait !== undefined) waits.push(round(now - wait))
            wait = undefined
          } else if (first !== undefined) wait ??= now
        } while (now - start < 2500)
        if (wait !== undefined) waits.push(round(now - wait))
        if (!reference) throw Error('Missing playback reference')
        trials.push({
          rate,
          elapsed: round(now - start),
          clockErrors,
          observedUTC: a.t - reference.t,
          expectedUTC: (now - reference.now) * rate,
          frames,
          initial: first === undefined ? null : round(first - start),
          waits,
          endedInWait: wait !== undefined,
          stale,
          invalid,
          peak,
          changedRateFrames: wrong,
          finalRate: a.clock.rate,
        })
      }
      for (const offset of [-span - 1, -span, span, span + 1]) {
        const t = epoch + offset
        a.seek(t)
        const start = performance.now()
        while (a.t !== t || a.s.members.instant !== t || !a.pair) {
          if (performance.now() - start > 15000) throw Error('No completed boundary seek')
          await next()
        }
        edges.push({
          offset,
          selected: a.s.selected?.id,
          sample: a.sample?.t === t,
          inCatalog: a.s.members.mask[a.selectedIndex] === 2,
          matched: a.s.members.matches.length,
        })
      }
      return { gpu, intervalMs, trials, edges }
    }, SPAN)),
  }
  await mkdir('.cache', { recursive: true })
  await writeFile('.cache/large-playback.json', `${JSON.stringify(report, null, 2)}\n`)
  assert.deepEqual(errors, [])
  for (const row of report.trials) {
    assert(row.frames > 0 && row.initial !== null && row.peak <= 1)
    assert.equal(row.stale + row.invalid + row.clockErrors, 0)
    assert.equal(Math.sign(row.finalRate), Math.sign(row.rate))
    if (!row.changedRateFrames) assert(Math.abs(row.observedUTC - row.expectedUTC) < 0.001)
  }
  for (const edge of report.edges) {
    assert.equal(edge.selected, '25544')
    assert.equal(edge.inCatalog, Math.abs(edge.offset) <= SPAN)
    assert.equal(edge.sample, edge.inCatalog)
  }
  for (const row of report.trials)
    console.log(row.rate, row.initial, row.frames, row.waits, row.finalRate)
  console.table(report.edges)
} finally {
  await browser?.close()
  service.close()
}

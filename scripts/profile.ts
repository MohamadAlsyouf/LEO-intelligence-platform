import type { Atlas } from '../src/core/atlas'
import type { Display } from '../src/scene/display'

declare global {
  interface Window {
    __leoToGeo: { atlas: Atlas; display: Display }
    __perf: { long: number[]; cls: number; lcp: number; input: number }
  }
}

export const pct = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil(v.length * p) - 1)] ?? null
export function distribution(v: number[]) {
  return { n: v.length, p50: pct(v, 0.5), p95: pct(v, 0.95), p99: pct(v, 0.99), max: pct(v, 1) }
}

// This exact camera sequence runs both in Playwright and on a local device.
export async function orbitFrames(seconds: number) {
  const { atlas: a, display: d } = window.__leoToGeo
  const start = a.rig.snapshot
  const intervals: number[] = [],
    samples: unknown[] = []
  const polls: number[] = []
  const delivery: number[] = []
  let received = a.population?.received
  const t0 = a.t
  window.__perf.long = []
  const before = d.stats(true)
  let first = 0,
    previous = 0,
    lastCheck = -1000,
    lastLatency = 0,
    missing = 0
  await new Promise<void>((resolve) => {
    function frame(now: number) {
      if (!first) first = now
      const dt = now - first,
        sec = dt * 0.001
      if (previous) intervals.push(now - previous)
      previous = now
      a.rig.state.lon = start.lon + Math.sin(sec * 0.57) * 1.13
      a.rig.state.lat = start.lat + 0.4 * Math.sin(0.89 * sec)
      a.rig.state.zoom = 1.15 + 0.32 * Math.sin(sec * 0.84)
      if (!a.pair) missing++
      const population = a.population
      if (population && population.received !== received) {
        received = population.received
        polls.push(population.lastCompute)
        delivery.push(population.lastLatency)
      } else if (population && received === undefined && population.lastLatency !== lastLatency) {
        // The archived first build only exposed worker-side elapsed time.
        lastLatency = population.lastLatency
        polls.push(population.lastLatency)
      }
      if (dt - lastCheck >= 1000) {
        lastCheck = dt
        samples.push({
          ms: dt,
          ...d.stats(true),
          depth: a.population?.depth,
          matched: a.s.members.matches.length,
        })
      }
      if (dt < seconds * 1000) requestAnimationFrame(frame)
      else resolve()
    }
    requestAnimationFrame(frame)
  })
  return {
    intervals,
    samples,
    polls,
    delivery,
    elapsed: previous - first,
    advanced: a.t - t0,
    rate: a.clock.rate,
    long: window.__perf.long,
    before,
    after: d.stats(true),
    missing,
  }
}
export function summarizeMotion(raw: Awaited<ReturnType<typeof orbitFrames>>) {
  const nominal = pct(raw.intervals, 0.5)
  const budget =
    1000 /
    [60, 75, 90, 100, 120, 144, 165, 180, 240].reduce((best, v) =>
      Math.abs(1000 / v - nominal) < Math.abs(1000 / best - nominal) ? v : best,
    )
  return {
    ...raw,
    frame: distribution(raw.intervals),
    buffer: distribution(raw.polls),
    requestToReceipt: distribution(raw.delivery),
    fps: (raw.intervals.length * 1000) / raw.elapsed,
    estimatedBudget: budget,
    missedRefreshes: raw.intervals.reduce((n, dt) => n + Math.max(0, Math.round(dt / budget) - 1), 0),
    gapsOver25: raw.intervals.filter((n) => n > 25).length,
    renderedFrames: raw.after.frames - raw.before.frames,
  }
}

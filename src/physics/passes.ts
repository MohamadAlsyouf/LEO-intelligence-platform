import { type SatRec, shadowFraction } from 'satellite.js'
import type { Observer, Pass } from '../shared'
import { lookAt, stateAt, sunAt } from './orbit'

type Point = { t: number; value: number }
type Evaluate = (t: number) => number | null

/** Use the highest or lowest point of a smooth bracket. Sampling crossings
 * alone can miss a short grazing pass (or gap) entirely between grid points.
 */
function extremum(f: Evaluate, first: Point, last: Point, sign: number): Point | null {
  let a = first.t
  let b = last.t
  const ratio = (Math.sqrt(5) - 1) / 2
  let x = b - ratio * (b - a)
  let y = a + ratio * (b - a)
  let left = f(x)
  let right = f(y)
  while (b - a > 5) {
    if (left === null || right === null) return null
    if (sign * left < sign * right) {
      a = x
      x = y
      left = right
      y = a + ratio * (b - a)
      right = f(y)
    } else {
      b = y
      y = x
      right = left
      x = b - ratio * (b - a)
      left = f(x)
    }
  }
  const t = (a + b) / 2
  const value = f(t)
  return value === null ? null : { t, value }
}

function crossing(f: Evaluate, first: Point, last: Point, threshold: number): number | null {
  if (first.value === threshold) return first.t
  if (last.value === threshold) return last.t
  let a = first.t
  let b = last.t
  const rising = first.value < threshold
  while (b - a > 1) {
    const t = (a + b) / 2
    const value = f(t)
    if (value === null) return null
    const above = value > threshold
    if (above === rising) b = t
    else a = t
  }
  return (a + b) / 2
}

/** Add local extrema to the time-ordered samples, including near the boundaries.
 * A long pass can contain several culminations. Its in-window peak is the highest.
 */
function refine(f: Evaluate, points: Point[]): Point[] {
  const result = points.slice()
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)]
    const b = points[i]
    const c = points[Math.min(points.length - 1, i + 1)]
    if (points.length > 2 && a.value === b.value && b.value === c.value) continue
    const max = b.value >= a.value && b.value >= c.value
    const min = b.value <= a.value && b.value <= c.value
    if (!max && !min) continue
    const maximize = max && (!min || i === 0)
    const p = extremum(f, a, c, maximize ? 1 : -1)
    if (p && (maximize ? p.value > b.value : p.value < b.value)) result.push(p)
  }
  return result.sort((a, b) => a.t - b.t)
}

/** A null sample invalidates its adjacent intervals. Never bridge a propagation
 * failure, or mistake a gap for visibility at a requested window boundary.
 */
export function windows(
  f: Evaluate,
  start: number,
  end: number,
  threshold: number,
  step: number,
): Pass[] {
  if (!Number.isFinite(start + end + threshold) || !(end > start)) return []
  const count = Math.ceil((end - start) / step)
  if (!(count > 0 && count <= 100_000)) throw new RangeError('Prediction window too large')
  const result: Pass[] = []
  let run: Point[] = []
  function finish() {
    if (run.length < 2) return
    const samples = refine(f, run)
    let active: Pass | null = null
    let previous: Point | undefined
    for (const p of samples) {
      if (p.value > threshold) {
        if (!active) {
          const rise =
            previous && previous.value <= threshold ? crossing(f, previous, p, threshold) : null
          if (rise !== null || p.t === start) {
            active = { rise, peak: p.t, set: null, elevation: p.value }
          }
        } else if (p.value > active.elevation) {
          active.peak = p.t
          active.elevation = p.value
        }
      } else if (active && previous) {
        active.set = crossing(f, previous, p, threshold)
        if (active.set !== null) result.push(active)
        active = null
      }
      previous = p
    }
    if (active && previous?.t === end) result.push(active)
  }
  for (let i = 0; i <= count; i++) {
    const t = i === count ? end : start + i * step
    const value = f(t)
    if (value !== null && Number.isFinite(value)) run.push({ t, value })
    else {
      finish()
      run = []
    }
  }
  finish()
  return result
}

export type PassCoverage = { passes: Pass[]; incomplete: boolean }

/** Geometric passes in a closed UTC window. A null boundary lies outside it.
 * A failed evaluation leaves part of the requested window unobserved, even
 * when valid states exist at both ends of the window.
 */
export function passCoverage(
  sat: SatRec,
  observer: Observer,
  start: number,
  end: number,
  threshold: number,
): PassCoverage {
  if (!(threshold >= 0 && threshold <= 90)) throw new RangeError('Elevation must be 0–90°')
  if (!Number.isFinite(start + end) || end <= start) return { passes: [], incomplete: true }
  const gaps: number[] = []
  const events = windows(
    (t) => {
      const state = stateAt(sat, t)
      if (state) {
        const elevation = lookAt(state, observer).elevation
        if (Number.isFinite(elevation)) return elevation
      }
      gaps.push(t)
      return null
    },
    start,
    end,
    threshold,
    20_000,
  )
  if (!gaps.length) return { passes: events, incomplete: false }
  // The grid already breaks at failed states. Also discard any interval
  // containing a failed probe found only while refining an extremum.
  return {
    passes: events.filter(
      (event) => !gaps.some((t) => t >= (event.rise ?? start) && t <= (event.set ?? end)),
    ),
    incomplete: true,
  }
}

export function passes(
  sat: SatRec,
  observer: Observer,
  start: number,
  end: number,
  threshold: number,
): Pass[] {
  return passCoverage(sat, observer, start, end, threshold).passes
}

/** Ruler intervals where the modeled Earth covers more than half of the Sun. */
export function eclipses(sat: SatRec, start: number, end: number): [number, number][] {
  return windows(
    (t) => {
      const state = stateAt(sat, t)
      return state && shadowFraction(sunAt(t), state.position)
    },
    start,
    end,
    0.5,
    20_000,
  ).map((p) => [p.rise ?? start, p.set ?? end])
}

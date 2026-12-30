import type { SatRec } from 'satellite.js'
import type { Sample, Vec } from '../shared'
import { sampleAt, surface } from './orbit'

interface Knot {
  point: Sample
  ground: Vec
}

interface Interval {
  a: Knot
  mid: Knot
  b: Knot
  error: number
}

interface WindowCache {
  start: number
  end: number
  probes: Map<number, Knot>
  limit: number
  result: Sample[]
}

const cache = new WeakMap<SatRec, WindowCache>()

function chordError2(a: Vec, mid: Vec, b: Vec): number {
  const x = mid.x - (a.x + b.x) / 2
  const y = mid.y - (a.y + b.y) / 2
  const z = mid.z - (a.z + b.z) / 2
  return x * x + y * y + z * z
}

/** Sample a contiguous interval using direct SGP4, refining the worst arc
 * first. A second call with a higher limit reuses the initial probes. Cache
 * only the last window per live orbit. Treat the returned samples as immutable.
 */
export function trajectory(sat: SatRec, start: number, end: number, maxSamples = 512): Sample[] {
  const limit = Math.min(2048, Math.floor(maxSamples))
  if (!(end > start && limit >= 2) || !Number.isFinite(start + end)) return []
  let window = cache.get(sat)
  if (!window || window.start !== start || window.end !== end) {
    window = { start, end, probes: new Map(), result: [], limit: 0 }
    cache.set(sat, window)
  } else if (window.limit === limit) return window.result
  const probes = window.probes
  const sample = (t: number): Knot | null => {
    const existing = probes.get(t)
    if (existing) return existing
    const point = sampleAt(sat, t)
    if (!point) return null
    const ground = surface({ latitude: point.latitude, longitude: point.longitude, height: 0 })
    const knot = { point, ground }
    probes.set(t, knot)
    return knot
  }
  const pending: Interval[] = []
  function inspect(a: Knot, b: Knot): boolean {
    const mid = sample((a.point.t + b.point.t) / 2)
    if (!mid) return false
    const p = mid.point.position
    // 1 km sagitta at LEO, relaxing with distance. The second bound separately
    // protects the surface projection, whose Earth rotation changes over time.
    const scale2 = Math.max(1, (p.x * p.x + p.y * p.y + p.z * p.z) * 1e-8)
    const eclipsed = a.point.shadow > 0.5
    const transition = b.point.shadow > 0.5 !== eclipsed || mid.point.shadow > 0.5 !== eclipsed
    const error = Math.max(
      chordError2(a.point.position, p, b.point.position) / scale2,
      chordError2(a.ground, mid.ground, b.ground),
      transition ? (b.point.t - a.point.t) / 1000 : 0,
    )
    if (error > 1) pending.push({ a, mid, b, error })
    return true
  }

  const revolutions = ((end - start) * sat.no) / (2 * Math.PI * 60_000)
  const segments = Math.min(limit - 1, 128, Math.max(4, 2 * Math.ceil(8 * revolutions)))
  const path: Sample[] = []
  let previous: Knot | undefined
  for (let i = 0; i <= segments; i++) {
    const knot = sample(i === segments ? end : start + (end - start) * (i / segments))
    if (!knot || (previous && !inspect(previous, knot))) return []
    path.push(knot.point)
    previous = knot
  }
  while (pending.length && path.length < limit) {
    let worst = 0
    for (let i = 1; i < pending.length; i++) {
      if (pending[i].error > pending[worst].error) worst = i
    }
    const { a, mid, b } = pending[worst]
    pending[worst] = pending[pending.length - 1]
    pending.pop()
    if (!inspect(a, mid) || !inspect(mid, b)) return []
    path.push(mid.point)
  }
  window.limit = limit
  window.result = path.sort((a, b) => a.t - b.t)
  return window.result
}

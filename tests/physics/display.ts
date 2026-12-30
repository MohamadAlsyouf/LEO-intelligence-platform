import { eciToEcf, eciToGeodetic, gstime, sgp4 } from 'satellite.js'
import { Vector3 } from 'three'
import { coefficients, component, pairInterval, type Pair } from '../../src/core/buffers'
import { clean, heightsAt, membership } from '../../src/core/filters'
import { BENCH_SEED, DEMO_UTC, generated, randomSource } from '../../src/core/generate'
import { inSpan } from '../../src/core/policy'
import { createOrbit, meanOrbit, sampleAt, stateInto } from '../../src/physics/index'
import { isLeo } from '../../src/physics/regimes'
import { Rig } from '../../src/scene/rig'
import { projected, R } from '../../src/scene/spatial'
import type { GPRecord, Snapshot } from '../../src/shared'

const f = Math.fround
const W = 1440
const H = 900

// Deliberately round every intermediate operation to Float32. Actual GPU
// fusion and precision can vary. This is a shader arithmetic model, not a
// measurement of pixels read back from a particular device.
function dot(row: number[], x: number, y: number, z: number, w: number, index: number) {
  const xy = f(f(row[index] * x) + f(row[index + 4] * y))
  return f(f(xy + f(row[index + 8] * z)) + f(row[index + 12] * w))
}
function shaderPosition(pair: Pair, offset: number, weights: number[], angle: number): Vector3 {
  const c = f(Math.cos(angle))
  const s = f(Math.sin(angle))
  const axis = (j: number) => {
    const from = f(f(weights[0] * pair.a[j]) + f(weights[1] * pair.a[j + 3]))
    return f(f(from + f(weights[2] * pair.b[j])) + f(weights[3] * pair.b[j + 3]))
  }
  const x = axis(offset)
  const y = axis(offset + 1)
  const z = axis(offset + 2)
  return new Vector3(f(f(f(c * x) + f(s * y)) / f(R)), f(z / f(R)), f(f(f(s * x) - f(c * y)) / f(R)))
}

function shaderPixel(p: Vector3, modelView: number[], projection: number[]) {
  const x = dot(modelView, p.x, p.y, p.z, 1, 0)
  const y = dot(modelView, p.x, p.y, p.z, 1, 1)
  const z = dot(modelView, p.x, p.y, p.z, 1, 2)
  const w = dot(modelView, p.x, p.y, p.z, 1, 3)
  const clipW = dot(projection, x, y, z, w, 3)
  return {
    x: f(((1 + f(dot(projection, x, y, z, w, 0) / clipW)) * W) / 2),
    y: f(((1 - f(dot(projection, x, y, z, w, 1) / clipW)) * H) / 2),
  }
}

function stats(values: number[]) {
  values.sort((a, b) => a - b)
  const percentile = (p: number) => values[Math.ceil(p * values.length) - 1]
  return {
    count: values.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: percentile(1),
  }
}

// An optional WebGL2 probe returns xyz in Earth radii followed by clip xyzw.
export type VertexProbe = (
  pair: Pair,
  weights: number[],
  angle: number,
  view: number[],
  projection: number[],
) => Float32Array

function compare(
  records: GPRecord[],
  scope: 'leo' | 'all',
  start: number,
  interval: number,
  probe?: VertexProbe,
) {
  const entries = records.map((record) => ({ ...record, ...meanOrbit(record) }))
  const sats = entries.map(createOrbit)
  const pair: Pair = {
    start,
    end: start + interval,
    type: 'pair',
    catalog: 1,
    seek: 1,
    ms: 0,
    a: new Float32Array(sats.length * 6),
    b: new Float32Array(sats.length * 6),
  }
  for (const [i, sat] of sats.entries()) {
    if (!stateInto(sat, pair.start, pair.a, i * 6) || !stateInto(sat, pair.end, pair.b, i * 6)) {
      throw new Error('Invalid endpoint in scale fixture')
    }
  }
  const rig = new Rig()
  rig.fit({ left: 0, top: 58, right: W, bottom: H - 72, width: W, height: H, mobile: false })
  rig.home(start, scope === 'leo' ? 1 : 0.16, true)
  rig.update(0, gstime(2440587.5 + start / 86_400_000), false, null, false)
  const modelView = rig.camera.matrixWorldInverse.elements.map(f)
  const projection = rig.camera.projectionMatrix.elements.map(f)
  const random = randomSource(BENCH_SEED + 73)
  const fractions = [0.25, 0.5, 0.75, ...Array.from({ length: 5 }, random)]
  const gpuMetres: number[] = []
  const cpuMetres: number[] = []
  const altitudeMetres: number[] = []
  const pixels: number[] = []
  let over100m = 0
  let visibilityMismatches = 0
  let filterMismatches = 0
  let worst = { id: '', fraction: 0, metres: -Infinity }
  for (const fraction of fractions) {
    const t = start + fraction * interval
    const k = coefficients(pair, t)
    const weights = k.map(f)
    const angle = gstime(2440587.5 + t / 86_400_000)
    const feedback = probe?.(pair, weights, angle, modelView, projection)
    const heights = heightsAt(pair, t)
    const members = membership(entries, heights, t, { ...clean(scope), altitude: [500, 600] })
    for (const [i, sat] of sats.entries()) {
      const direct = sgp4(sat, (t - records[i].epoch) / 60_000)
      if (!direct) throw new Error('Invalid reference state in scale fixture')
      const earth = eciToEcf(direct.position, angle)
      const height = eciToGeodetic(direct.position, angle).height
      const expected = new Vector3(earth.x / 6378.137, earth.z / 6378.137, -earth.y / 6378.137)
      const q = i * 6
      const raw = new Vector3(
        component(pair, k, q),
        component(pair, k, q + 1),
        component(pair, k, q + 2),
      )
      const at = i * 7
      const approx = feedback
        ? new Vector3().fromArray(feedback, at)
        : shaderPosition(pair, q, weights, angle)
      const metres = expected.distanceTo(approx) * 6_378_137
      gpuMetres.push(metres)
      cpuMetres.push(raw.distanceTo(direct.position) * 1000)
      altitudeMetres.push(Math.abs(height - heights[i]) * 1000)
      if (metres > 100) over100m++
      if (metres > worst.metres) worst = { id: records[i].id, fraction, metres }
      if ((height >= 500 && height <= 600) !== (members.mask[i] === 2)) filterMismatches++
      const pixel = new Vector3()
      const visible = projected(expected, rig.view, pixel)
      if (visible !== projected(approx, rig.view, new Vector3())) visibilityMismatches++
      if (visible) {
        const shader = feedback
          ? {
              x: ((1 + feedback[at + 3] / feedback[at + 6]) * W) / 2,
              y: ((1 - feedback[at + 4] / feedback[at + 6]) * H) / 2,
            }
          : shaderPixel(approx, modelView, projection)
        pixels.push(Math.hypot(pixel.x - shader.x, pixel.y - shader.y))
      }
    }
  }
  return {
    records: records.length,
    start,
    fractions,
    zoom: rig.state.zoom,
    worst,
    over100m,
    visibilityMismatches,
    filterMismatches,
    shaderMetres: stats(gpuMetres),
    cpuMetres: stats(cpuMetres),
    altitudeMetres: stats(altitudeMetres),
    visiblePixels: stats(pixels),
  }
}

// Replay one interval centered on publication. Count every element set,
// including IDs that can only be located at their own historical epochs.
export function publicDisplayReport({ manifest, records }: Snapshot, probe?: VertexProbe) {
  const intervalMs = pairInterval(records.length)
  const at = manifest.generated
  const start = at - intervalMs / 2
  const end = start + intervalMs
  const low: GPRecord[] = [],
    other: GPRecord[] = []
  let validAtEpoch = 0,
    outside = 0,
    boundary = 0,
    unavailable = 0
  for (const record of records) {
    const sat = createOrbit(record)
    const usable = (t: number) => (sampleAt(sat, t)?.height ?? 0) > 0
    if (usable(record.epoch)) validAtEpoch++
    if (!inSpan(record.epoch, at)) outside++
    else if (!inSpan(record.epoch, start) || !inSpan(record.epoch, end)) boundary++
    else if (!usable(at) || !usable(start) || !usable(end)) unavailable++
    else (isLeo(meanOrbit(record)) ? low : other).push(record)
  }
  if (!low.length || !other.length) throw Error('The public display check needs LEO and higher orbits')
  return {
    snapshot: manifest.id,
    publication: new Date(at).toISOString(),
    loaded: records.length,
    validAtEpoch,
    outside,
    boundary,
    unavailable,
    seed: BENCH_SEED,
    viewport: [W, H],
    intervalMs,
    leo: compare(low, 'leo', start, intervalMs, probe),
    deep: compare(other, 'all', start, intervalMs, probe),
  }
}

export function displayReport(probe?: VertexProbe) {
  const leo = generated(4096, true, false).records
  // Extend the ordinary LEO shells with high-eccentricity LEO fixtures, up
  // to 180° inclinations. All have mean perigee 280 km and apogee ≤1,900 km.
  for (let i = 0; i < 256; i++) {
    const base = leo[i]
    const id = String(880_000_000 + i)
    const low = 6378.135 + 280
    const high = 6378.135 + 1900 - (i % 16) * 90
    const a = (low + high) / 2
    leo.push({
      ...base,
      id,
      omm: {
        ...base.omm,
        NORAD_CAT_ID: id,
        INCLINATION: (i % 16) * 12,
        ECCENTRICITY: (high - low) / (high + low),
        MEAN_MOTION: (86400 / (2 * Math.PI)) * Math.sqrt(398600.8 / (a * a * a)),
      },
    })
  }
  const deep = generated(1281, true, true).records.filter((record) => meanOrbit(record).apogee > 2000)
  const measure = (intervalMs: number) => ({
    intervalMs,
    leo: compare(leo, 'leo', DEMO_UTC + 9 * 3600_000, intervalMs, probe),
    deep: compare(deep, 'all', DEMO_UTC - 11 * 3600_000, intervalMs, probe),
  })
  return {
    cpu: 'Float64 interpolation of transferred Float32 endpoints',
    shader: probe
      ? 'WebGL2 vertex transform feedback including display rotation and camera matrices'
      : 'Float32 arithmetic model including display rotation and camera matrices',
    seed: BENCH_SEED,
    viewport: [W, H],
    ...measure(pairInterval(30_000)),
    large: measure(pairInterval(100_000)),
  }
}

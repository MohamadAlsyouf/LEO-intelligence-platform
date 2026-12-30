import { readFileSync } from 'node:fs'
import { sgp4, twoline2satrec } from 'satellite.js'
import { archivalRecord } from '../../src/physics/historical'
import {
  createOrbit,
  epochMs,
  historicalISS,
  lookAt,
  passes,
  sampleAt,
  stateAt,
} from '../../src/physics/index'
import type { Vec } from '../../src/shared'

// Exact input and result files from the python-sgp4 mirror of the Vallado
// verification package. See docs/accuracy.md for provenance and conventions.
function file(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), 'utf8')
}

function norm(actual: Vec, x: number, y: number, z: number): number {
  return Math.hypot(actual.x - x, actual.y - y, actual.z - z)
}

const lines = file('./SGP4-VER.TLE')
  .split(/\r?\n/)
  .filter((line) => /^[12] /.test(line))
const blocks = file('./tcppver.out')
  .trim()
  .split(/(?=^\d+ xx)/m)
export const cases = blocks.map((block, i) => {
  const [header, ...rows] = block.trim().split(/\r?\n/)
  const line1 = lines[2 * i].slice(0, 69)
  const line2 = lines[2 * i + 1].slice(0, 69)
  const [start, end, step] = lines[2 * i + 1].slice(69).trim().split(/\s+/).map(Number)
  const id = Number.parseInt(header, 10)
  if (id !== Number(line1.slice(2, 7)) || id !== Number(line2.slice(2, 7))) {
    throw new Error('Vallado fixture headers do not align')
  }
  const vectors = rows.map((row) => row.trim().split(/\s+/, 7).map(Number))
  return { id, line1, line2, start, end, step, vectors }
})

export function vallado() {
  const groups = cases.map(({ id, line1, line2, start, end, step, vectors }) => {
    // 33333–5 are deliberate test records with stale checksum columns. Check
    // those with the library alone. LEO to GEO must reject them as catalog input.
    const special = id >= 33333 && id <= 33335
    const record = special ? null : archivalRecord(line1, line2, String(id))
    const sat = record ? createOrbit(record) : twoline2satrec(line1, line2)
    const epoch = record?.epoch ?? epochMs(sat)
    // 33334 failed at initialization. Its C++ output row repeats the previous
    // object's last coordinates and is not a valid reference state.
    const valid = id === 33334 ? [] : vectors
    const residuals = valid.map(([minutes, x, y, z, vx, vy, vz]) => {
      const raw = sgp4(sat, minutes)
      const utc = stateAt(sat, epoch + minutes * 60_000)
      if (!raw || !utc) throw new Error(`Unexpected SGP4 error for ${id} at ${minutes} min`)
      return [
        minutes,
        norm(raw.position, x, y, z),
        norm(raw.velocity, vx, vy, vz),
        norm(utc.position, x, y, z),
        norm(utc.velocity, vx, vy, vz),
      ]
    })
    const last = residuals.at(-1)?.[0]
    const next = last === undefined ? 0 : last + step
    let failure = null
    if (next <= end) {
      const result = stateAt(sat, epoch + next * 60_000)
      failure = { id, minutes: next, error: sat.error, suppressed: result === null }
    }
    return {
      id,
      start,
      end,
      step,
      branch: sat.method,
      input: special ? 'raw-test-only' : 'OMM',
      failure,
      residuals,
    }
  })
  const vectors = groups.flatMap((group) => group.residuals)
  const max = (column: number) => Math.max(...vectors.map((row) => row[column]))
  return {
    cases: groups.length,
    vectors: vectors.length,
    backward: vectors.filter((row) => row[0] < 0).length,
    throughOmm: groups
      .filter((group) => group.input === 'OMM')
      .reduce((n, group) => n + group.residuals.length, 0),
    maximum: {
      positionKm: max(1),
      velocityKmPerSec: max(2),
      utcPositionKm: max(3),
      utcVelocityKmPerSec: max(4),
    },
    failures: groups.flatMap((group) => (group.failure ? [group.failure] : [])),
    columns: [
      'minutesSinceEpoch',
      'positionKm',
      'velocityKmPerSec',
      'utcPositionKm',
      'utcVelocityKmPerSec',
    ],
    groups,
  }
}

export const fixture: {
  tle: [string, string]
  noradId: string
  observer: { latitudeDeg: number; longitudeDegEast: number; heightKm: number }
  look: { utc: string; azimuthDeg: number; elevationDeg: number; rangeKm: number }
  passThresholdDeg: number
  dayUtc: string
  passesUtc: Array<{ rise: string; peak: string; set: string }>
  tolerance: { angleDeg: number; rangeKm: number; eventSeconds: number }
} = JSON.parse(file('../../leo-to-geo-brief/iss-check.json'))

export const observer = {
  latitude: fixture.observer.latitudeDeg,
  longitude: fixture.observer.longitudeDegEast,
  height: fixture.observer.heightKm,
}
export const midnight = Date.parse(`${fixture.dayUtc}T00:00:00Z`)

export function skyfield() {
  const sat = createOrbit(historicalISS())
  const s = sampleAt(sat, Date.parse(fixture.look.utc))
  if (!s) throw new Error('No historical ISS state')
  const look = lookAt(s, observer)
  const events = passes(sat, observer, midnight, midnight + 86_400_000, fixture.passThresholdDeg)
  const errors = events.flatMap((event, i) =>
    (['rise', 'peak', 'set'] as const).map((key) => {
      const t = event[key]
      const expected = Date.parse(`${fixture.dayUtc}T${fixture.passesUtc[i]?.[key]}Z`)
      if (t === null || !Number.isFinite(expected)) throw new Error('Unmatched historical ISS event')
      return {
        key,
        actualUTC: new Date(t).toISOString(),
        expectedUTC: new Date(expected).toISOString(),
        errorSeconds: (t - expected) / 1000,
      }
    }),
  )
  return {
    look,
    residuals: {
      azimuthDeg: Math.abs(look.azimuth - fixture.look.azimuthDeg),
      elevationDeg: Math.abs(look.elevation - fixture.look.elevationDeg),
      rangeKm: Math.abs(look.range - fixture.look.rangeKm),
      maxEventSeconds: Math.max(...errors.map((e) => Math.abs(e.errorSeconds))),
    },
    events,
    errors,
  }
}

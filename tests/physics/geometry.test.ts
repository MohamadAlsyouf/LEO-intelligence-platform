import { ecfToEci, eciToGeodetic } from 'satellite.js'
import { describe, expect, it } from 'vitest'
import { archivalRecord } from '../../src/physics/historical'
import {
  altitude,
  createOrbit,
  epochMs,
  fixed,
  geodetic,
  gmst,
  historicalISS,
  lookAt,
  meanOrbit,
  sampleAt,
  stateAt,
  stateInto,
  sunAt,
  surface,
  trajectory,
} from '../../src/physics/index'
import type { GPRecord, Observer, Vec } from '../../src/shared'
import { cases, midnight } from './reference'

const record = historicalISS()
const sat = createOrbit(record)
const day = 86_400_000
const j2000 = Date.UTC(2000, 0, 1, 12)
const equator = { latitude: 0, longitude: 0, height: 0 }
const zero = { x: 0, y: 0, z: 0 }

function knownOrbit(id: number) {
  const test = cases.find((c) => c.id === id)
  if (!test) throw new Error('Unknown verification case')
  return createOrbit(archivalRecord(test.line1, test.line2, String(id)))
}

function toInertial(observer: Observer) {
  return { t: j2000, position: ecfToEci(surface(observer), gmst(j2000)), velocity: zero }
}

describe('WGS84 axes and time-dependent transforms', () => {
  it('agrees with USNO approximate J2000 sidereal time and rotates toward the west', () => {
    expect((gmst(j2000) * 12) / Math.PI).toBeCloseTo(18.697375, 4)
    expect(fixed({ x: 1, y: 0, z: 0 }, j2000).y).toBeGreaterThan(0.98)
    const inertial = toInertial(equator)
    expect(geodetic(inertial.position, j2000 + day / 4).longitude).toBeCloseTo(-90.2464, 3)
  })

  it('places Greenwich on +X, 90°E on +Y and poles at the ellipsoid minor radius', () => {
    expect(surface(equator)).toEqual({ x: 6378.137, y: 0, z: 0 })
    expect(surface({ ...equator, longitude: 90 }).y).toBeCloseTo(6378.137, 8)
    expect(surface({ ...equator, latitude: 90 }).z).toBeCloseTo(6356.7523142, 8)
    expect(surface({ ...equator, latitude: -90 }).z).toBeCloseTo(-6356.7523142, 8)
    expect(altitude(0, 0, 6356.7523142 + 400)).toBeCloseTo(400, 9)
    expect(altitude(0, 0, -6356.7523142 - 400)).toBeCloseTo(400, 9)
  })

  it('round-trips known east/west coastlines and the antimeridian', () => {
    const sites = [
      { latitude: 35.45, longitude: 139.65, height: 0 }, // Yokohama
      { latitude: 37.81, longitude: -122.48, height: 0.07 }, // Golden Gate
      { latitude: -33.86, longitude: 151.21, height: 0.01 }, // Sydney Harbour
      { latitude: 0, longitude: 179.99999, height: 400 },
      { latitude: -22, longitude: -179.99999, height: 400 },
    ]
    for (const site of sites) {
      const p = surface(site)
      expect(Math.sign(p.y)).toBe(Math.sign(site.longitude))
      const q = geodetic(toInertial(site).position, j2000)
      expect(q.latitude).toBeCloseTo(site.latitude, 9)
      expect(q.longitude).toBeCloseTo(site.longitude, 9)
      expect(q.height).toBeCloseTo(site.height, 9)
    }
  })

  it('matches inspector and population heights across inclinations and orbital regimes', () => {
    let maxError = 0
    for (let lat = -90; lat <= 90; lat += 0.125) {
      for (const height of [0, 160, 401, 2000, 20_000, 35_786, 150_000]) {
        const pos = surface({ latitude: lat, longitude: lat * 1.7, height })
        const h = altitude(pos.x, pos.y, pos.z)
        maxError = Math.max(maxError, Math.abs(height - h), Math.abs(eciToGeodetic(pos, 0).height - h))
      }
    }
    expect(maxError).toBeLessThan(1e-8)
  })

  it('separates geometric visibility from height, sunlight and camera direction', () => {
    const east = lookAt(toInertial({ ...equator, longitude: 10, height: 400 }), equator)
    const west = lookAt(toInertial({ ...equator, longitude: -10, height: 400 }), equator)
    const behind = lookAt(toInertial({ ...equator, longitude: 160, height: 400 }), equator)
    expect(east.azimuth).toBeCloseTo(90)
    expect(west.azimuth).toBeCloseTo(270)
    expect(east.elevation).toBeGreaterThan(0)
    expect(behind.elevation).toBeLessThan(0)
    const site = { latitude: 40.89, longitude: -83.89, height: 1.2 }
    const zenith = lookAt(toInertial({ ...site, height: 400 }), site)
    expect(zenith.range).toBeCloseTo(398.8, 6)
    expect(zenith.elevation).toBeCloseTo(90, 4)
    expect(() => surface({ ...site, latitude: 91 })).toThrow()
    expect(() => surface({ ...site, longitude: -181 })).toThrow()
    expect(() => surface({ ...site, height: Number.NaN })).toThrow()
  })

  it('puts the equinoctial Sun over Greenwich at noon and opposite at midnight', () => {
    const march = Date.UTC(2024, 2, 20)
    const noon = march + day / 2
    const sun = sunAt(noon)
    expect(Math.hypot(sun.x, sun.y, sun.z)).toBeCloseTo(1, 2)
    expect(fixed(sun, noon).x).toBeGreaterThan(0.99)
    expect(fixed(sunAt(march), march).x).toBeLessThan(-0.99)
    expect(sunAt(Date.UTC(2024, 5, 20)).z).toBeGreaterThan(0.39)
    expect(sunAt(Date.UTC(2024, 11, 20)).z).toBeLessThan(-0.39)
  })
})

describe('Propagation and selected trajectory', () => {
  it('preserves full epoch precision across explicit and suffixless UTC, and nine-digit IDs', () => {
    const current = { ...record, id: '999000444' }
    const omm = { ...record.omm, NORAD_CAT_ID: current.id, EPOCH: record.omm.EPOCH.slice(0, -1) }
    const duplicate = createOrbit({ ...current, omm })
    expect(duplicate.satnum).toBe(current.id)
    expect(epochMs(duplicate)).toBe(record.epoch)
    expect(stateAt(duplicate, midnight)).toEqual(stateAt(sat, midnight))
    const { period, perigee, apogee } = meanOrbit(record)
    expect(period * record.omm.MEAN_MOTION).toBeCloseTo(1440, 9)
    expect(perigee).toBeLessThan(apogee)
    const state = sampleAt(sat, record.epoch)
    if (!state) throw new Error('Expected an epoch sample')
    expect(state.height).toBeGreaterThan(apogee)
    expect(state.speed).toBeCloseTo(Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z), 12)
  })

  it('rejects unsupported frames, non-finite values and out-of-range elements', () => {
    for (const invalid of [
      { REF_FRAME: 'GCRF' },
      { TIME_SYSTEM: 'TAI' },
      { CENTER_NAME: 'MARS' },
      { MEAN_ELEMENT_THEORY: 'SGP' },
      { EPHEMERIS_TYPE: 4 },
      { ECCENTRICITY: 1 },
      { NORAD_CAT_ID: '199' },
      { MEAN_MOTION: 0 },
      { RA_OF_ASC_NODE: Number.NaN },
      { BSTAR: Infinity },
      { INCLINATION: -1 },
      { EPOCH: 'not a date' },
    ]) {
      expect(() => createOrbit({ ...record, omm: { ...record.omm, ...invalid } } as GPRecord)).toThrow()
    }
    expect(stateAt(sat, Infinity)).toBeNull()
    expect(stateAt(sat, Number.NaN)).toBeNull()
  })

  it('updates all six bulk floats and invalidates them together on decay', () => {
    const target = knownOrbit(28872)
    const epoch = epochMs(target)
    const state = stateAt(target, epoch)
    const out = new Float32Array(10).fill(99)
    if (!state) throw new Error('Expected a pre-decay state')
    expect(stateInto(target, epoch, out, 2)).toBe(true)
    expect(out.slice(2, 8)).toEqual(
      new Float32Array([...Object.values(state.position), ...Object.values(state.velocity)]),
    )
    expect(stateInto(target, epoch + 55 * 60_000, out, 2)).toBe(false)
    expect(out.slice(2, 8).every(Number.isNaN)).toBe(true)
    expect(out.filter((v) => v === 99)).toHaveLength(4)
    expect(sampleAt(target, epoch + 55 * 60_000)).toBeNull()
    expect(trajectory(target, epoch, epoch + 55 * 60_000)).toEqual([])
    expect(stateAt(target, epoch)).toEqual(state)
  })

  it('refines a bounded path through UTC midnight and reuses same-window probes', () => {
    const start = midnight - meanOrbit(record).period * 30_000
    const end = 2 * midnight - start
    const rough = trajectory(sat, start, end, 48)
    const path = trajectory(sat, start, end)
    expect(rough).toHaveLength(48)
    expect(path.length).toBeGreaterThan(rough.length)
    expect(path.length).toBeLessThanOrEqual(512)
    expect(path).toBe(trajectory(sat, start, end))
    expect(path[0]).toBe(rough[0])
    expect(path[0].t).toBe(start)
    expect(path.at(-1)?.t).toBe(end)
    expect(path.some((p) => p.t === midnight)).toBe(true)
    expect(path.every((p, i) => i === 0 || path[i - 1].t < p.t)).toBe(true)
    const d = (a: Vec, b: Vec, mid: Vec) =>
      Math.hypot(mid.x - (a.x + b.x) / 2, mid.y - (a.y + b.y) / 2, mid.z - (a.z + b.z) / 2)
    let maxError = 0
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]
      const b = path[i]
      const mid = sampleAt(sat, (a.t + b.t) / 2)
      if (!mid) throw new Error('Unexpected trajectory gap')
      const ground = (q: Observer) => surface({ ...q, height: 0 })
      maxError = Math.max(
        maxError,
        d(a.position, b.position, mid.position),
        d(ground(a), ground(b), ground(mid)),
      )
    }
    expect(maxError).toBeLessThanOrEqual(1)
  })

  it('adapts to eccentric motion and reproduces deep-space positions in reverse', () => {
    const molniya = knownOrbit(8195)
    const start = epochMs(molniya)
    const path = trajectory(molniya, start, start + 12 * 3600_000)
    const times = path.slice(1).map((p, i) => p.t - path[i].t)
    expect(Math.max(...times)).toBeGreaterThan(5 * Math.min(...times))
    for (const p of path
      .slice()
      .reverse()
      .filter((_, i) => i % 23 === 0)) {
      expect(sampleAt(molniya, p.t)).toEqual(p)
    }
  })
})

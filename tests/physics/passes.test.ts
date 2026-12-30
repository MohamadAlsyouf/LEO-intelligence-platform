import { describe, expect, it } from 'vitest'
import { archivalRecord } from '../../src/physics/historical'
import {
  createOrbit,
  eclipses,
  historicalISS,
  lookAt,
  passCoverage,
  passes,
  sampleAt,
  stateAt,
} from '../../src/physics/index'
import { windows } from '../../src/physics/passes'
import { cases, midnight, observer } from './reference'

const iss = createOrbit(historicalISS())
const day = 86_400_000
const first = passes(iss, observer, midnight, midnight + day, 30)[0]
function elevation(t: number | null) {
  const state = stateAt(iss, Number(t))
  if (!state) throw new Error('Expected valid event sample')
  return lookAt(state, observer).elevation
}

describe('Pass event search', () => {
  it('distinguishes a fully modeled ISS day with two passes from one with no passes', () => {
    const events = passCoverage(iss, observer, midnight, midnight + day, 30)
    expect(events.incomplete).toBe(false)
    expect(events.passes).toHaveLength(2)
    expect(events.passes[0]).toEqual(first)
    const pole = { latitude: 90, longitude: 0, height: 0 }
    expect(passCoverage(iss, pole, midnight, midnight + day, 0)).toEqual({
      passes: [],
      incomplete: false,
    })
  })

  it('retains verified passes but flags an interior gap and a wholly unavailable span', () => {
    const input = cases.find((c) => c.id === 28872)
    if (!input) throw new Error('Missing Vallado decay case')
    const record = archivalRecord(input.line1, input.line2, '28872')
    const sat = createOrbit(record)
    const site = { latitude: 37, longitude: 75, height: 0 }
    const at = (minutes: number) => record.epoch + minutes * 60_000
    const early = passCoverage(sat, site, at(0), at(50), 30)
    expect(early.incomplete).toBe(false)
    expect(early.passes).toHaveLength(1)
    expect(stateAt(sat, at(55))).toBeNull()
    expect(stateAt(sat, at(70))).not.toBeNull()
    expect(passCoverage(sat, site, at(0), at(70), 30)).toEqual({
      passes: early.passes,
      incomplete: true,
    })
    expect(passCoverage(sat, site, at(55), at(60), 30)).toEqual({
      passes: [],
      incomplete: true,
    })
  })

  it('places rise/set on the requested threshold and finds a local peak', () => {
    expect(elevation(first.rise)).toBeCloseTo(30, 3)
    expect(elevation(first.set)).toBeCloseTo(30, 3)
    expect(first.elevation).toBeCloseTo(elevation(first.peak), 9)
    expect(first.elevation).toBeGreaterThan(elevation(first.peak - 100))
    expect(first.elevation).toBeGreaterThan(elevation(first.peak + 100))
  })

  it('brackets a grazing pass missed by every 20 s sample', () => {
    const start = first.peak - 50_000
    const end = first.peak + 50_000
    const threshold = first.elevation - 0.001
    for (let t = start; t <= end; t += 20_000) expect(elevation(t)).toBeLessThan(threshold)
    const grazes = passes(iss, observer, start, end, threshold)
    expect(grazes).toHaveLength(1)
    const graze = grazes[0]
    expect(Math.abs(graze.peak - first.peak)).toBeLessThan(10)
    expect(elevation(graze.rise)).toBeCloseTo(threshold, 4)
    expect(elevation(graze.set)).toBeCloseTo(threshold, 4)
    expect(Number(graze.set) - Number(graze.rise)).toBeLessThan(2000)
  })

  it('keeps clipped boundaries absent and reports an in-window maximum', () => {
    const start = first.peak - 20_000
    const end = first.peak + 20_000
    const [during] = passes(iss, observer, start, end, 30)
    expect(during.rise).toBeNull()
    expect(during.set).toBeNull()
    expect(Math.abs(during.peak - first.peak)).toBeLessThan(10)
    const [ending] = passes(iss, observer, end, end + 100_000, 30)
    expect(ending.rise).toBeNull()
    expect(ending.set).not.toBeNull()
    expect(ending.peak).toBe(end)
    const [starting] = passes(iss, observer, start - 100_000, start, 30)
    expect(starting.rise).not.toBeNull()
    expect(starting.set).toBeNull()
    expect(starting.peak).toBe(start)
  })

  it('handles inverted windows and out-of-range elevation inputs', () => {
    expect(passCoverage(iss, observer, midnight + 1, midnight, 30).incomplete).toBe(true)
    expect(passes(iss, observer, midnight + 1, midnight, 30)).toEqual([])
    for (const threshold of [-1, 91, Number.NaN]) {
      expect(() => passes(iss, observer, midnight, midnight + day, threshold)).toThrow()
    }
  })

  it('chooses the highest culmination in a continuously visible window', () => {
    const multiple = (t: number) =>
      Math.max(10 - ((t - 30_000) / 5000) ** 2, 18 - ((t - 60_000) / 5000) ** 2)
    const r = windows(multiple, 0, 100_000, 1, 5000)
    expect(r).toHaveLength(1)
    expect(r[0].peak).toBe(60_000)
    expect(r[0].elevation).toBe(18)
    expect(Number(r[0].rise)).toBeLessThan(30_000)
    expect(Number(r[0].set)).toBeGreaterThan(60_000)
  })

  it('finds a short below-threshold gap and never bridges invalid propagation', () => {
    const dips = windows((t) => ((t - 30_000) / 1000) ** 2, 0, 80_000, 1, 20_000)
    expect(dips).toHaveLength(2)
    expect(Math.abs(Number(dips[0].set) - 29_000)).toBeLessThan(1)
    expect(Math.abs(Number(dips[1].rise) - 31_000)).toBeLessThan(1)
    const missing = windows((t) => (t === 40_000 ? null : 40), 0, 80_000, 20, 10_000)
    expect(missing).toEqual([])
  })

  it('reports endpoints exactly when crossings land on window boundaries', () => {
    const exact = windows((t) => 10_000 - Math.abs(t - 10_000), 0, 20_000, 0, 20_000)
    expect(exact).toHaveLength(1)
    expect(exact[0].rise).toBe(0)
    expect(exact[0].set).toBe(20_000)
    expect(Math.abs(exact[0].peak - 10_000)).toBeLessThan(5)
  })
})

describe('Eclipse ruler', () => {
  it('finds a short grazing eclipse entirely between regular samples', () => {
    const epoch = Date.UTC(2026, 6, 12, 14, 36)
    const base = historicalISS()
    const test = createOrbit({
      ...base,
      epoch,
      omm: {
        ...base.omm,
        EPOCH: new Date(epoch).toISOString(),
        INCLINATION: 97.5,
        RA_OF_ASC_NODE: 6.998534,
        ECCENTRICITY: 0.00039,
        ARG_OF_PERICENTER: 25,
        MEAN_ANOMALY: 29,
        MEAN_MOTION: 15.493,
        MEAN_MOTION_DOT: 0,
        BSTAR: 0,
      },
    })
    const a = epoch + 4000_000
    const b = a + 60_000
    for (let t = a; t <= b; t += 20_000) expect(sampleAt(test, t)?.shadow).toBeLessThan(0.5)
    const result = eclipses(test, a, b)
    expect(result).toHaveLength(1)
    const [start, end] = result[0]
    expect(end - start).toBeLessThan(5000)
    expect(sampleAt(test, (start + end) / 2)?.shadow).toBeGreaterThan(0.5)
    expect(sampleAt(test, start - 100)?.shadow).toBeLessThan(0.5)
    expect(sampleAt(test, end + 100)?.shadow).toBeLessThan(0.5)
  })

  it('brackets 50% modeled obscuration with direct SGP4 and clips at both ends', () => {
    const intervals = eclipses(iss, midnight, midnight + day)
    expect(intervals.length).toBeGreaterThanOrEqual(15)
    for (const [a, b] of intervals) {
      expect(a).toBeGreaterThanOrEqual(midnight)
      expect(b).toBeLessThanOrEqual(midnight + day)
      expect(sampleAt(iss, (a + b) / 2)?.shadow).toBe(1)
      if (a > midnight) expect(sampleAt(iss, a)?.shadow).toBeCloseTo(0.5, 3)
      if (b < midnight + day) expect(sampleAt(iss, b)?.shadow).toBeCloseTo(0.5, 3)
    }
    const [firstStart, firstEnd] = intervals[0]
    expect(eclipses(iss, firstStart + 5000, firstEnd - 5000)).toEqual([
      [firstStart + 5000, firstEnd - 5000],
    ])
    expect(eclipses(iss, firstEnd + 5000, intervals[1][0] - 5000)).toEqual([])
  })
})

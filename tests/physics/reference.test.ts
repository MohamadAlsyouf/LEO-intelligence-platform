import { describe, expect, it } from 'vitest'
import { archivalRecord } from '../../src/physics/historical'
import { createOrbit, historicalISS, sampleAt } from '../../src/physics/index'
import { cases, fixture, skyfield, vallado } from './reference'

describe('Vallado verification package, WGS72 improved mode', () => {
  const result = vallado()

  it('checks all published valid TEME rows, including backward propagation and resonance', () => {
    expect(result.cases).toBe(33)
    expect(result.vectors).toBe(666)
    expect(result.backward).toBe(29)
    expect(result.throughOmm).toBe(588)
    expect(result.groups.find((group) => group.id === 6251)?.branch).toBe('n')
    expect(result.groups.find((group) => group.id === 8195)?.branch).toBe('d')
    expect(result.maximum.positionKm).toBeLessThan(1e-6)
    expect(result.maximum.velocityKmPerSec).toBeLessThan(5e-9)
    // Repeat through the UTC application adapter, including fractional dates.
    expect(result.maximum.utcPositionKm).toBeLessThan(3e-6)
    expect(result.maximum.utcVelocityKmPerSec).toBeLessThan(5e-9)
  })

  it('rejects the three deliberately altered checksum pairs at the archival boundary', () => {
    const bad = cases.filter((c) => c.id >= 33333 && c.id <= 33335)
    expect(bad).toHaveLength(3)
    for (const { line1, line2 } of bad) {
      expect(() => archivalRecord(line1, line2, 'invalid')).toThrow(/checksum/)
    }
  })

  it('returns no geometry at each first failing minute and matches published error codes', () => {
    // python-sgp4 tests.py, test_satrec_against_tcppver_using_tsince().
    expect(result.failures.map((f) => [f.id, f.minutes, f.error])).toEqual([
      [22312, 494.2028672, 1],
      [28350, 1560, 1],
      [28872, 55, 6],
      [29141, 440, 6],
      [33333, 25, 4],
      [33334, 0, 3],
      [20413, 1844345, 6],
    ])
    expect(result.failures.every((f) => f.suppressed)).toBe(true)
  })
})

describe('Independent Skyfield January 2014 ISS example', () => {
  const result = skyfield()
  const record = historicalISS()

  it('uses exactly the supplied elements and preserves the fractional UTC epoch', () => {
    const independent = archivalRecord(...fixture.tle, 'fixture')
    expect(record.id).toBe(fixture.noradId)
    expect(record.omm).toEqual({ ...independent.omm, OBJECT_NAME: record.name })
    expect(record.omm.EPOCH).toBe('2014-01-20T22:23:04.000416Z')
    expect(record.omm.BSTAR).toBe(0.000182)
  })

  it('matches look angles, slant range and published subpoint', () => {
    expect(result.residuals.azimuthDeg).toBeLessThan(fixture.tolerance.angleDeg)
    expect(result.residuals.elevationDeg).toBeLessThan(fixture.tolerance.angleDeg)
    expect(result.residuals.rangeKm).toBeLessThan(fixture.tolerance.rangeKm)
    const sample = sampleAt(createOrbit(record), Date.parse(fixture.look.utc))
    expect(sample?.latitude).toBeCloseTo(50 + 14 / 60 + 37.4 / 3600, 2)
    expect(sample?.longitude).toBeCloseTo(-(86 + 23 / 60 + 23.3 / 3600), 2)
  })

  it('matches both passes, all six events, and the independent sunlight classifications', () => {
    expect(fixture.passThresholdDeg).toBe(30)
    expect(result.events).toHaveLength(2)
    expect(result.errors).toHaveLength(6)
    const sat = createOrbit(record)
    for (const [i, event] of result.errors.entries()) {
      expect(Math.abs(event.errorSeconds)).toBeLessThan(fixture.tolerance.eventSeconds)
      expect(sampleAt(sat, Date.parse(event.actualUTC))?.shadow).toBe(i < 3 ? 1 : 0)
    }
  })
})

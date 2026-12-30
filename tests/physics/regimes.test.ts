import { describe, expect, it } from 'vitest'
import { archivalRecord } from '../../src/physics/historical'
import { createOrbit, meanOrbit, stateAt } from '../../src/physics/orbit'
import {
  hasOrbitTag,
  isLeo,
  nodalRate,
  type OrbitCode,
  orbitCodes,
  orbitEvidence,
  orbitInfo,
  orbitRule,
  orbitTags,
} from '../../src/physics/regimes'
import type { Entry, GPRecord } from '../../src/shared'
import { cases, fixture } from './reference'

const entry = (record: GPRecord): Entry => ({ ...record, ...meanOrbit(record) })
const iss = entry(archivalRecord(...fixture.tle, 'Independent ISS example'))

function archived(id: number) {
  const pair = cases.find((c) => c.id === id)
  if (!pair) throw new Error(`Missing Vallado case ${id}`)
  return entry(archivalRecord(pair.line1, pair.line2, 'Unnamed object'))
}

// Kepler period and apsides for a controlled test ellipse, independent of meanOrbit().
function ellipse(a: number, inclination: number, e = 0, argument = 0): Entry {
  const period = (2 * Math.PI * Math.sqrt(a ** 3 / 398600.8)) / 60
  return {
    ...iss,
    perigee: a * (1 - e) - 6378.135,
    apogee: a * (1 + e) - 6378.135,
    inclination,
    period,
    omm: {
      ...iss.omm,
      INCLINATION: inclination,
      ECCENTRICITY: e,
      ARG_OF_PERICENTER: argument,
      MEAN_MOTION: 1440 / period,
    },
  }
}

describe('Mean orbit tags', () => {
  it('classifies the supplied ISS example and preserves the existing LEO ceiling', () => {
    expect(orbitTags(iss)).toEqual(['LEO'])
    expect(isLeo({ ...iss, apogee: 2000 })).toBe(true)
    expect(orbitTags({ ...iss, apogee: 2000 })).toEqual(['LEO'])
    expect(orbitTags({ ...iss, apogee: 2000.001 })).toEqual(['Crossing'])
    expect(isLeo({ ...iss, perigee: 0 })).toBe(false)
    expect(orbitTags({ ...iss, perigee: 0 })).toEqual(['Unknown'])
  })

  it('uses Vallado elements without looking at the name, category, group or mission', () => {
    expect(orbitTags(archived(28129))).toEqual(['MEO']) // GPS
    expect(orbitTags(archived(28626))).toEqual(['GEO', 'GSO']) // XM-3
    expect(orbitTags(archived(14128))).toEqual(['High'])
    expect(orbitTags(archived(23177))).toEqual(['GTO', 'HEO', 'Crossing']) // Ariane upper stage
    expect(orbitTags(archived(28872))).toEqual(['Unknown']) // Suborbital case
    const cbers = archived(28057)
    expect(orbitTags(cbers)).toEqual(['LEO', 'SSO', 'Polar', 'Retrograde'])
    expect(orbitTags({ ...cbers, name: 'GEO', category: 'Debris', groups: ['GSO'] })).toEqual(
      orbitTags(cbers),
    )
  })

  it('uses a sidereal day for GSO and reserves GEO for near-circular, near-equatorial fits', () => {
    const nominal = ellipse(42164.2, 0)
    expect(orbitTags(nominal)).toEqual(['GEO', 'GSO'])
    expect(orbitTags(ellipse(42164.2, 0.25, 0.001))).toEqual(['GEO', 'GSO'])
    expect(orbitTags(ellipse(42164.2, 0.251))).toEqual(['GSO'])
    expect(orbitTags(ellipse(42164.2, 0, 0.0011))).toEqual(['GSO'])
    expect(orbitTags(ellipse(42164.2, 63, 0.6))).toEqual(['GSO', 'HEO'])
    expect(orbitTags(ellipse(42164.2, 180))).toEqual(['GSO', 'Retrograde'])
    expect(orbitTags({ ...nominal, period: 1437 })).toEqual(['GSO'])
    expect(hasOrbitTag({ ...nominal, period: 1440 }, 'GSO')).toBe(false)
  })

  it('distinguishes high altitude from high eccentricity and keeps crossing paths visible', () => {
    expect(orbitTags(ellipse(50000, 10))).toEqual(['High'])
    expect(orbitTags(ellipse(50000, 10, 0.2))).toEqual(['Crossing'])
    expect(orbitTags(ellipse(26000, 10, 0.4999))).toEqual(['MEO'])
    expect(orbitTags(ellipse(26000, 10, 0.5))).toEqual(['MEO', 'HEO'])
    expect(orbitTags(ellipse(90000, 10, 0.5))).toEqual(['HEO', 'High'])
  })

  it('recognizes a northern Molniya shape even where broad transfer bounds overlap', () => {
    for (const id of [8195, 9880, 21897]) {
      expect(orbitTags(archived(id))).toEqual(['Molniya', 'HEO', 'Crossing'])
    }
    for (const angle of [270, -90, 630]) {
      const target = ellipse(26560, 63.435, 0.72, angle)
      expect(hasOrbitTag(target, 'Molniya')).toBe(true)
      expect(orbitEvidence(target, 'Molniya')).toContain('270.0°')
    }
    expect(hasOrbitTag(ellipse(26560, 63.435, 0.72, 90), 'Molniya')).toBe(false)
    expect(hasOrbitTag(ellipse(26560, 63.435, 0.4, 270), 'Molniya')).toBe(false)
    expect(hasOrbitTag(ellipse(26560, 10, 0.72, 270), 'Molniya')).toBe(false)
    expect(hasOrbitTag(ellipse(24600, 63.435, 0.72, 270), 'Molniya')).toBe(false)
  })

  it('requires a low perigee, near-GEO apogee and prograde motion for a GTO-like shape', () => {
    const example = archived(23177)
    expect(hasOrbitTag(example, 'GTO')).toBe(true)
    for (const change of [
      { inclination: 90 },
      { perigee: 2000 },
      { apogee: 31570 },
      { apogee: 40002 },
    ]) {
      expect(hasOrbitTag({ ...example, ...change }, 'GTO')).toBe(false)
    }
  })

  it('rejects impossible elements without promoting a suborbital or incomplete record', () => {
    const invalid = [
      { apogee: 0 },
      { apogee: Infinity },
      { inclination: 181 },
      { perigee: -1 },
      { period: Number.NaN },
      { period: 0 },
      { omm: { ...iss.omm, ECCENTRICITY: 1 } },
    ]
    for (const change of invalid) expect(orbitTags({ ...iss, ...change })).toEqual(['Unknown'])
  })
})

describe('J₂ and the Sun-synchronous estimate', () => {
  it('recovers the published FreeFlyer 7,000 km circular example and detects a height mismatch', () => {
    const target = ellipse(7000, 97.87377)
    expect(nodalRate(target)).toBeCloseTo(0.98562625, 4)
    expect(hasOrbitTag(target, 'SSO')).toBe(true)
    expect(hasOrbitTag(ellipse(7500, 97.87377), 'SSO')).toBe(false)
    expect(hasOrbitTag(ellipse(7000, 82.12623), 'SSO')).toBe(false)
    expect(hasOrbitTag(ellipse(7000, 98.02), 'SSO')).toBe(true)
    expect(hasOrbitTag(ellipse(7000, 98.05), 'SSO')).toBe(false)
  })

  it('accounts for eccentricity when the average of the two apsides stays fixed', () => {
    const round = ellipse(7500, 100)
    const elongated = ellipse(7500, 100, 0.1)
    expect(nodalRate(elongated) / nodalRate(round)).toBeCloseTo(1.02030405, 7)
  })

  it('handles exact polar and equatorial planes and respects the retrograde boundary', () => {
    expect(orbitTags(ellipse(7000, 79.99))).toEqual(['LEO'])
    expect(orbitTags(ellipse(7000, 80))).toEqual(['LEO', 'Polar'])
    expect(orbitTags(ellipse(7000, 90))).toEqual(['LEO', 'Polar'])
    expect(orbitTags(ellipse(7000, 100))).toEqual(['LEO', 'Polar', 'Retrograde'])
    expect(orbitTags(ellipse(7000, 100.01))).toEqual(['LEO', 'Retrograde'])
    expect(nodalRate(ellipse(7000, 90))).toBeCloseTo(0, 12)
    for (const i of [0, 180]) expect(nodalRate(ellipse(7000, i))).toBeNaN()
  })

  it('agrees in sign and within 1% with week-long nodal drift from SGP4 state vectors', () => {
    for (const e of [iss, archived(28057)]) {
      const sat = createOrbit(e)
      function node(day: number) {
        const state = stateAt(sat, e.epoch + day * 86400000)
        if (!state) throw new Error('Missing state')
        const { position: r, velocity: v } = state
        // The ascending node points along ẑ × (r × v). Neither test crosses the atan2 branch cut.
        return (Math.atan2(r.y * v.z - r.z * v.y, r.x * v.z - r.z * v.x) * 180) / Math.PI
      }
      const observed = (node(7) - node(0)) / 7
      expect(Math.abs(nodalRate(e) / observed - 1)).toBeLessThan(0.01)
    }
  })
})

describe('Study guide and filters', () => {
  it('keeps selection, evidence and filtering consistent for every code', () => {
    const covered = new Set<OrbitCode>()
    for (const pair of cases) {
      if (pair.id >= 33333 && pair.id <= 33335) continue // Deliberately malformed checksums.
      const e = archived(pair.id)
      const tags = orbitTags(e)
      expect(tags.length).toBeGreaterThan(0)
      expect(tags).toEqual(orbitCodes.filter((code) => hasOrbitTag(e, code)))
      for (const code of tags) {
        covered.add(code)
        expect(orbitInfo[code].code).toBe(code)
        expect(orbitInfo[code].summary.length).toBeGreaterThan(20)
        for (const units of ['metric', 'imperial'] as const) {
          expect(orbitRule(code, units)).toBeTruthy()
          expect(orbitEvidence(e, code, units)).not.toMatch(/NaN|undefined|Infinity/)
        }
      }
    }
    expect(covered).toEqual(new Set(orbitCodes))
  })

  it('converts both measured distances and screening limits to the selected units', () => {
    expect(orbitEvidence(iss, 'LEO')).toContain('2,000 km')
    expect(orbitEvidence(iss, 'LEO', 'imperial')).toContain('1,243 mi')
    expect(orbitRule('LEO', 'imperial')).toContain('1,243 mi')
    expect(orbitRule('GTO', 'imperial')).not.toContain('km')
    expect(orbitEvidence(archived(28057), 'SSO')).toContain('+0.978°/day')
  })
})

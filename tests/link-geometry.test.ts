import { describe, expect, it } from 'vitest'
import { linkGeometry } from '../src/study/link-math'

describe('One-way spherical Earth link', () => {
  it('recovers a vertical path and a single GEO leg', () => {
    const vertical = linkGeometry(35786, 90)
    expect(vertical.slantKm).toBeCloseTo(35786, 9)
    expect(vertical.groundKm).toBe(0)
    expect(vertical.delayMs).toBeCloseTo(119.369, 2)
  })

  it('matches a right triangle with hypotenuse twice Earth’s radius', () => {
    const edge = linkGeometry(6371, 0)
    expect(edge.slantKm).toBeCloseTo(6371 * Math.sqrt(3), 9)
    expect(edge.horizonRangeKm).toBeCloseTo(edge.slantKm, 9)
    expect(edge.groundKm).toBeCloseTo((6371 * Math.PI) / 3, 9)
    expect(edge.horizonArcKm).toBeCloseTo(edge.groundKm, 9)
    expect(edge.visibleFraction).toBe(0.25)
  })

  it('recovers the isosceles 30°–120°–30° triangle at a 30° elevation', () => {
    const middle = linkGeometry(6371 * (Math.sqrt(3) - 1), 30)
    expect(middle.slantKm).toBeCloseTo(6371, 9)
    expect(middle.groundKm).toBeCloseTo((6371 * Math.PI) / 6, 9)
    expect(middle.delayMs).toBeCloseTo((6371000 / 299792458) * 1000, 10)
  })

  it('agrees with the independent NASA coverage angle and cosine law at each slider step', () => {
    for (const h of [705, 20200, 35786]) {
      const radius = 6371 + h
      let last = Infinity
      for (let degrees = 0; degrees <= 90; degrees++) {
        const e = (degrees * Math.PI) / 180
        const central = Math.acos((6371 / radius) * Math.cos(e)) - e
        const chord = Math.sqrt(6371 ** 2 + radius ** 2 - 2 * 6371 * radius * Math.cos(central))
        const actual = linkGeometry(h, degrees)
        expect(actual.groundKm).toBeCloseTo(6371 * central, 8)
        expect(actual.slantKm).toBeCloseTo(chord, 8)
        expect(actual.slantKm).toBeLessThan(last)
        expect(actual.horizonArcKm).toBeCloseTo(6371 * Math.acos(6371 / radius), 8)
        last = actual.slantKm
      }
    }
  })

  it('rejects invalid heights and angles below the horizon or beyond the zenith', () => {
    for (const h of [-1, 0, Infinity, Number.NaN]) expect(() => linkGeometry(h, 30)).toThrow(RangeError)
    for (const angle of [-1, 91, Infinity, Number.NaN])
      expect(() => linkGeometry(705, angle)).toThrow(RangeError)
  })
})

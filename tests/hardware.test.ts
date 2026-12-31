import { describe, expect, it } from 'vitest'
import { categoryKind, hardwareImage, hardwareKind, hardwareLabel } from '../src/scene/hardware'
import { categories } from '../src/shared'

describe('object artwork', () => {
  it('uses the same four silhouettes in the legend and on ordinary catalog entries', () => {
    const expected = ['satellite', 'rocket', 'debris', 'unknown']
    expect(categories.map(categoryKind)).toEqual(expected)
    expect(categories.map((category) => hardwareKind({ id: '100001', name: 'TEST', category }))).toEqual(
      expected,
    )
  })

  it('recognizes payload types from stable IDs and specific constellation names', () => {
    const payload = (id: string, name: string) => hardwareKind({ id, name, category: 'Payload' })
    expect(payload('25544', 'ISS (demo)')).toBe('station')
    expect(payload('48274', 'CSS (TIANHE)')).toBe('station')
    expect(payload('53239', 'CSS (WENTIAN)')).toBe('satellite')
    expect(payload('20580', 'NORAD 20580')).toBe('telescope')
    expect(payload('100001', 'STARLINK-1234')).toBe('constellation')
    expect(payload('100002', 'TEST STARLINK-1234')).toBe('satellite')
  })

  it('keeps non-payload classifications even with a familiar name or ID', () => {
    for (const category of ['Rocket body', 'Debris', 'Unknown'] as const) {
      const kind = categoryKind(category)
      expect(hardwareKind({ id: '100003', name: 'STARLINK-1234', category })).toBe(kind)
      expect(hardwareKind({ id: '25544', name: 'ISS (ZARYA)', category })).toBe(kind)
      expect(hardwareKind({ id: '48274', name: 'CSS (TIANHE)', category })).toBe(kind)
    }
  })

  it('supplies distinct artwork and readable labels for every supported type', () => {
    const kinds = [...categories.map(categoryKind), 'constellation', 'station', 'telescope'] as const
    const urls = kinds.map(hardwareImage)
    expect(new Set(urls).size).toBe(kinds.length)
    for (const kind of kinds) {
      expect(hardwareImage(kind)).toMatch(/\S/)
      expect(hardwareLabel(kind)).toMatch(/\S/)
    }
  })
})

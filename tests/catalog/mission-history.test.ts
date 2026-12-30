import { describe, expect, it } from 'vitest'
import { generated } from '../../src/core/generate'
import { missionHistory } from '../../src/catalog/missionHistory'
import { operationOf } from '../../src/catalog/operations'
import { provisional } from '../../src/catalog/origins'
import type { Manifest, GPRecord } from '../../src/shared'
import reference from '../../src/catalog/mission-ends.json'

const example = generated(1)
const manifest: Manifest = {
  ...example.manifest,
  kind: 'public',
  catalog: { satcatRows: 1, unplaced: 0, decayed: 0, other: 0, merged: 0, retired: 0 },
}
const row: GPRecord = {
  ...example.records[0],
  category: 'Payload',
  name: 'ORIZURU (DEBUT)',
  id: '20479',
  designator: '1990-013B',
  groups: ['Space-Track'],
}
describe('historical mission evidence', () => {
  it('has unique catalog numbers, designators and ordered day-resolution dates', () => {
    const ids = new Set<string>(),
      pieces = new Set<string>()
    for (const [id, piece, regular, end] of reference.rows) {
      ids.add(id)
      pieces.add(piece)
      expect(id).toMatch(/^[1-9]\d{0,8}$/)
      expect(piece).toMatch(/^\d{4}-\d{3}[A-Z]{1,3}$/)
      expect(new Date(regular).toISOString().slice(0, 10)).toBe(regular)
      expect(new Date(end).toISOString().slice(0, 10)).toBe(end)
      expect(regular <= end && end < reference.edition).toBe(true)
    }
    expect(ids.size).toBe(reference.rows.length)
    expect(pieces.size).toBe(reference.rows.length)
  })
  it('keeps a historical last-contact date separate from activity reporting', () => {
    expect(missionHistory(row, manifest)?.end).toBe('1990-02-17')
    expect(operationOf(row)).toBe('unknown')
    expect(missionHistory({ ...row, ops: '-' }, manifest)?.end).toBe('1990-02-17')
    expect(missionHistory({ ...row, id: '20478' }, manifest)).toBeUndefined()
    expect(missionHistory({ ...row, designator: '1990-013A' }, manifest)).toBeUndefined()
    expect(missionHistory({ ...row, category: 'Debris' }, manifest)).toBeUndefined()
  })
  it('withholds dates on conflict, provisional tracks, private and synthetic data', () => {
    for (const ops of ['+', 'P', 'B', 'S', 'X', 'D', '?'] as const)
      expect(missionHistory({ ...row, ops }, manifest)).toBeUndefined()
    for (const group of ['analyst', 'active'])
      expect(missionHistory({ ...row, groups: [group] }, manifest)).toBeUndefined()
    for (const kind of ['demo', 'benchmark', 'historical', 'import'] as const)
      expect(missionHistory(row, { ...manifest, kind })).toBeUndefined()
    expect(missionHistory(row, { ...manifest, generated: Date.UTC(1987, 0, 1) })).toBeUndefined()
    expect(missionHistory(row, { ...manifest, catalog: undefined })).toBeUndefined()
    expect(provisional({ ...row, groups: ['analyst'] })).toBe(true)
    expect(provisional({ ...row, name: 'TBA - TO BE ASSIGNED', designator: null })).toBe(true)
    expect(provisional(row)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import {
  type Operation,
  type OperationCode,
  operationCode,
  operationInfo,
  operationOf,
} from '../../src/catalog/operations'

describe('SATCAT payload operations', () => {
  const statusCases = [
    ['+', 'active', 'Operational'],
    ['P', 'active', 'Partially operational'],
    ['B', 'active', 'Backup or standby'],
    ['S', 'active', 'Spare'],
    ['X', 'active', 'Extended mission'],
    ['-', 'inactive', 'Nonoperational'],
    ['D', 'inactive', 'Decayed or deorbited'],
    ['?', 'unknown', 'Unknown'],
  ] as const satisfies readonly (readonly [OperationCode, Operation, string])[]

  it.each(statusCases)('interprets %s as %s with the label %s', (code, expected, label) => {
    const supplied = ` \t${code.toLowerCase()} \r\n`
    expect(operationCode(code)).toBe(code)
    expect(operationCode(supplied)).toBe(code)
    expect(operationOf({ category: 'Payload', ops: supplied })).toBe(expected)
    expect(operationInfo(supplied)).toMatchObject({ label, operation: expected })
    expect(operationInfo(code).description.trim().length).toBeGreaterThan(0)
  })

  it('keeps absent or unsupported codes distinct from an explicit unknown', () => {
    expect(operationCode('?')).toBe('?')
    expect(operationInfo('?').label).toBe('Unknown')
    for (const raw of [undefined, null, '', ' ', 'NA', 'ACTIVE', 'A', 'U', '++', '0', 'D?', 'P B']) {
      expect(operationCode(raw)).toBeNull()
      expect(operationInfo(raw).label).toBe('Status unavailable')
      expect(operationOf({ category: 'Payload', ops: raw })).toBe('unknown')
    }
  })

  it('rejects coercion, Unicode lookalikes and inherited property names', () => {
    for (const raw of [
      1,
      true,
      ['S'],
      { toString: () => '+' },
      'ſ',
      '＋',
      '−',
      'constructor',
      '__proto__',
    ]) {
      expect(operationCode(raw)).toBeNull()
      expect(operationInfo(raw).operation).toBe('unknown')
    }
  })

  it('keeps a nonoperational payload separate from one that has left orbit', () => {
    expect(operationInfo('-').description).toContain('still be in orbit')
    expect(operationInfo('D').description).toContain('left orbit')
  })

  it('leaves older snapshots unclassified, including payloads supplied by the Active group', () => {
    const oldRecord = {
      category: 'Payload' as const,
      name: 'ACTIVE MISSION',
      groups: ['active'],
      valid: true,
    }
    expect(operationOf(oldRecord)).toBe('unknown')
    expect(operationOf({ ...oldRecord, ops: '-' })).toBe('inactive')
    const stale = { ...oldRecord, name: 'INACTIVE', groups: [], valid: false, ops: '+' }
    expect(operationOf(stale)).toBe('active')
  })

  it.each(['Rocket body', 'Debris', 'Unknown'] as const)(
    'returns no payload status for %s even if a code is present',
    (category) => {
      expect(operationOf({ category })).toBeNull()
      for (const [ops] of statusCases) expect(operationOf({ category, ops })).toBeNull()
    },
  )
})

import { describe, expect, it } from 'vitest'
import {
  type Change,
  type ChangeSet,
  decodeHistory,
  type EditionComparison,
  type EditionHistory,
  type RecordIdentity,
  samePiece,
} from '../../src/editions'

const now = Date.UTC(2026, 11, 30)
const latest = `ct-${'a'.repeat(32)}`
const prior = `ct-${'b'.repeat(32)}`
const oldest = `ct-${'c'.repeat(32)}`

function track(id: string): RecordIdentity {
  return {
    id,
    name: `TEST ${id}`,
    designator: '2026-001A',
    category: 'Rocket body',
    epoch: now - 4500.125,
    provisional: false,
  }
}

function history() {
  const comparison: EditionComparison = {
    from: prior,
    to: latest,
    epochs: { newer: 1, older: 1, same: 1, excluded: 0 },
    added: {
      total: 2,
      rows: [
        { ...track('1'), category: 'Payload', state: 'unplaced' },
        {
          ...track('999999999'),
          category: 'Unknown',
          designator: null,
          provisional: true,
          state: 'absent',
        },
      ],
    },
    removed: {
      total: 3,
      rows: [
        { ...track('4'), state: 'unplaced' },
        { ...track('5'), category: 'Debris', state: 'decayed' },
        { ...track('6'), category: 'Payload', state: 'other' },
      ],
    },
  }
  return {
    editions: [
      { id: latest, generated: now, valid: 5 },
      { id: prior, generated: now - 3600_000, valid: 6 },
      { id: oldest, generated: now - 7200_000, valid: 4 },
    ],
    comparison,
  } satisfies EditionHistory
}

function lookup() {
  return {
    ...history(),
    matches: [
      { ...track('4'), snapshot: prior },
      { ...track('4'), snapshot: oldest, epoch: now - 7200_000, name: 'EARLIER NAME' },
    ],
  }
}

function sample(start: number, total: number): ChangeSet {
  const rows: Change[] = Array.from({ length: 12 }, (_, i) => ({
    ...track(String(start + i)),
    state: 'absent',
  }))
  return { total, rows }
}

describe('saved public edition responses', () => {
  it('only compares complete permanent matches and accounts for every shared number', () => {
    const a = track('4')
    expect(samePiece(a, { ...a })).toBe(true)
    expect(samePiece(a, { ...a, category: 'Debris' })).toBe(false)
    expect(samePiece(a, { ...a, provisional: true })).toBe(false)
    expect(samePiece(a, { ...a, designator: '2026-001B' })).toBe(false)
    for (const designator of [null, '', 'UNKNOWN', '2026-001']) {
      const row = { ...a, designator }
      expect(samePiece(row, row)).toBe(false)
    }
    for (const epochs of [
      null,
      {},
      { newer: 1, older: -1, same: 3, excluded: 0 },
      { newer: 1, older: 1, same: 1, excluded: 1 },
    ]) {
      const fixture = history()
      Object.assign(fixture.comparison, { epochs })
      expect(() => decodeHistory(fixture)).toThrow()
    }
  })
  it('requires subsecond counts to fit within their respective exact totals', () => {
    const data = history()
    data.comparison.subsecond = { newer: 1, older: 0 }
    expect(decodeHistory(data)).toEqual(data)
    for (const subsecond of [
      null,
      {},
      { newer: -1, older: 0 },
      { newer: 1.1, older: 0 },
      { newer: 2, older: 0 },
      { newer: 0, older: 2 },
    ]) {
      expect(() => decodeHistory({ ...data, comparison: { ...data.comparison, subsecond } })).toThrow()
    }
  })

  it('accepts zero, one, two or three editions and preserves all four directory states', () => {
    for (const length of [0, 1, 2, 3]) {
      const { editions, comparison } = history()
      const data = { editions: editions.slice(0, length), comparison: length < 2 ? null : comparison }
      expect(decodeHistory(data)).toEqual(data)
    }
    expect(decodeHistory(lookup(), '4')).toEqual(lookup())
    const missing = { ...history(), matches: [] }
    expect(decodeHistory(missing, '42')).toEqual(missing)
    const tied = history()
    tied.editions[1].generated = now
    expect(decodeHistory(tied)).toEqual(tied)
  })

  it('requires a comparison only for the two newest editions in chronological direction', () => {
    const { editions, comparison } = history()
    for (const value of [
      null,
      {},
      { editions: [] },
      { editions: editions.slice(0, 1), comparison },
      { editions, comparison: null },
      { editions, comparison: { ...comparison, from: oldest } },
      { editions, comparison: { ...comparison, from: latest, to: prior } },
      { editions: [...editions, { ...editions[2], id: `ct-${'d'.repeat(32)}` }], comparison },
    ])
      expect(() => decodeHistory(value)).toThrow()
  })

  it('rejects duplicate or malformed public IDs, reversed dates and invalid population counts', () => {
    for (const patch of [
      { id: latest },
      { id: 'local-private' },
      { id: `ct-${'z'.repeat(32)}` },
      { id: oldest.slice(0, -1) },
      { generated: now + 1 },
      { generated: Number.NaN },
      { generated: Date.UTC(1956, 11, 31) },
      { generated: Date.UTC(2200, 0) },
      { valid: 0 },
      { valid: 3.5 },
      { valid: 125_001 },
    ]) {
      const data = history()
      Object.assign(data.editions[2], patch)
      expect(() => decodeHistory(data)).toThrow()
    }
  })

  it('rejects a directory event inferred from a provisional number', () => {
    const value = history()
    value.comparison.added.rows[1].state = 'decayed'
    expect(() => decodeHistory(value)).toThrow()
    value.comparison.added.rows[1].state = 'unconfirmed'
    expect(decodeHistory(value)).toEqual(value)
  })

  it('rejects invalid object identities in changes and explicit lookup matches', () => {
    for (const patch of [
      { id: 4 },
      { id: '0' },
      { id: '04' },
      { id: '1e7' },
      { id: '1000000000' },
      { category: 'PAY' },
      { name: '  ' },
      { name: 'TEST\u202eNAME' },
      { name: 'x'.repeat(161) },
      { designator: 'x'.repeat(41) },
      { designator: 'bad\nID' },
      { provisional: 'no' },
      { epoch: Number.POSITIVE_INFINITY },
      { epoch: String(now) },
      { epoch: Date.UTC(1956, 0) },
      { epoch: Date.UTC(2200, 0) },
    ]) {
      const data = history()
      Object.assign(data.comparison.removed.rows[0], patch)
      expect(() => decodeHistory(data)).toThrow()
      const result = lookup()
      Object.assign(result.matches[1], patch)
      expect(() => decodeHistory(result, '4')).toThrow()
    }
  })

  it('requires the requested object and at most one match per retained edition', () => {
    const data = lookup()
    expect(() => decodeHistory(data)).toThrow()
    expect(() => decodeHistory(history(), '4')).toThrow()
    for (const patch of [{ id: '5' }, { snapshot: prior }, { snapshot: `ct-${'d'.repeat(32)}` }]) {
      const result = lookup()
      Object.assign(result.matches[1], patch)
      expect(() => decodeHistory(result, '4')).toThrow()
    }
  })

  it.each(['added', 'removed'] as const)(
    'requires exactly the correct side of a sampled %s record in the lookup',
    (key) => {
      const data = history()
      const { state: _state, ...identity } = data.comparison[key].rows[0]
      const present = { ...identity, snapshot: key === 'added' ? latest : prior }
      const absent = { ...identity, snapshot: key === 'added' ? prior : latest }
      const valid = { ...data, matches: [present] }
      expect(decodeHistory(valid, identity.id)).toEqual(valid)
      for (const matches of [[], [absent], [present, absent]]) {
        expect(() => decodeHistory({ ...data, matches }, identity.id)).toThrow()
      }
    },
  )

  it('rejects a lookup identity that disagrees with the sampled track for that exact edition', () => {
    for (const patch of [
      { name: 'DIFFERENT' },
      { epoch: now },
      { provisional: true },
      { designator: null },
      { category: 'Payload' },
    ]) {
      const data = lookup()
      Object.assign(data.matches[0], patch)
      expect(() => decodeHistory(data, '4')).toThrow()
    }
  })

  it('permits a track in both editions but rejects a missing change in a complete sample', () => {
    const matches = [
      { ...track('42'), snapshot: latest },
      { ...track('42'), snapshot: prior, epoch: now - 86400_000 },
    ]
    const data = { ...history(), matches }
    expect(decodeHistory(data, '42')).toEqual(data)
    for (const row of matches) {
      expect(() => decodeHistory({ ...data, matches: [row] }, '42')).toThrow()
    }
  })

  it('rejects impossible totals, overlapping changes, duplicates and unsupported directory states', () => {
    const excessive = history()
    // The net difference is still correct, but more objects disappear than ever existed.
    excessive.editions[0].valid = 1
    excessive.editions[1].valid = 2
    expect(() => decodeHistory(excessive)).toThrow()
    const wrongNet = history()
    wrongNet.editions[1].valid++
    expect(() => decodeHistory(wrongNet)).toThrow()
    for (const patch of [{ id: '1' }, { id: '4' }, { state: 'tracked' }]) {
      const data = history()
      Object.assign(data.comparison.removed.rows[1], patch)
      expect(() => decodeHistory(data)).toThrow()
    }
    for (const total of [-1, 1.5, '3', Number.NaN]) {
      const data = history()
      Object.assign(data.comparison.removed, { total })
      expect(() => decodeHistory(data)).toThrow()
    }
  })

  it('accepts exactly twelve sampled rows per large change set and unsampled object matches', () => {
    const data = history()
    data.editions[0].valid = 20
    data.editions[1].valid = 18
    data.comparison.added = sample(1, 15)
    data.comparison.removed = sample(50, 13)
    data.comparison.epochs.same = 3
    expect(decodeHistory(data)).toEqual(data)
    const unseen = { ...data, matches: [{ ...track('15'), snapshot: latest }] }
    expect(decodeHistory(unseen, '15')).toEqual(unseen)
    for (const key of ['added', 'removed'] as const) {
      const rows = data.comparison[key].rows
      const last = rows.pop()
      expect(() => decodeHistory(data)).toThrow()
      if (!last) throw Error('Missing fixture row')
      rows.push(last, { ...track('100'), state: 'absent' })
      expect(() => decodeHistory(data)).toThrow()
      rows.pop()
    }
  })
})

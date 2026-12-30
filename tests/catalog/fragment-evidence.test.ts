import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fragmentEvidence, gcatEdition } from '../../server/providers/fragmentEvidence'
import type { CatalogListing, Category } from '../../src/shared'

// Minimal constructed rows. The ID, launch and piece pairs exercise individual
// identities in J. McDowell's GCAT (https://planet4589.org/space/gcat/).
function row(
  id: string,
  designator: string,
  name: string,
  owner: string,
  category: Category = 'Debris',
): CatalogListing {
  return { id, category, name, owner, designator, state: 'unplaced' }
}
const first = row('54236', '2022-151B', 'CZ-6A R/B', 'PRC', 'Rocket body')
const piece = row('54262', '2022-151D', 'CZ-6A DEB', 'PRC')
const cosmos = row('39765', '2014-028E', 'COSMOS 2499 (RS47)', 'CIS', 'Payload')
const debris = row('49924', '2014-028F', 'COSMOS 2499 DEB', 'CIS')

describe('GCAT reference and public catalog identity checks', () => {
  it('retains source attribution, edition and both input hashes', () => {
    const ref = JSON.parse(
      readFileSync(new URL('../../server/providers/gcat-evidence.json', import.meta.url), 'utf8'),
    )
    expect(ref.version).toBe(1)
    expect(ref.attribution).toContain('Jonathan McDowell')
    expect(ref.license).toBe('https://creativecommons.org/licenses/by/4.0/')
    expect(ref.source).toBe('https://planet4589.org/space/gcat/')
    expect(ref.edition).toBe(gcatEdition)
    expect(gcatEdition).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Object.keys(ref.sha256)).toEqual(['satcat.tsv', 'satcat100k.tsv'])
    for (const hash of Object.values(ref.sha256)) expect(hash).toMatch(/^[a-f0-9]{64}$/)
  })

  it('distinguishes two breakups of the same rocket family and preserves every input field', () => {
    const later = row('60397', '2024-140U', 'CZ-6A R/B', 'PRC', 'Rocket body')
    const other = row('60620', '2024-140V', 'CZ-6A DEB', 'PRC')
    const rows = [other, first, piece, later]
    const before = structuredClone(rows)
    const output = fragmentEvidence(rows)
    expect(output.get(first.id)).toEqual({ kind: 'vehicle', name: 'CZ-6A Y2 Stage 2' })
    expect(output.get(later.id)).toEqual({ kind: 'vehicle', name: 'CZ-6A Y21 Stage 2' })
    expect(output.get(piece.id)).toEqual({
      kind: 'stage',
      id: first.id,
      designator: first.designator,
      name: 'CZ-6A Y2 Stage 2',
    })
    expect(output.get(other.id)).toEqual({
      kind: 'stage',
      id: later.id,
      designator: later.designator,
      name: 'CZ-6A Y21 Stage 2',
    })
    expect(rows).toEqual(before)
    expect(fragmentEvidence([...rows].reverse())).toEqual(output)
    expect(fragmentEvidence([other, first]).has(other.id)).toBe(false)
  })

  it('keeps conflicting Long March variants out of the individual stage labels', () => {
    const conflict = row('29093', '2006-015B', 'CZ-4B R/B', 'PRC', 'Rocket body')
    expect(fragmentEvidence([conflict]).has(conflict.id)).toBe(false)
    expect(fragmentEvidence([{ ...conflict, name: 'CZ-4C R/B' }]).get(conflict.id)).toEqual({
      kind: 'vehicle',
      name: 'CZ-4C Y1 Stage 3',
    })
  })

  it('allows a historical stage to identify a fragment still in orbit', () => {
    const rocket = row('26960', '2001-049D', 'PSLV R/B', 'IND', 'Rocket body')
    const child = row('27067', '2001-049K', 'PSLV DEB', 'IND')
    const result = fragmentEvidence([{ ...rocket, state: 'decayed' }, child])
    expect(result.get(child.id)).toEqual({
      kind: 'stage',
      name: 'PSLV-C3-PS4',
      id: '26960',
      designator: '2001-049D',
    })
  })

  it('links a named spacecraft only after corroborating the GCAT pair in the directory', () => {
    expect(fragmentEvidence([debris]).size).toBe(0)
    expect(fragmentEvidence([cosmos, debris])).toEqual(
      new Map([
        [
          debris.id,
          {
            kind: 'spacecraft',
            id: cosmos.id,
            designator: cosmos.designator,
            name: 'Cosmos 2499',
          },
        ],
      ]),
    )
    const collection = [
      row('41748', '2016-053B', 'INTELSAT 33E (IS-33E)', 'ITSO', 'Payload'),
      row('61988', '2016-053E', 'INTELSAT 33E DEB', 'ITSO'),
      row('100746', '2026-217A', 'STRIX-10', 'JPN', 'Payload'),
      row('101842', '2026-217D', 'STRIX-10 DEB', 'JPN'),
    ]
    const result = fragmentEvidence(collection)
    expect(result.get('61988')).toMatchObject({ kind: 'spacecraft', id: '41748', name: 'Intelsat 33E' })
    expect(result.get('101842')).toMatchObject({ kind: 'spacecraft', id: '100746', name: 'STRIX-10' })
  })

  it('leaves contradictory IDs, designators, types, source codes and names unmatched', () => {
    for (const change of [
      { id: '1054262' },
      { designator: null },
      { designator: '2022-151B' },
      { designator: '2022-151E' },
      { designator: '2024-140D' },
      { category: 'Rocket body' as const },
      { owner: null },
      { owner: 'US' },
      { name: 'CZ-6 DEB' },
      { name: 'CZ-6A DEB *' },
      { name: 'CZ-6A DEBRIS' },
      { center: 'MO' },
    ]) {
      const test = { ...piece, ...change }
      expect(fragmentEvidence([first, test]).has(test.id)).toBe(false)
    }
    for (const change of [
      { id: '1054236' },
      { designator: '2022-151A' },
      { designator: null },
      { category: 'Payload' as const },
      { name: 'CZ-6 R/B' },
      { owner: null },
      { owner: 'US' },
      { center: 'MO' },
    ])
      expect(fragmentEvidence([{ ...first, ...change }, piece]).has(piece.id)).toBe(false)
    for (const owner of [null, '', ' ', 'UNK', '?'])
      expect(
        fragmentEvidence([
          { ...first, owner },
          { ...piece, owner },
        ]).size,
      ).toBe(0)
    expect(fragmentEvidence([first, first, piece]).size).toBe(0)
    expect(fragmentEvidence([first, piece, piece]).has(piece.id)).toBe(false)
    expect(fragmentEvidence([{ ...cosmos, name: 'COSMOS 2499 (RS48)' }, debris]).has(debris.id)).toBe(
      false,
    )
    expect(
      fragmentEvidence([
        { ...cosmos, name: 'NEW MISSION' },
        { ...debris, name: 'NEW MISSION DEB' },
      ]).size,
    ).toBe(0)
  })

  it('never calls a component a spacecraft fragment or confuses two numeric designations', () => {
    const sample = [
      row('23342', '1994-074A', 'RESURS O1', 'CIS', 'Payload'),
      row('23343', '1994-074B', 'SL-16 R/B', 'CIS', 'Rocket body'),
      row('23344', '1994-074C', 'RESURS O1 DEB', 'CIS'),
      row('23345', '1994-074D', 'RESURS O1 DEB', 'CIS'),
      row('23346', '1994-074E', 'RESURS O1 DEB', 'CIS'),
      row('23347', '1994-074F', 'RESURS O1 DEB', 'CIS'),
      row('16139', '1985-094B', 'COSMOS 1691', 'CIS', 'Payload'),
      row('16266', '1985-094K', 'COSMOS 1691 DEB', 'CIS'),
    ]
    const output = fragmentEvidence(sample)
    for (const id of ['23344', '23345', '23346', '23347', '16266'])
      expect(output.get(id)).toEqual({ kind: 'uncertain' })
    const cover = row('1316', '1965-027C', 'OPS 4682 DEB', 'US')
    expect(
      fragmentEvidence([row('1314', '1965-027A', 'OPS 4682', 'US', 'Payload'), cover]).has('1316'),
    ).toBe(false)
  })

  it('preserves explicit unknown IDs and conflicting GCAT launch tags only on the exact debris rows', () => {
    const conflicts = [
      ['6176', '1968-091CG'],
      ['9799', '1976-126Z'],
      ['9954', '1976-126AU'],
      ['3679', '1968-091AE'],
      ['3686', '1968-097AD'],
      ['3901', '1968-097BN'],
      ['5322', '1968-097CJ'],
      ['5414', '1971-015BL'],
      ['13943', '1976-126BM'],
      ['17732', '1977-121BP'],
    ].map(([id, designator]) => row(id, designator, 'DEBRIS SAMPLE', 'CIS'))
    const result = fragmentEvidence(conflicts)
    for (const item of conflicts) expect(result.get(item.id)).toEqual({ kind: 'uncertain' })
    expect(fragmentEvidence(conflicts.map((item) => ({ ...item, designator: '1999-999ZZ' }))).size).toBe(
      0,
    )
    expect(
      fragmentEvidence(conflicts.map((item) => ({ ...item, category: 'Payload' as const }))).size,
    ).toBe(0)
  })
})

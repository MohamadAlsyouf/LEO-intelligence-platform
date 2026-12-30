import { describe, expect, it } from 'vitest'
import { attribution, attributionIndex, type ObjectIdentity } from '../../src/attribution'

// Hypothetical catalog pieces. Only the vehicle names and historical parent
// identifiers reflect the reference material.
function vehicle(name: string, owner: string | null, designator: string | null = null): ObjectIdentity {
  return { id: '901234567', name, owner, designator, category: 'Rocket body' }
}

describe('Rocket stages and launch programs', () => {
  it.each([
    ['ARIANE 5 R/B', 'FR', 'arianespace', 'Ariane 5'],
    ['ELECTRON KICK STAGE R/B', 'US', 'rocket-lab', 'Electron Kick Stage'],
    ['ELECTRON R/B', 'US', 'rocket-lab', 'Electron'],
    ['PSLV R/B', 'IND', 'isro', 'PSLV'],
    ['GSLV R/B', 'IND', 'isro', 'GSLV'],
    ['BREEZE-M R/B', 'CIS', 'khrunichev', 'Breeze-M'],
    ['BREEZE M R/B', 'CIS', 'khrunichev', 'Breeze-M'],
    ['FALCON HEAVY R/B', 'US', 'spacex', 'Falcon Heavy'],
    ['FALCON-9 R/B', 'US', 'spacex', 'Falcon 9'],
    ['CZ-2C R/B', 'PRC', 'calt', 'Long March 2C'],
    ['CZ-3B R/B', 'PRC', 'calt', 'Long March 3B'],
    ['CZ-2D R/B', 'PRC', 'sast', 'Long March 2D'],
    ['CZ-4C R/B', 'PRC', 'sast', 'Long March 4C'],
    ['CZ-6A R/B', 'PRC', 'sast', 'Long March 6A'],
  ])('recognizes %s by exact stage name and corroborating source', (name, owner, id, family) => {
    const input = vehicle(name, owner)
    const result = attribution(input, 'public')
    expect(result).toMatchObject({
      evidence: 'lineage',
      organizationRole: 'vehicle',
      organization: { id },
      fragmentParent: null,
    })
    expect(result.lineage).toContain(family)
    expect(result.sources.length).toBeGreaterThanOrEqual(2)
    expect(result.sources[0].url).toMatch(/^https:\/\//)
    for (const mismatch of [
      { owner: null },
      { owner: 'UK' },
      { name: `${name} DEB` },
      { name: `TEST ${name}` },
      { category: 'Payload' as const },
      { category: 'Debris' as const },
      { category: 'Unknown' as const },
    ]) {
      expect(attribution({ ...input, ...mismatch }, 'public').lineage).toBeNull()
    }
  })

  it.each([
    ['ATLAS 5 CENTAUR R/B', 'lockheed-martin'],
    ['DELTA 4 R/B', 'boeing'],
  ])('separates launch eras for %s using the designator year', (name, early) => {
    const at = (piece: string | null) => attribution(vehicle(name, 'US', piece), 'public')
    expect(at('2002-900B').organization?.id).toBe(early)
    expect(at('2005-900B').organization?.id).toBe(early)
    for (const year of [null, '2006-900B', '2001-900B', '2008', '2008-DATE', '2099-test']) {
      const result = at(year)
      expect(result.lineage).toBeTruthy()
      expect(result.organization).toBeNull()
      expect(result.organizationRole).toBeNull()
    }
    expect(at('2007-900B').organization?.id).toBe('ula')
    expect(at(' 2019-001c ').organization?.id).toBe('ula')
    expect(attribution(vehicle(name, 'FR', '2019-001C'), 'public').lineage).toBeNull()
  })

  it.each([
    ['SL-3 R/B', 'CIS', 'R-7'],
    ['SL-6 R/B(2)', 'CIS', 'Molniya'],
    ['SL-6 R/B', 'CIS', 'Molniya'],
    ['SL-8 R/B', 'CIS', 'Kosmos'],
    ['SL-12 R/B(2)', 'CIS', 'Proton'],
    ['SL-12 R/B(AUX MOTOR)', 'CIS', 'auxiliary motor'],
    ['SL-14 R/B', 'CIS', 'Tsiklon'],
    ['SL-16 R/B', 'CIS', 'Zenit'],
    ['BREEZE-KM R/B', 'CIS', 'Breeze-KM'],
    ['H-2A R/B', 'JPN', 'H-IIA'],
    ['ARIANE 44LP R/B', 'FR', 'Ariane 4'],
    ['ARIANE 3 R/B', 'FR', 'Ariane'],
    ['DELTA 1 R/B(1)', 'US', 'Delta'],
    ['DELTA 2 R/B(2)', 'US', 'Delta II'],
  ])('explains %s without inferring an organization', (name, owner, family) => {
    const result = attribution(vehicle(name, owner), 'public')
    expect(result.lineage).toContain(family)
    expect(result).toMatchObject({
      organization: null,
      organizationRole: null,
      fragmentParent: null,
      evidence: 'lineage',
    })
    expect(result.sources[0].url).toMatch(/^https:\/\//)
  })

  it('stops attributing Delta launches after the final flight', () => {
    const stage = (year: number) => attribution(vehicle('DELTA 4H R/B', 'US', `${year}-999B`), 'public')
    expect(stage(2024).organization?.id).toBe('ula')
    expect(stage(2025).organization).toBeNull()
  })

  it('does not extend one model’s identification to similar stage names', () => {
    for (const input of [
      vehicle('ATLAS CENTAUR R/B', 'US'),
      vehicle('ATLAS 2A CENTAUR R/B', 'US'),
      vehicle('ARIANE 54 R/B', 'FR'),
      vehicle('ARIANE 43LP R/B', 'FR'),
      vehicle('BREEZE-M DEB (TANK)', 'CIS'),
      vehicle('SL-12 R/B(1)', 'CIS'),
      vehicle('CZ-4CX R/B', 'PRC'),
      vehicle('PSLV DEB', 'IND'),
      vehicle('ELECTRON R/B', 'JPN'),
      vehicle('DELTA 1 R/B(2) *', 'US'),
      vehicle('DELTA 2 R/B(1) (DUVE)', 'US'),
    ])
      expect(attribution(input, 'public').lineage).toBeNull()
  })

  it('isolates simulated catalogs and qualifies unverified imports', () => {
    const records = [vehicle(' electron kick stage r/b ', ' us '), vehicle('CZ-3B R/B', 'PRC')]
    for (const kind of ['demo', 'benchmark'] as const) {
      for (const result of attributionIndex(records, kind))
        expect(result).toMatchObject({ organization: null, lineage: null, evidence: 'synthetic' })
    }
    for (const result of attributionIndex(records, 'import')) {
      expect(result.evidence).toBe('unverified')
      expect(result.note).toContain('local import')
      expect(result.organizationRole).toBe('vehicle')
    }
    expect(attributionIndex(records, 'public')[0].evidence).toBe('lineage')
  })
})

describe('Parent spacecraft identified from the SATCAT directory', () => {
  it.each([
    ['YAOGAN-50 02 DEB', 'PRC', '2026-051', '68196'],
    ['COSMOS 1823 DEB', 'CIS', '1987-020', '17535'],
    ['METEOR 2-17 DEB', 'CIS', '1988-005', '18820'],
    ['USA 32 DEB', 'US', '1988-078', '19460'],
    ['SATCOM 3 DEB', 'US', '1979-101', '11635'],
    ['RESURS O1 DEB', 'CIS', '1994-074', '23342'],
    ['SOLWIND DEB', 'US', '1979-017', '11278'],
  ])('requires a complete name, source and launch for %s', (name, owner, launch, id) => {
    const piece: ObjectIdentity = { ...vehicle(name, owner, `${launch}ZZ`), category: 'Debris' }
    const result = attribution(piece, 'public')
    expect(result.fragmentParent).toMatchObject({ id, kind: 'spacecraft' })
    expect(result.organization).toBeNull()
    expect(result.organizationRole).toBeNull()
    expect(result.sources[0].label).toContain(id)
    expect(result.note).toContain(`${launch}A`)
    expect(attribution(piece, 'import').evidence).toBe('unverified')
    expect(attribution(piece, 'benchmark').fragmentParent).toBeNull()
    for (const conflict of [
      { id },
      { owner: null },
      { owner: 'FR' },
      { designator: null },
      { designator: `${launch}A` },
      { designator: '2000-055Z' },
      { name: `${name} *` },
      { name: `${name}RIS` },
      { category: 'Rocket body' as const },
    ])
      expect(attribution({ ...piece, ...conflict }, 'public').fragmentParent).toBeNull()
  })

  it('keeps rocket fragments and multi-payload launch candidates out of this directory rule', () => {
    for (const [name, owner, designator] of [
      ['COSMOS 1691 DEB', 'CIS', '1985-094ZZ'],
      ['CZ-6A DEB', 'PRC', '2026-051ZZ'],
      ['DELTA 1 DEB', 'US', '1979-017ZZ'],
    ]) {
      const piece: ObjectIdentity = { ...vehicle(name, owner, designator), category: 'Debris' }
      expect(attribution(piece, 'public').fragmentParent).toBeNull()
    }
  })
})

describe('Documented debris events', () => {
  it.each([
    ['NOAA 16 DEB', 'US', '2000-055', '26536', 'NOAA 16', 482, 'noaa'],
    ['NOAA 17 DEB', 'US', '2002-032', '27453', 'NOAA 17', 488, 'noaa'],
    ['COSMOS 1275 DEB', 'CIS', '1981-053', '12504', 'Cosmos 1275', 222, null],
    ['COSMOS 970 DEB', 'CIS', '1977-121', '10531', 'Cosmos 970', 180, null],
    ['DMSP 5D-2 F13 DEB', 'US', '1995-015', '23533', 'DMSP F13', 442, 'dod'],
    ['DMSP 5D-2 F11 DEB', 'US', '1991-082', '21798', 'DMSP F11', 394, 'dod'],
    ['OPS 4682 DEB', 'US', '1965-027', '1314', 'OPS 4682', 614, null],
    ['NIMBUS 2 DEB', 'US', '1966-040', '2173', 'Nimbus 2', 621, 'nasa'],
  ] as const)(
    'joins %s to its launch and excludes conflicting identities',
    (name, owner, launch, id, parent, page, agency) => {
      const row: ObjectIdentity = { ...vehicle(name, owner, `${launch}ZZZ`), category: 'Debris' }
      const result = attribution(row, 'public')
      expect(result.fragmentParent).toEqual({ id, name: parent, kind: 'spacecraft' })
      expect(result.sources[0].url.endsWith(`HOOSF_16e.pdf#page=${page}`)).toBe(true)
      if (agency) {
        expect(result.organizationRole).toBe('parent')
        expect(result.organization?.id).toBe(agency)
      } else {
        expect(result.organizationRole).toBeNull()
        expect(result.organization).toBeNull()
      }
      const missing = attribution({ ...row, owner: null }, 'public')
      expect(missing.fragmentParent).toEqual(result.fragmentParent)
      expect(missing.country).toBeNull()
      expect(attribution(row, 'import').evidence).toBe('unverified')
      expect(attribution(row, 'demo').fragmentParent).toBeNull()
      for (const conflicting of [
        { id },
        { owner: 'FR' },
        { name: `${name} TEST` },
        { designator: null },
        { designator: `${launch}A` },
        { designator: '2026-999B' },
        { category: 'Rocket body' as const },
      ])
        expect(attribution({ ...row, ...conflicting }, 'public').fragmentParent).toBeNull()
    },
  )
})

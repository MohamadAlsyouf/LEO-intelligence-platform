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
    ['SL-8 R/B', 'CIS', 'Kosmos'],
    ['SL-12 R/B(2)', 'CIS', 'Proton'],
    ['SL-12 R/B(AUX MOTOR)', 'CIS', 'auxiliary motor'],
    ['SL-14 R/B', 'CIS', 'Tsiklon'],
    ['SL-16 R/B', 'CIS', 'Zenit'],
    ['BREEZE-KM R/B', 'CIS', 'Breeze-KM'],
    ['H-2A R/B', 'JPN', 'H-IIA'],
    ['ARIANE 44LP R/B', 'FR', 'Ariane 4'],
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

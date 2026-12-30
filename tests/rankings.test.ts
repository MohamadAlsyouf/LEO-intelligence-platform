import { describe, expect, it } from 'vitest'
import { attributionIndex } from '../src/attribution'
import { associationName, dimensions, entityFor, isAssociated, unassigned } from '../src/core/entities'
import { activeFilters, clean, type Filters, membership } from '../src/core/filters'
import { DEMO_UTC, generated, ORIGINAL_DEMO_ID } from '../src/core/generate'
import { SPAN } from '../src/core/policy'
import {
  decodeScene,
  defaultLayers,
  defaults,
  encodeScene,
  filtersFrom,
  preferencesFrom,
  type SceneSpec,
} from '../src/core/preferences'
import { aggregate, filtersForGroup, orbitCoverage, type Query } from '../src/core/rank'
import { orbitCodes } from '../src/physics/regimes'
import { categories, type Category, type CatalogListing, type Entry } from '../src/shared'

// Controlled catalog, with four different object types and several kinds of evidence.
// The last two columns describe the mean orbit and (optionally) the launch piece.
const paths = {
  low: [540, 560, 53, 95],
  sun: [702, 708, 98.2, 99],
  polar: [890, 910, 90, 103],
  transfer: [300, 36000, 28, 632],
  geo: [35785, 35787, 0.08, 1436.07],
  sync: [35785, 35787, 12, 1436.07],
  invalid: [-1, 600, 10, 89],
}
type Row = [Category, string | null, string, keyof typeof paths, string?]
const sample: Row[] = [
  ['Payload', 'US', 'STARLINK-1101', 'low'],
  ['Payload', 'US', 'STARLINK-1102', 'sun'],
  ['Debris', 'US', 'IRIDIUM 33 DEB', 'low', '1997-051D'],
  ['Rocket body', 'US', 'FALCON 9 R/B', 'transfer'],
  ['Payload', 'CA', 'SAMPLE', 'low'],
  ['Debris', 'CA', 'FRAGMENT', 'polar'],
  ['Payload', 'CIS', 'LEGACY', 'geo'],
  ['Unknown', 'CIS', 'FLIGHT OBJECT', 'low'],
  ['Payload', 'ISS', 'ISS (ZARYA)', 'low', '1998-067A'],
  ['Payload', 'ESA', 'EUROPEAN MISSION', 'sync'],
  ['Unknown', 'ZZ', 'UNMAPPED', 'invalid'],
  ['Debris', null, 'OUTSIDE WINDOW', 'low'],
  ['Rocket body', 'PRC', 'UPPER STAGE', 'low'],
  ['Payload', 'NATO', 'PARTNERSHIP', 'low'],
  ['Payload', 'US', 'AQUA', 'sun'],
  ['Payload', 'UK', 'ONEWEB-120', 'polar'],
  ['Payload', null, 'STARLINK-77', 'low'],
]
const template = generated(1).records[0].omm
const entries: Entry[] = sample.map(([category, owner, name, path, piece], i) => {
  const [perigee, apogee, inclination, period] = paths[path]
  const id = owner === 'ISS' ? '25544' : String(80000 + i)
  const epoch = i === 11 ? DEMO_UTC - SPAN - 1 : DEMO_UTC
  const omm = {
    ...template,
    OBJECT_NAME: name,
    NORAD_CAT_ID: id,
    OBJECT_ID: piece ?? '',
    EPOCH: new Date(epoch).toISOString().slice(0, -1),
    INCLINATION: inclination,
    MEAN_MOTION: 1440 / period,
    ECCENTRICITY: (apogee - perigee) / (12756.27 + apogee + perigee),
  }
  return {
    id,
    name,
    category,
    owner,
    epoch,
    designator: piece ?? null,
    groups: ['test', path],
    perigee,
    apogee,
    inclination,
    period,
    omm,
  }
})
const index = attributionIndex(entries, 'public')
const heights = Float64Array.from(entries, (e, i) => (i === 10 ? Number.NaN : e.perigee + 1))
const rank = (query: Query) => aggregate(entries, index, query)
const globe = (filters: Filters) =>
  membership(entries, heights, DEMO_UTC, filters, 'category', false, undefined, undefined, index)

describe('Catalog rankings and coverage', () => {
  it('accounts for missing, stale and invalid positions separately, even in the unmatched group', () => {
    const listing: CatalogListing = {
      id: '90000',
      category: 'Debris',
      owner: null,
      designator: null,
      name: 'Fragment',
      state: 'unplaced',
    }
    const directory: CatalogListing[] = [
      listing,
      { ...listing, id: '90001', state: 'decayed' },
      { ...listing, id: '90002', category: 'Payload', ops: '-' },
      { ...listing, id: '90003', category: 'Payload', ops: '+' },
      { ...listing, id: '90004', category: 'Payload', state: 'other', ops: '-' },
    ]
    const check = (query: Query, sample = heights, instant = DEMO_UTC) =>
      orbitCoverage(rank(query), query, entries, directory, { heights: sample, instant })
    const debris: Query = { by: 'parent', category: 'Debris' }
    expect(check(debris)).toEqual({ modeled: 2, outside: 1, failed: 0, unplaced: 1 })
    expect(check(debris, heights, DEMO_UTC - 1)).toEqual({
      modeled: 3,
      outside: 0,
      failed: 0,
      unplaced: 1,
    })
    expect(check({ ...debris, orbit: 'LEO' })).toEqual({
      modeled: 2,
      outside: 1,
      failed: 0,
      unplaced: 0,
    })
    expect(check({ by: 'country', category: 'Unknown' })).toEqual({
      modeled: 1,
      outside: 0,
      failed: 1,
      unplaced: 0,
    })
    expect(check({ by: 'country', category: 'Payload', operation: 'inactive' })).toEqual({
      modeled: 0,
      outside: 0,
      failed: 0,
      unplaced: 1,
    })
    expect(check({ ...debris, matches: [] })).toBeUndefined()
    expect(check(debris, new Float64Array())).toBeUndefined()
  })

  it('ranks spacecraft independently of operator codes, preserves ties and separates both sides of a collision', () => {
    const fragment = (id: string, name: string, designator: string, owner: string) => ({
      ...entries[2],
      id,
      name,
      designator,
      owner,
    })
    const objects = [
      entries[0],
      entries[2],
      entries[3],
      entries[5],
      fragment('80061', 'FENGYUN 1C DEB', '1999-025ZZ', 'PRC'),
      fragment('80062', 'FENGYUN 1C DEB', '1999-025ZY', 'PRC'),
      fragment('80063', 'COSMOS 2251 DEB', '1993-036BY', 'CIS'),
    ]
    const links = attributionIndex(objects, 'public')
    const result = aggregate(objects, links, { by: 'parent' })
    expect([result.total, result.assigned]).toEqual([5, 4])
    expect(result.rows.map((g) => [g.entity?.name, g.entity?.id, g.rank, g.total])).toEqual([
      ['Fengyun 1C', '25730', 1, 2],
      ['Cosmos 2251', '22675', 2, 1],
      ['Iridium 33', '24946', 2, 1],
    ])
    expect(result.other.indices).toEqual([3])
    expect(result.counts).toEqual([1, 1, 5, 0])
    expect(result.other.counts).toEqual([0, 0, 1, 0])
    expect(links[4].organization).toBeNull()
    expect(links[6].organization).toBeNull()
    expect(links[1].organization?.name).toBe('Iridium')
    expect(aggregate(objects, links, { by: 'parent', category: 'Payload' }).total).toBe(0)
  })

  it('keeps unknown parents restricted to real fragments even after changing the type filter', () => {
    const group = filtersForGroup({ by: 'parent' }, null, clean())
    expect(group.categories).toEqual(['Debris'])
    expect(globe(group).matches).toEqual([5])
    expect(globe({ ...group, categories: [...categories] }).matches).toEqual([5])
    expect(globe({ ...group, categories: ['Payload'] }).matches).toEqual([])
    const identified = filtersForGroup({ by: 'parent' }, '24946', clean())
    expect(globe(filtersFrom(identified)).matches).toEqual([2])
  })

  it('orders tied countries by name, shares competition ranks and leaves joint sources unranked', () => {
    const { rows, other, total, assigned, counts } = rank({ by: 'country' })
    expect(rows.map((g) => [g.entity?.id, g.rank, g.total])).toEqual([
      ['US', 1, 5],
      ['CA', 2, 2],
      ['CIS', 2, 2],
      ['PRC', 4, 1],
      ['UK', 4, 1],
    ])
    expect(rows[2].entity?.kind).toBe('historical')
    expect(counts).toEqual([10, 2, 3, 2])
    expect(other).toMatchObject({ rank: 0, entity: null, indices: [8, 9, 10, 11, 13, 16], total: 6 })
    expect([assigned, total]).toEqual([11, 17])
  })

  it('groups by stable IDs even when names coincide and row order changes', () => {
    const renamed = index.map((row) => ({
      ...row,
      country: row.country ? { ...row.country, name: 'Same label' } : null,
    }))
    const { rows } = aggregate(entries, renamed, { by: 'country', matches: [15, 12, 7, 6, 5, 4, 0] })
    expect(rows.map((g) => [g.entity?.id, g.rank])).toEqual([
      ['CA', 1],
      ['CIS', 1],
      ['PRC', 3],
      ['UK', 3],
      ['US', 3],
    ])
  })

  it('retains the full group breakdown while a type narrows totals and drill-down rows', () => {
    const { rows, other, total, assigned, counts } = rank({ by: 'company', category: 'Payload' })
    expect([total, assigned, other.total]).toEqual([10, 3, 7])
    expect(counts).toEqual([10, 2, 3, 2])
    expect(rows.map((g) => g.entity?.id)).toEqual(['spacex', 'eutelsat'])
    expect(rows[0]).toMatchObject({ total: 2, indices: [0, 1], counts: [2, 1, 0, 0] })
    expect(other.indices).toContain(16)
    expect(rank({ by: 'company', category: 'Debris' }).rows[0]).toMatchObject({
      entity: { id: 'iridium' },
      indices: [2],
    })
    expect(rank({ by: 'company', category: 'Rocket body' }).rows[0].indices).toEqual([3])
    expect(rank({ by: 'company', category: 'Unknown' })).toMatchObject({
      assigned: 0,
      total: 2,
      rows: [],
      other: { indices: [7, 10] },
    })
  })

  it('distinguishes agencies, joint projects, source codes and absent metadata', () => {
    expect(rank({ by: 'agency' }).rows.map((g) => g.entity?.id)).toEqual(['esa', 'nasa'])
    expect(rank({ by: 'organization' }).rows.map((g) => g.entity?.id)).toEqual(['iss', 'nato'])
    expect(rank({ by: 'owner' }).other.indices).toEqual([11, 16])
    expect(entityFor(index[10], 'owner')).toMatchObject({ id: 'ZZ', kind: 'unknown' })
    expect(entityFor(index[10], 'country')).toBeNull()
    expect(isAssociated(index[8], { by: 'organization', id: 'iss' })).toBe(true)
    expect(isAssociated(index[8], { by: 'agency', id: 'iss' })).toBe(false)
    expect(associationName(index, { by: 'owner', id: 'ISS' })).toBe('ISS partnership')
    expect(associationName(index, { by: 'company', id: 'missing' })).toBeUndefined()
    for (const by of dimensions) expect(associationName(index, { by, id: null })).toBe(unassigned[by])
  })

  it('does not infer real affiliations from demo or benchmark names and identifiers', () => {
    for (const kind of ['demo', 'benchmark'] as const) {
      const simulated = attributionIndex(entries, kind)
      for (const by of ['country', 'agency', 'organization', 'company'] as const) {
        expect(aggregate(entries, simulated, { by })).toMatchObject({
          rows: [],
          assigned: 0,
          other: { total: 17 },
        })
      }
      const { rows, other } = aggregate(entries, simulated, { by: 'owner' })
      expect(rows[0].entity).toMatchObject({ id: 'synthetic-US', kind: 'synthetic' })
      expect(other.total).toBe(2)
    }
    expect(attributionIndex(entries, 'import')[0].evidence).toBe('unverified')
    expect(index[0].evidence).toBe('family')
  })

  it('keeps an empty foreground empty and rejects a metadata index from a different population size', () => {
    expect(rank({ by: 'company', matches: [] })).toMatchObject({
      rows: [],
      counts: [0, 0, 0, 0],
      total: 0,
      assigned: 0,
      other: { total: 0, indices: [] },
    })
    expect(() => aggregate(entries, index.slice(1), { by: 'country' })).toThrow(/metadata/)
  })
})

describe('Rankings and the modeled globe', () => {
  it('counts overlapping tags independently and checks both ends of an orbit', () => {
    const ids = (orbit: Query['orbit']) => {
      const { rows, other } = rank({ by: 'owner', orbit })
      return [...rows, other].flatMap((g) => g.indices).sort((a, b) => a - b)
    }
    expect(ids('GEO')).toEqual([6])
    expect(ids('GSO')).toEqual([6, 9])
    expect(ids('Polar')).toEqual([1, 5, 14, 15])
    expect(ids('SSO')).toEqual([1, 14])
    expect(ids('Unknown')).toEqual([10])
    for (const tag of ['HEO', 'GTO', 'Crossing'] as const) expect(ids(tag)).toEqual([3])
    expect(ids('LEO')).not.toContain(3)
  })

  it('separates loaded records from valid positions and ignores dim altitude preview context', () => {
    const all = globe(clean('all'))
    expect(all.invalid).toBe(2)
    expect(all.matches).toHaveLength(15)
    expect(rank({ by: 'owner', matches: all.matches })).toMatchObject({
      total: 15,
      other: { indices: [16] },
    })
    const preview = membership(entries, heights, DEMO_UTC, clean('all'), 'category', false, [700, 710])
    expect(preview.mask[0]).toBe(1)
    expect(preview.matches).toEqual([1, 14])
    expect(rank({ by: 'country', matches: preview.matches })).toMatchObject({
      total: 2,
      counts: [2, 0, 0, 0],
    })
    expect(rank({ by: 'company', matches: preview.matches, category: 'Debris' })).toMatchObject({
      total: 0,
      counts: [2, 0, 0, 0],
    })
  })

  it('intersects a ranked group with existing globe filters, including the unmatched group', () => {
    const current: Filters = {
      ...clean(),
      group: 'test',
      owner: 'US',
      altitude: [700, 710],
      inclination: [90, 100],
      perigee: [700, 703],
      period: [98, 100],
      orbit: 'SSO',
      associations: [{ by: 'country', id: 'US' }],
    }
    const matches = globe(current).matches
    expect(matches).toEqual([1, 14])
    const query: Query = { by: 'company', category: 'Payload', orbit: current.orbit, matches }
    const { rows, other } = rank(query)
    expect(rows[0].indices).toEqual([1])
    expect(other.indices).toEqual([14])
    for (const group of [rows[0], other]) {
      const id = group.entity?.id ?? null
      const f = filtersForGroup(query, id, current)
      expect(f).toEqual({
        ...current,
        categories: ['Payload'],
        associations: [
          { by: 'country', id: 'US' },
          { by: 'company', id },
        ],
      })
      expect(globe(f).matches).toEqual(group.indices)
      expect(filtersForGroup(query, id, f)).toEqual(f)
    }
    expect(current.associations).toHaveLength(1)
    expect(current.categories).toEqual(categories)
  })

  it('retains the visible types and LEO scope when drilling into a new orbit tag', () => {
    const current: Filters = { ...clean(), categories: ['Payload', 'Debris'] }
    const query: Query = { by: 'country', orbit: 'Polar', matches: globe(current).matches }
    const { counts, rows, total } = rank(query)
    expect(counts).toEqual([3, 0, 1, 0])
    expect(total).toBe(4)
    expect(rows[0].indices).toEqual([1, 14])
    const f = filtersForGroup(query, 'US', current)
    expect(f).toEqual({ ...current, orbit: 'Polar', associations: [{ by: 'country', id: 'US' }] })
    expect(globe(f).matches).toEqual(rows[0].indices)
  })

  it('does not treat unavailable metadata as an affirmative unmatched result', () => {
    const f: Filters = { ...clean('all'), associations: [{ by: 'country', id: null }] }
    expect(membership(entries, heights, DEMO_UTC, f).matches).toEqual([])
    expect(globe(f).matches).toEqual([8, 9, 13, 16])
    expect(globe({ ...f, associations: [{ by: 'country', id: 'missing' }] }).matches).toEqual([])
  })

  it('starts a catalog drill-down from all orbits and drops incompatible globe restrictions', () => {
    const query: Query = { by: 'company', category: 'Rocket body', orbit: 'GTO' }
    const filters = filtersForGroup(query, 'spacex', {
      ...clean(),
      orbit: 'LEO',
      owner: 'CA',
      altitude: [500, 600],
      associations: [{ by: 'country', id: 'CA' }],
    })
    expect(filters).toEqual({
      scope: 'all',
      orbit: 'GTO',
      categories: ['Rocket body'],
      associations: [{ by: 'company', id: 'spacex' }],
    })
    expect(globe(filters).matches).toEqual([3])
    expect(activeFilters({ ...clean(), orbit: 'GTO' })).toBe(true)
    expect(activeFilters({ ...clean(), associations: [{ by: 'country', id: null }] })).toBe(true)
    expect(activeFilters({ ...clean(), associations: [] })).toBe(false)
  })

  it('partitions every type and dimension exactly once and reproduces each foreground roster', () => {
    const current: Filters = { ...clean('all'), altitude: [500, 950] }
    const matches = globe(current).matches
    for (const by of dimensions)
      for (const category of [undefined, ...categories]) {
        const query: Query = { by, category, matches }
        const { rows, other, total, assigned } = rank(query)
        const wanted = matches.filter(
          (i) =>
            (by !== 'parent' || entries[i].category === 'Debris') &&
            (!category || entries[i].category === category),
        )
        const groups = [...rows, other]
        expect(total).toBe(wanted.length)
        expect(assigned + other.total).toBe(total)
        expect(groups.flatMap((g) => g.indices).sort((a, b) => a - b)).toEqual(wanted)
        for (const group of groups) {
          const filters = filtersForGroup(query, group.entity?.id ?? null, current)
          expect(globe(filters).matches).toEqual(group.indices)
        }
      }
  })
})

describe('Ranking filters in saved searches and share links', () => {
  const filters: Filters = {
    ...clean('all'),
    orbit: 'SSO',
    associations: [
      { by: 'country', id: 'US' },
      { by: 'company', id: null },
    ],
  }
  const scene: SceneSpec = {
    v: 1,
    snapshot: `ct-${'a'.repeat(32)}`,
    t: DEMO_UTC,
    filters,
    layers: defaultLayers(),
    frame: 'fixed',
    units: 'metric',
  }

  it('persists only group selectors, never the current roster, source evidence or profile', () => {
    const prefs = preferencesFrom({
      ...defaults(),
      profile: 'Private name',
      watch: ['80000'],
      searches: [{ name: 'Search', value: filters }],
      scenes: [{ name: 'Study', value: scene }],
    })
    expect(prefs.searches[0].value).toEqual(filters)
    const hash = encodeScene(prefs.scenes[0].value)
    expect(decodeScene(hash)).toEqual(scene)
    expect(globe(decodeScene(hash).filters).matches).toEqual([14])
    expect(JSON.stringify(decodeScene(hash))).not.toMatch(
      /Private name|80000|evidence|indices|sources|AQUA/,
    )
    for (const snapshot of ['import-private', 'benchmark-100000'])
      expect(() => encodeScene({ ...scene, snapshot })).toThrow()
    const withPrivateMetadata = { by: 'country' as const, id: 'US', name: 'Private name' }
    expect(() =>
      encodeScene({
        ...scene,
        filters: { ...filters, associations: [withPrivateMetadata] },
      }),
    ).toThrow()
  })

  it('supports old scenes without tags and round-trips all current orbit and dimension selectors', () => {
    const old = { ...scene, snapshot: ORIGINAL_DEMO_ID, filters: clean() }
    expect(decodeScene(encodeScene(old))).toEqual(old)
    for (const orbit of orbitCodes) {
      const selectors = { ...clean(), orbit, associations: dimensions.map((by) => ({ by, id: null })) }
      expect(filtersFrom(selectors)).toEqual(selectors)
    }
  })

  it('rejects ambiguous, unsupported and malformed selectors before saving or sharing', () => {
    const country = { by: 'country', id: 'US' }
    for (const patch of [
      { orbit: 'geo' },
      { orbit: 'synchronous' },
      { associations: [country, country] },
      { associations: [country, { by: 'country', id: null }] },
      { associations: [{ by: 'operator', id: 'US' }] },
      { associations: [{ by: 'owner' }] },
      { associations: [{ by: 'agency', id: 0 }] },
      { associations: [{ by: 'owner', id: '  ' }] },
      { associations: [{ by: 'country', id: 'U\u202eS' }] },
      { associations: [{ by: 'owner', id: 'A'.repeat(65) }] },
      { associations: [{ ...country, indices: [0] }] },
      { associations: [{ ...country, note: 'local metadata' }] },
    ]) {
      const value = { ...clean(), ...patch }
      expect(() => filtersFrom(value)).toThrow()
      expect(() => preferencesFrom({ ...defaults(), searches: [{ name: 'Filter', value }] })).toThrow()
      const encoded = Buffer.from(JSON.stringify({ ...scene, filters: value })).toString('base64url')
      expect(() => decodeScene(`#leo-to-geo1=${encoded}`)).toThrow()
    }
  })
})

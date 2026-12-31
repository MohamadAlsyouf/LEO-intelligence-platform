import { describe, expect, it } from 'vitest'
import { attribution, attributionIndex, type ObjectIdentity } from '../../src/attribution'
import { associationName, isAssociated } from '../../src/core/entities'
import { historicalISS } from '../../src/physics/historical'

// Fabricated object numbers and names, apart from public historical identifiers.
function sample(fields: Partial<ObjectIdentity> = {}): ObjectIdentity {
  return {
    id: '900000001',
    name: 'STUDY OBJECT',
    owner: 'US',
    category: 'Payload',
    designator: '2026-999A',
    ...fields,
  }
}
const publicRow = (fields: Partial<ObjectIdentity>) => attribution(sample(fields), 'public')

describe('SATCAT attribution', () => {
  it('preserves direct catalog source links alongside stage identity and unclear parentage', () => {
    const stage = publicRow({
      owner: 'SEAL',
      category: 'Rocket body',
      evidence: { kind: 'vehicle', name: 'Sample stage' },
    })
    expect(stage).toMatchObject({
      lineage: 'Sample stage',
      organization: { id: 'sea-launch', kind: 'company' },
      organizationRole: 'catalog',
      country: null,
    })
    const debris = publicRow({
      owner: 'ITSO',
      category: 'Debris',
      evidence: { kind: 'spacecraft', id: '3', designator: '2026-999B', name: 'Sample parent' },
    })
    expect(debris).toMatchObject({
      fragmentParent: { kind: 'spacecraft', id: '3' },
      organization: { id: 'itso' },
      organizationRole: 'catalog',
    })
    expect(debris.note).toContain('catalog source code alone')
    const caution = publicRow({ owner: 'GLOB', category: 'Debris', evidence: { kind: 'uncertain' } })
    expect(caution).toMatchObject({
      fragmentParent: null,
      evidence: 'unverified',
      organization: { id: 'globalstar' },
      organizationRole: 'catalog',
    })
  })

  it('uses the object source code independently of the launch or operating organization', () => {
    const row = publicRow({ owner: ' uk ', name: 'OneWeb-987654' })
    expect(row.country).toEqual({ id: 'UK', name: 'United Kingdom', kind: 'country' })
    expect(row.owner).toEqual(row.country)
    expect(row.organization).toEqual({ id: 'eutelsat', name: 'Eutelsat', kind: 'company' })
    expect(row.evidence).toBe('family')
    expect(row.organizationRole).toBe('mission')
    expect(row.sources.map((s) => new URL(s.url).hostname)).toEqual([
      'www.eutelsat.com',
      'celestrak.org',
    ])
  })

  it('keeps former groupings explicit, with no reassignment to modern Russia', () => {
    const cis = publicRow({ owner: 'CIS', name: 'COSMOS 99999' })
    expect(cis.country).toEqual({ id: 'CIS', name: 'CIS / former USSR', kind: 'historical' })
    expect(cis.organization).toBeNull()
    expect(publicRow({ owner: 'CZCH' }).country?.kind).toBe('historical')
    expect(publicRow({ owner: 'PRC' }).country?.name).toBe('China')
    expect(publicRow({ owner: 'ROC' }).country?.name).toBe('Taiwan')
    expect(publicRow({ owner: 'MA' }).country?.name).toBe('Morocco')
  })

  it.each([
    ['ESA', 'agency', 'esa'],
    ['EUME', 'organization', 'eumetsat'],
    ['NATO', 'organization', 'nato'],
    ['SES', 'company', 'ses'],
    ['O3B', 'company', 'o3b'],
    ['ISS', 'joint', 'iss'],
    ['FRIT', 'joint', 'frit'],
    ['PRES', 'joint', 'pres'],
    ['CHBZ', 'joint', 'chbz'],
  ])('keeps the non-national source %s out of country totals', (owner, kind, id) => {
    const row = publicRow({ owner, category: 'Unknown' })
    expect(row.owner?.id).toBe(owner)
    expect(row.country).toBeNull()
    expect(row.organization).toMatchObject({ kind, id })
    expect(row.organizationRole).toBe('catalog')
    expect(row.evidence).toBe('catalog')
  })

  it('distinguishes a missing source from an unmapped code and never manufactures a country', () => {
    for (const owner of ['', 'UNK', 'TBD', 'N/A', '?', null]) {
      const row = publicRow({ owner })
      expect(row.owner).toBeNull()
      expect(row.sources).toHaveLength(0)
    }
    for (const owner of ['ZZZZ', 'USA', 'NASA', '__PROTO__']) {
      const row = publicRow({ owner })
      expect(row.owner).toMatchObject({ id: owner, kind: 'unknown' })
      expect(row.country).toBeNull()
      expect(row.organization).toBeNull()
      expect(row.evidence).toBe('unverified')
    }
  })

  it('treats local imports as supplied evidence, including recognizable names', () => {
    const row = attribution(sample({ name: 'STARLINK-987654' }), 'import')
    expect(row.evidence).toBe('unverified')
    expect(row.note).toContain('local import')
    expect(row.organization?.id).toBe('spacex')
    expect(row.country?.id).toBe('US')
    expect(
      attribution(sample({ name: 'STARLINK-987654', owner: null }), 'import').organization,
    ).toBeNull()
  })

  it.each([
    ['JOR', 'JY1SAT', 'Jordan'],
    ['KWT', 'KUWAITSAT-1', 'Kuwait'],
    ['KWT', 'QMR-KWT-2', 'Kuwait'],
    ['SVK', 'GRBBETA', 'Slovakia'],
    ['SVK', 'MARINA', 'Slovakia'],
  ])('requires independent support for the unlisted code %s on %s', (owner, name, country) => {
    const row = publicRow({ owner, name })
    expect(row.country?.name).toBe(country)
    expect(row.organizationRole).toBe('mission')
    expect(row.note).toContain('absent')
    expect(row.sources.some(({ url }) => url.startsWith('https://unstats.un.org/'))).toBe(true)
    expect(publicRow({ owner }).country).toBeNull()
    expect(publicRow({ owner, name, category: 'Unknown' }).country).toBeNull()
    expect(publicRow({ owner: null, name }).country).toBeNull()
  })

  it.each([
    ['JOR', 'JY1SAT', 'Jordan'],
    ['KWT', 'KUWAITSAT-1', 'Kuwait'],
    ['SVK', 'GRBBETA', 'Slovakia'],
  ])(
    'keeps the %s source label stable across mixed missions in either order',
    (owner, name, country) => {
      const known = sample({ owner, name })
      const other = sample({ owner, id: '900000002' })
      const codeGroup = { by: 'owner' as const, id: owner }
      const countryGroup = { by: 'country' as const, id: owner }
      const raw = { id: owner, name: `Unlisted code · ${owner}`, kind: 'unknown' }
      for (const entries of [
        [known, other],
        [other, known],
      ]) {
        for (const kind of ['import', 'public'] as const) {
          const index = attributionIndex(entries, kind)
          expect(index.map((row) => row.owner)).toEqual([raw, raw])
          expect(associationName(index, codeGroup)).toBe(raw.name)
          expect(associationName(index, countryGroup)).toBe(country)
          expect(index.every((row) => isAssociated(row, codeGroup))).toBe(true)
          expect(entries.filter((_, i) => isAssociated(index[i], countryGroup))).toEqual([known])
          expect(index[entries.indexOf(other)].organization).toBeNull()
          if (kind === 'import') expect(index.every((row) => row.evidence === 'unverified')).toBe(true)
        }
      }
    },
  )

  it('requires compatible identity fields for the historic station, even when names match', () => {
    const iss = historicalISS()
    const station = attribution(iss, 'historical')
    expect(station.evidence).toBe('identity')
    expect(station.country).toBeNull()
    expect(station.organization?.kind).toBe('joint')
    expect(station.organization?.id).toBe('iss')
    expect(publicRow({ ...iss, designator: '1998-067B' }).organization).toBeNull()
    expect(publicRow({ ...iss, id: '900000001' }).organization).toBeNull()
    expect(publicRow({ ...iss, category: 'Debris' }).organization).toBeNull()
  })

  it('never joins synthetic rows to a matching public NORAD id, name or source code', () => {
    for (const kind of ['demo', 'benchmark'] as const) {
      for (const entry of [historicalISS(), sample({ name: 'STARLINK-987654' })]) {
        const row = attribution(entry, kind)
        expect(row).toMatchObject({
          evidence: 'synthetic',
          organization: null,
          country: null,
          organizationRole: null,
          fragmentParent: null,
          sources: [],
        })
        if (row.owner) expect(row.owner.kind).toBe('synthetic')
      }
    }
  })

  it('identifies Tiangong only for compatible Tianhe records', () => {
    const core = sample({
      id: '48274',
      name: 'CSS (TIANHE)',
      designator: '2021-035A',
      owner: 'PRC',
    })
    expect(publicRow(core)).toMatchObject({
      evidence: 'identity',
      organization: { id: 'cmsa', kind: 'agency' },
      country: { name: 'China' },
    })
    expect(publicRow({ ...core, name: 'CSS (TIANHE-1)' }).organization?.id).toBe('cmsa')
    expect(attribution(core, 'demo').organization).toBeNull()
    expect(publicRow({ ...core, category: 'Debris' }).organization).toBeNull()
    expect(publicRow({ ...core, owner: 'US' }).organization).toBeNull()
    expect(publicRow({ ...core, designator: '2021-035B' }).organization).toBeNull()
    expect(publicRow({ ...core, id: '100012' }).organization).toBeNull()
  })

  it('keeps an observatory partnership distinct from a US source code', () => {
    const row = publicRow({ name: 'HST', id: '20580', designator: '1990-037B' })
    expect(row.country?.id).toBe('US')
    expect(row.organization?.kind).toBe('joint')
    expect(row.evidence).toBe('identity')
    expect(publicRow({ name: 'HST' }).organization).toBeNull()
  })
})

describe('mission and vehicle evidence', () => {
  it.each([
    ['STARLINK-987654 [DTC]', 'US', 'spacex'],
    ['KUIPER-987654', 'US', 'amazon'],
    ['FLOCK 99A-987', 'US', 'planet'],
    ['LEMUR-2-TEST', 'GER', 'spire'],
    ['ICEYE-X999', 'UAE', 'iceye'],
    ['HULIANWANG DIGUI-999', 'PRC', 'china-satnet'],
    ['QIANFAN-987654', 'PRC', 'spacesail'],
    ['IRIDIUM 987654', 'US', 'iridium'],
    ['NAVSTAR 99 (USA 9999)', 'US', 'ussf'],
    ['TDRS 99', 'US', 'nasa'],
    ['GSAT-99', 'IND', 'isro'],
    ['GSAT9999 (GALILEO 999)', 'ESA', 'esa'],
    ['GOES 99', 'US', 'noaa'],
    ['RASSVET-9 99', 'CIS', 'bureau-1440'],
    ['COSMOS 9999 [GLONASS-K]', 'CIS', 'reshetnev'],
    ['BEIDOU-3 IGSO-99', 'PRC', 'csno'],
    ['AETHER-99', 'CA', 'kepler'],
    ['SITRO-AIS 999', 'CIS', 'sputnix'],
    ['QPS-SAR-99', 'JPN', 'iqps'],
    ['KINEIS-99', 'FR', 'kineis'],
    ['JILIN-01 GAOFEN 09D', 'PRC', 'chang-guang'],
    ['TEVEL2-99', 'ISRA', 'isa'],
    ['FENGYUN 3Z', 'PRC', 'nsmc'],
    ['FORMOSAT 7-99', 'ROC', 'formosat-7'],
    ['CARTOSAT-9Z', 'IND', 'isro'],
    ['LANDSAT 8', 'US', 'landsat'],
    ['ICEYE-X900', 'FIN', 'iceye'],
    ['SUPERVIEW NEO-2 999', 'PRC', 'siwei'],
    ['SAUDISAT 1C', 'SAUD', 'kacst'],
    ['TURKSAT 99A', 'TURK', 'turksat'],
    ['JCSAT-99B', 'JPN', 'jsat'],
    ['AEROCUBE 99Z', 'US', 'aerospace'],
    ['HERMES-4', 'IT', 'hermes'],
    ['CYGFM07', 'US', 'nasa'],
    ['KOREASAT 6A', 'SKOR', 'kt-sat'],
    ['AEHF-99 (USA 999)', 'US', 'ussf'],
    ['UMBRA-999', 'US', 'umbra'],
  ])('associates the %s family with named evidence', (name, owner, organization) => {
    const row = publicRow({ name, owner })
    expect(row.organization?.id).toBe(organization)
    expect(row.sources.length).toBeGreaterThan(0)
    for (const source of row.sources) expect(new URL(source.url).protocol).toBe('https:')
  })

  it('rejects placeholders, generic labels, substring matches and source or category conflicts', () => {
    for (const fields of [
      { name: 'STARLINK-987654', owner: 'PRC' },
      { name: 'STARLINK-987654', category: 'Unknown' },
      { name: 'STARLINK-987654', category: 'Rocket body' },
      { name: 'STARLINK-987654', category: 'Debris' },
      { name: 'STARLINK-987654 DEB' },
      { name: 'FAKE STARLINK-987654' },
      { name: 'TRANSPORTER-99 OBJECT C' },
      { name: 'QIANFAN 99 OBJECT D', owner: 'PRC' },
      { name: 'HULIANWANG JISHU SHIYAN 99A', owner: 'PRC' },
      { name: 'USA 99999' },
      { name: 'COSMOS 9999', owner: 'CIS' },
      { name: 'HERMES-01', owner: 'IT' },
      { name: 'SUPERVIEW-1 99', owner: 'PRC' },
      { name: 'KOREASAT 999', owner: 'SKOR' },
      { name: 'LEMUR-2 DEB' },
      { name: 'JILIN GAOFEN OBJECT A', owner: 'PRC' },
      { name: 'FALCON 9 R/B' },
      { name: 'GSAT9999 (GALILEO 999)', owner: 'IND' },
    ] as const) {
      expect(publicRow(fields).organization).toBeNull()
    }
  })

  it('ties Iridium fragments to the named parent only when the launch agrees', () => {
    const fragment = sample({ category: 'Debris', name: 'IRIDIUM 33 DEB', designator: '1997-051ZZZ' })
    const row = publicRow(fragment)
    expect(row.evidence).toBe('lineage')
    expect(row.organizationRole).toBe('parent')
    expect(row.organization?.id).toBe('iridium')
    expect(row.fragmentParent).toEqual({ id: '24946', name: 'Iridium 33', kind: 'spacecraft' })
    expect(row.lineage).toContain('Iridium 33')
    expect(row.note).toContain('10 February 2009')
    expect(row.sources[0].label).toContain('NASA')
    for (const mismatch of [
      { name: 'IRIDIUM 34 DEB' },
      { id: '24946' },
      { id: '22675' },
      { owner: 'CIS' },
      { designator: '1997-051C' },
      { designator: '1997-052A' },
      { designator: '1997-051' },
      { designator: null },
      { category: 'Payload' },
    ] as const) {
      expect(publicRow({ ...fragment, ...mismatch })).toMatchObject({
        lineage: null,
        fragmentParent: null,
      })
    }
    const imported = attribution({ ...fragment, owner: null }, 'import')
    expect(imported.lineage).toBe(row.lineage)
    expect(imported.fragmentParent).toEqual(row.fragmentParent)
    expect(imported.country).toBeNull()
    expect(imported.evidence).toBe('unverified')
  })

  it.each([
    ['COSMOS 2251 DEB', '1993-036ZZZ', 'CIS', 'Cosmos 2251', '22675'],
    ['KOSMOS 2251 DEBRIS', '1993-036ZZ', 'CIS', 'Cosmos 2251', '22675'],
    ['COSMOS 1408 DEB', '1982-092ZZZ', 'CIS', 'Cosmos 1408', '13552'],
    ['FENGYUN 1C DEB', '1999-025ZZZ', 'PRC', 'Fengyun 1C', '25730'],
    ['FENGYUN-1C DEBRIS', '1999-025ZZ', 'PRC', 'Fengyun 1C', '25730'],
    [' fy-1c deb ', '1999-025z', 'PRC', 'Fengyun 1C', '25730'],
    ['FY1C DEB', '1999-025ZZ', 'PRC', 'Fengyun 1C', '25730'],
  ])(
    'preserves the parent without inventing its operating agency for %s',
    (name, designator, owner, parent, id) => {
      const row = publicRow({ category: 'Debris', name, designator, owner })
      expect(row.fragmentParent).toEqual({ id, name: parent, kind: 'spacecraft' })
      expect(row.country?.id).toBe(owner)
      expect(row.lineage?.startsWith(parent)).toBe(true)
      expect(row.organization).toBeNull()
      expect(row.organizationRole).toBeNull()
    },
  )

  it('keeps the two collision parents separate even when a source code is missing', () => {
    const rows = [
      sample({ category: 'Debris', name: 'IRIDIUM 33 DEB', designator: '1997-051ZZZ' }),
      sample({
        id: '900000002',
        category: 'Debris',
        name: 'COSMOS 2251 DEB',
        designator: '1993-036ZZZ',
        owner: null,
      }),
    ]
    const index = attributionIndex(rows, 'public')
    expect(index.map((row) => row.fragmentParent?.id)).toEqual(['24946', '22675'])
    expect(index[1]).toMatchObject({ country: null, owner: null, organization: null })
    expect(index[1].sources[0].label).toContain('NASA')
    const local = attributionIndex(rows, 'import')
    expect(local[1].fragmentParent).toEqual(index[1].fragmentParent)
    expect(local[1].evidence).toBe('unverified')
    expect(local[1].note).toContain('local import')
    for (const kind of ['demo', 'benchmark'] as const) {
      for (const row of attributionIndex(rows, kind)) {
        expect(row).toMatchObject({ fragmentParent: null, lineage: null, sources: [] })
      }
    }
  })

  it('matches a documented parent without manufacturing a missing country or organization', () => {
    for (const owner of [null, '', 'TBD', 'UNK']) {
      const row = publicRow({ name: 'FY-1C DEB', category: 'Debris', designator: '1999-025ZZ', owner })
      expect(row).toMatchObject({
        fragmentParent: { id: '25730', name: 'Fengyun 1C' },
        country: null,
        owner: null,
        organization: null,
        organizationRole: null,
        evidence: 'lineage',
      })
    }
  })

  it('rejects similar names, conflict with the launch or source, and parent records', () => {
    const cosmos = sample({
      category: 'Debris',
      name: 'COSMOS 2251 DEB',
      designator: '1993-036ZZZ',
      owner: 'CIS',
    })
    const fengyun = sample({
      category: 'Debris',
      name: 'FENGYUN 1C DEB',
      designator: '1999-025ZZZ',
      owner: 'PRC',
    })
    for (const candidate of [
      { ...cosmos, name: 'COSMOS 2251' },
      { ...cosmos, name: 'COSMOS 2251 DEB TEST' },
      { ...cosmos, name: 'COSMOS 22510 DEB' },
      { ...cosmos, name: 'COSMOS 1408 DEB' },
      { ...cosmos, id: '22675' },
      { ...cosmos, designator: '1993-036A' },
      { ...cosmos, designator: '1997-051ZZ' },
      { ...cosmos, owner: 'US' },
      { ...fengyun, name: 'FENGYUN 1D DEB' },
      { ...fengyun, name: 'FENGYUN 1C R/B DEB' },
      { ...fengyun, name: 'FY-1C DEBRIS TEST' },
      { ...fengyun, id: '25730' },
      { ...fengyun, designator: '1999-025A' },
      { ...fengyun, designator: '1999-025Z2' },
      { ...fengyun, designator: '1999-025' },
      { ...fengyun, designator: null },
      { ...fengyun, owner: 'CIS' },
      { ...fengyun, category: 'Unknown' },
      { ...fengyun, category: 'Payload' },
      { ...fengyun, category: 'Rocket body' },
    ] as const) {
      expect(publicRow(candidate)).toMatchObject({ fragmentParent: null, lineage: null })
    }
    expect(publicRow({ name: 'IRIDIUM 33' }).fragmentParent).toBeNull()
  })

  it.each([
    ['MINOTAUR 4 R/B', 'US', 'northrop-grumman'],
    ['FREGAT R/B', 'CIS', 'lavochkin'],
    ['FALCON 9 R/B', 'US', 'spacex'],
  ])('identifies the %s vehicle company separately from payloads', (name, owner, organization) => {
    const row = publicRow({ name, owner, category: 'Rocket body' })
    expect(row.organization?.id).toBe(organization)
    expect(row.organizationRole).toBe('vehicle')
    expect(row.fragmentParent).toBeNull()
    expect(publicRow({ name, owner: 'PRC', category: 'Rocket body' }).lineage).toBeNull()
  })

  it('keeps index alignment and shares constellation results without leaking between source kinds', () => {
    const records = [sample({ name: 'STARLINK-987654' }), sample(), sample({ name: 'STARLINK-987655' })]
    const index = attributionIndex(records, 'public')
    expect(index[0]).toBe(index[2])
    expect(index[1].organization).toBeNull()
    expect(attributionIndex(records, 'public')).toBe(index)
    expect(attributionIndex(records, 'demo')[0].evidence).toBe('synthetic')
    const scale = attributionIndex(records, 'benchmark')
    expect(scale[0]).toBe(scale[2])
    expect(scale[0].owner?.id).not.toBe(index[0].owner?.id)
    expect(attributionIndex(records, 'import')[0].evidence).toBe('unverified')
    expect(attributionIndex([...records], 'public')).not.toBe(index)
    expect(index[0].evidence).toBe('family')
  })
})

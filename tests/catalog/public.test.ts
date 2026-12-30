import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createProvider } from '../../server/providers'
import { endpoints, publicGroups, type RequestKey } from '../../server/providers/data'
import { parseBulk } from '../../server/providers/expanded'
import { satTrackEndpoint } from '../../server/providers/sattrack'
import { attribution } from '../../src/attribution'
import { validatePublicBytes, validateSnapshot } from '../../src/catalog'
import { operationOf } from '../../src/catalog/operations'
import { searchIndex, searchMatches } from '../../src/controls/search'

const temp: string[] = []
afterEach(async () => {
  for (const dir of temp.splice(0)) await rm(dir, { recursive: true, force: true })
})

const hour = 3600_000
const epoch = Date.UTC(2026, 0, 3)
const source = readFileSync('tests/fixtures/tiny.csv', 'utf8').trim().split(/\r?\n/)
const csv = (...ids: number[]) =>
  [
    source[0],
    ...ids.map((id) =>
      source[1].replace('900000001', String(id)).replace('LEO to GEO, TEST', `TEST ${id}`),
    ),
    '',
  ].join('\n')
const meta = [
  'OBJECT_NAME,OBJECT_ID,NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,DECAY_DATE,ORBIT_CENTER,ORBIT_TYPE',
  'TEST 1,2026-001A,1,PAY,+,US,2026-01-01,,EA,ORB',
  'TEST 2,2026-001B,2,PAY,-,UK,2026-01-01,,EA,ORB',
  'TEST 3,2026-001C,3,R/B,-,US,2026-01-01,,EA,ORB',
  'TEST 4,2026-001D,4,DEB,,US,2026-01-01,,EA,ORB',
  'TEST 5,2026-001E,5,PAY,?,UNK,2026-01-01,,EA,ORB',
  'TEST 6,2026-001F,6,PAY,D,US,2026-01-01,2026-01-02,EA,ORB',
  'TEST 7,2026-001G,7,R/B,,US,2026-01-01,,EA,ORB',
  'TEST 8,2026-001H,8,PAY,+,US,2026-01-01,,MO,ORB',
  'TEST 9,2026-001J,9,DEB,,US,2026-01-01,2026-01-02,EA,ORB',
  '',
].join('\n')
const sample = (id: number) => ({
  satcat_id: id,
  object_id: '2026-001A',
  object_name: `TRACK ${id}`,
  object_type: 'PAYLOAD',
  epoch: '2026-01-02T23:00:00.123456',
  mean_motion: 15.02,
  eccentricity: 0.001,
  inclination: 53.1,
  ra_of_asc_node: 45.2,
  arg_of_pericenter: 4.2,
  mean_anomaly: 72,
  ephemeris_type: 0,
  classification_type: 'U',
  element_set_no: 11,
  rev_at_epoch: 21,
  bstar: 0.00001,
  mean_motion_dot: 0.0000002,
  mean_motion_ddot: 0,
  operational_status: 'Inactive',
})
const release = (t = epoch) => ({
  dataset: 'objects',
  key: 'satcat_id',
  generated_at: new Date(t).toISOString(),
  run_id: 'run_2026-01-03T000000Z',
  schema: 6,
  count: 5,
  records: [
    sample(1),
    sample(2),
    { ...sample(3), epoch: '2026-01-03T00:02:00.123456' },
    sample(5),
    sample(6),
  ],
})
const stamp = (t: number) => `${new Date(t).toISOString().slice(0, 19).replace('T', ' ')} UTC`
async function setup() {
  const cacheDir = await mkdtemp(join(tmpdir(), 'leo-to-geo-world-'))
  temp.push(cacheDir)
  const clock = { t: epoch }
  const calls: string[] = []
  const list: RequestInit[] = []
  const replies: Record<RequestKey | 'bulk', () => Response> = {
    gp: () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }]),
    satcat: () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }]),
    'gp-active': () => new Response(csv(1)),
    'gp-analyst': () => new Response(csv(100001)),
    'gp-rocket-bodies': () => new Response(csv(3, 4)),
    'gp-debris': () => new Response(csv(4)),
    'gp-cosmos': () => new Response(csv(1)),
    'gp-westford': () => new Response(csv(1)),
    'gp-vela': () => new Response(csv(1)),
    'satcat-full': () => new Response(meta),
    'gp-iridium-33-debris': () => new Response(csv(2)),
    'gp-cosmos-2251-debris': () => new Response(csv(3)),
    'gp-fengyun-1c-debris': () => new Response(csv(4)),
    'satcat-active': () => new Response(meta),
    'satcat-iridium-33-debris': () => new Response(meta),
    'satcat-cosmos-2251-debris': () => new Response(meta),
    'satcat-fengyun-1c-debris': () => new Response(meta),
    bulk: () => Response.json(release(clock.t), { headers: { ETag: '"run"' } }),
  }
  const request: typeof fetch = async (url, init) => {
    const key =
      url === satTrackEndpoint
        ? 'bulk'
        : (Object.entries(endpoints).find(([, v]) => v === url)?.[0] as RequestKey)
    if (!key) throw Error('Unexpected network address')
    calls.push(key)
    list.push(init ?? {})
    return replies[key]()
  }
  const provider = (catalog: 'groups' | 'public' = 'public') =>
    createProvider({
      cacheDir,
      catalog,
      debris: true,
      satcat: true,
      test: { fetch: request, now: () => clock.t, minimumRows: 1 },
    })
  const ledger = async () => JSON.parse(await readFile(join(cacheDir, 'updates.json'), 'utf8'))
  async function current() {
    const p = provider(),
      m = await p.manifest()
    if (!m) throw Error(await p.status())
    const bytes = await p.read(m.id)
    if (!bytes) throw Error('Lost publication')
    return validatePublicBytes(bytes, m.id)
  }
  return { provider, ledger, current, clock, replies, list, calls, cacheDir }
}

describe('public GP and complete SATCAT', () => {
  it('validates parent evidence against this edition and limits it to public data', async () => {
    const { provider, current } = await setup()
    await provider().check()
    const snapshot = await current()
    const coverage = snapshot.manifest.catalog
    const stage = snapshot.records.find((r) => r.id === '3')
    const child = snapshot.records.find((r) => r.id === '4')
    if (!stage || !child || !coverage) throw Error('Missing stage or debris fixture')
    coverage.gcatEdition = '2026-12-29'
    stage.designator = stage.omm.OBJECT_ID = '2026-001C'
    child.designator = child.omm.OBJECT_ID = '2026-001D'
    const evidence = { kind: 'stage' as const, id: '3', name: 'Demo stage', designator: '2026-001C' }
    child.evidence = evidence
    expect(validateSnapshot(snapshot).records.find((r) => r.id === '4')?.evidence).toEqual(evidence)
    expect(attribution(child, 'public')).toMatchObject({
      organization: null,
      fragmentParent: { kind: 'stage', id: '3', name: 'Demo stage' },
    })
    expect(attribution(child, 'import').fragmentParent).toBeNull()
    expect(attribution(child, 'demo').fragmentParent).toBeNull()
    child.evidence = { kind: 'uncertain' }
    expect(attribution(child, 'public').fragmentParent).toBeNull()
    expect(validateSnapshot(snapshot).records.find((r) => r.id === '4')?.evidence).toEqual({
      kind: 'uncertain',
    })
    for (const patch of [
      { id: '4' },
      { id: '999' },
      { name: '' },
      { kind: 'spacecraft' as const },
      { designator: '2026-002C' },
      { extra: 'untrusted' },
    ]) {
      child.evidence = { ...evidence, ...patch }
      expect(() => validateSnapshot(snapshot)).toThrow(/evidence/)
    }
    child.evidence = evidence
    stage.owner = 'PRC'
    expect(() => validateSnapshot(snapshot)).toThrow(/evidence/)
    stage.owner = 'US'
    stage.designator = stage.omm.OBJECT_ID = evidence.designator = '2026-002C'
    expect(() => validateSnapshot(snapshot)).toThrow(/evidence/)
    stage.designator = stage.omm.OBJECT_ID = evidence.designator = '2026-001C'
    delete coverage.gcatEdition
    expect(() => validateSnapshot(snapshot)).toThrow(/evidence/)
  })
  it('unifies overlapping batches and keeps unplaced, decayed and non-Earth entries out of the orbit model', async () => {
    const { provider, current, calls, list } = await setup()
    await provider().check()
    const result = await current()
    expect(calls).toEqual([
      'bulk',
      'gp',
      'gp-active',
      'gp-analyst',
      'gp-rocket-bodies',
      'gp-debris',
      'gp-cosmos',
      'gp-westford',
      'gp-vela',
      'satcat',
      'satcat-full',
    ])
    expect(
      list.every(
        (x) =>
          x.redirect === 'manual' && new Headers(x.headers).get('accept-encoding')?.includes('gzip'),
      ),
    ).toBe(true)
    expect(result.manifest).toMatchObject({
      valid: 6,
      rejected: 0,
      catalog: {
        merged: 6,
        retired: 1,
        satcatRows: 9,
        unplaced: 1,
        other: 1,
        decayed: 2,
        satTrack: { rows: 5 },
      },
    })
    const item = (id: string) => result.records.find((e) => e.id === id)
    expect(item('1')).toMatchObject({ category: 'Payload', ops: '+', elementSource: 'celestrak' })
    expect(item('2')).toMatchObject({
      category: 'Payload',
      ops: '-',
      owner: 'UK',
      elementSource: 'spacetrack',
    })
    expect(item('3')).toMatchObject({ category: 'Rocket body', elementSource: 'spacetrack' })
    expect(item('4')).toMatchObject({ category: 'Debris', groups: ['rocket-bodies', 'debris'] })
    const unknown = item('5')
    if (!unknown) throw Error('Missing payload')
    expect(operationOf(unknown)).toBe('unknown')
    expect(item('100001')?.category).toBe('Unknown')
    expect(item('6')).toBeUndefined()
    expect(result.directory?.map((r) => [r.id, r.state])).toEqual([
      ['6', 'decayed'],
      ['7', 'unplaced'],
      ['8', 'other'],
      ['9', 'decayed'],
    ])
    const broken = structuredClone(result)
    if (!broken.directory) throw Error('Missing directory')
    broken.directory[0].id = '1'
    expect(() => validateSnapshot(broken)).toThrow()
    const injected = structuredClone(result)
    if (!injected.directory) throw Error('Missing directory')
    Object.assign(injected.directory[0], { epoch: epoch })
    expect(() => validateSnapshot(injected)).toThrow('Invalid catalog listing')
    const incomplete = structuredClone(result)
    incomplete.directory?.pop()
    expect(() => validateSnapshot(incomplete)).toThrow()
    expect(() =>
      validateSnapshot({ ...result, records: result.records.map((e) => ({ ...e, ops: '!' })) }),
    ).toThrow()
  })
  it('adds names missed by DEB without guessing the object type from a query', async () => {
    const { provider, current, replies } = await setup()
    replies['gp-westford'] = () => new Response(csv(7, 10).replace('TEST 10', 'WESTFORD NEEDLES'))
    replies['satcat-full'] = () =>
      new Response(`${meta}WESTFORD NEEDLES,2026-001K,10,DEB,,US,2026-01-01,,EA,ORB\n`)
    await provider().check()
    const { records, manifest, directory } = await current()
    expect(manifest.coverage).toContain('Cosmos, Westford, Vela')
    expect(records.find((r) => r.id === '7')?.category).toBe('Rocket body')
    expect(records.find((r) => r.id === '10')).toMatchObject({
      name: 'WESTFORD NEEDLES',
      category: 'Debris',
      groups: ['westford'],
    })
    expect(directory?.some((r) => r.id === '7')).toBe(false)
  })
  it('reuses a warm snapshot, honors the six-hour ETag check and preserves the actual download date', async () => {
    const { clock, provider, calls, current, list, replies } = await setup()
    const first = replies.bulk
    replies.bulk = () => (clock.t === epoch ? first() : new Response(null, { status: 304 }))
    await provider().check()
    calls.length = 0
    await provider().check()
    expect(calls).toEqual([])
    clock.t += 2 * hour
    await provider().check()
    expect(calls).toEqual([
      'gp',
      'gp-active',
      'gp-analyst',
      'gp-rocket-bodies',
      'gp-debris',
      'gp-cosmos',
      'gp-westford',
      'gp-vela',
    ])
    calls.length = 0
    list.length = 0
    clock.t += 4 * hour
    await provider().check()
    expect(new Headers(list[0].headers).get('if-none-match')).toBe('"run"')
    expect((await current()).manifest.catalog?.satTrack?.fetched).toBe(epoch)
  })
  it('keeps the last valid bulk export after a temporary stop, with Retry-After and no repeated sends on boot', async () => {
    const { clock, provider, calls, current, replies, ledger } = await setup()
    await provider().check()
    clock.t += 6 * hour
    replies.bulk = () =>
      new Response('denied', { status: 503, headers: { 'Retry-After': String(8 * 3600) } })
    await provider().check()
    expect((await ledger()).bulk.sattrack.due).toBe(clock.t + 8 * hour)
    expect(await provider().status()).toContain('503')
    calls.length = 0
    await provider().check()
    clock.t += 6 * hour
    await provider().check()
    expect(calls).not.toContain('bulk')
    expect((await current()).manifest.catalog?.satTrack?.fetched).toBe(epoch)
  })
  it('upgrades a warm previous release across a GP window and only obtains missing data', async () => {
    const { clock, provider, calls, current, replies, ledger } = await setup()
    replies.gp = () =>
      Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(epoch - 1.5 * hour) }])
    await provider('groups').check()
    const legacy = await ledger()
    calls.length = 0
    clock.t += hour
    expect(await provider().check()).toBe(epoch + 2 * hour)
    expect(calls.splice(0)).toEqual(['bulk', 'satcat-full'])
    expect((await current()).manifest.catalog?.satTrack?.rows).toBe(5)
    for (const group of publicGroups)
      expect((await ledger()).attempts[`gp-${group}`]).toEqual(legacy.attempts[`gp-${group}`])
    clock.t += hour
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    await provider().check()
    expect(calls).toEqual([
      'gp',
      'gp-active',
      'gp-analyst',
      'gp-rocket-bodies',
      'gp-debris',
      'gp-cosmos',
      'gp-westford',
      'gp-vela',
    ])
  })
  it('waits for a fresh GP directory before expanding a warm cache without SatTrack', async () => {
    const { clock, provider, calls, current, replies, ledger } = await setup()
    replies.gp = () =>
      Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(epoch - 1.5 * hour) }])
    await provider('groups').check()
    const legacy = await current()
    calls.length = 0
    clock.t += hour
    replies.bulk = () => new Response(null, { status: 503 })
    replies['gp-westford'] = () => new Response(csv(7))
    expect(await provider().check()).toBe(epoch + 2 * hour)
    expect(calls.filter((key) => key.startsWith('gp'))).toEqual([])
    expect(calls.filter((key) => key === 'bulk')).toHaveLength(1)
    expect((await current()).manifest.id).toBe(legacy.manifest.id)
    expect((await ledger()).attempts['gp-analyst']).toBeUndefined()
    calls.length = 0
    await provider().check()
    expect(calls).toEqual([])
    clock.t += hour
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    await provider().check()
    expect(calls.filter((key) => key.startsWith('gp'))).toEqual([
      'gp',
      'gp-active',
      'gp-analyst',
      'gp-rocket-bodies',
      'gp-debris',
      'gp-cosmos',
      'gp-westford',
      'gp-vela',
    ])
    expect(calls).not.toContain('bulk')
    const expanded = await current()
    expect(expanded.manifest.catalog?.satcatRows).toBe(9)
    expect(expanded.manifest.catalog?.satTrack).toBeUndefined()
  })
  it('keeps new GP groups deferred through an earlier SATCAT wake after upgrading', async () => {
    const { clock, provider, calls, current, replies, ledger } = await setup()
    await provider('groups').check()
    clock.t += 10.5 * hour
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(epoch + 9 * hour) }])
    await provider('groups').check()
    clock.t += hour
    calls.length = 0
    expect(await provider().check()).toBe(epoch + 12 * hour)
    expect(calls.splice(0)).toEqual(['bulk', 'satcat-full'])
    const mixed = await current()
    clock.t += hour / 2
    expect(await provider().check()).toBe(epoch + 12.5 * hour)
    expect(calls.splice(0)).toEqual(['satcat'])
    expect((await current()).manifest.id).toBe(mixed.manifest.id)
    expect((await ledger()).attempts['gp-westford']).toBeUndefined()
    clock.t += hour / 2
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    await provider().check()
    expect(calls).toEqual([
      'gp',
      'gp-active',
      'gp-analyst',
      'gp-rocket-bodies',
      'gp-debris',
      'gp-cosmos',
      'gp-westford',
      'gp-vela',
    ])
    expect((await ledger()).attempts['gp-westford'].updated).toBe(clock.t)
  })
  it('waits on a failed upgrade group when a later group has no prior attempt', async () => {
    const { clock, provider, calls, current, replies, ledger } = await setup()
    replies.gp = () =>
      Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(epoch - 1.875 * hour) }])
    await provider('groups').check()
    const legacy = await current()
    replies['gp-westford'] = () => new Response(null, { status: 503 })
    await provider().check()
    expect((await ledger()).pause.key).toBe('gp-westford')
    expect((await ledger()).attempts['gp-vela']).toBeUndefined()
    clock.t += hour / 4
    calls.length = 0
    await provider().resume()
    expect(await provider().check()).toBe(epoch + 2 * hour)
    expect(calls).toEqual([])
    expect((await current()).manifest.id).toBe(legacy.manifest.id)
    expect(await provider().status()).toContain('Waiting')
    clock.t = epoch + 2 * hour
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    replies['gp-westford'] = () => new Response(csv(7))
    await provider().check()
    expect(calls.filter((k) => k === 'gp-westford' || k === 'gp-vela')).toEqual([
      'gp-westford',
      'gp-vela',
    ])
    expect((await current()).records.find((r) => r.id === '7')?.groups).toEqual(['westford'])
  })
  it('stops all CelesTrak requests after a non-200 and retains the verified catalog', async () => {
    const { clock, provider, calls, current, replies } = await setup()
    await provider().check()
    const id = (await current()).manifest.id
    calls.length = 0
    clock.t += 2 * hour
    replies['gp-rocket-bodies'] = () => new Response('blocked', { status: 503 })
    await provider().check()
    expect(calls.splice(0)).toEqual(['gp', 'gp-active', 'gp-analyst', 'gp-rocket-bodies'])
    expect((await current()).manifest.id).toBe(id)
    expect(await provider().status()).toContain('503')
    clock.t += 24 * hour
    await provider().check()
    expect(calls).toEqual([])
  })
  it('preserves the full catalog when one family failed on an aging directory marker', async () => {
    const { provider, current, replies, clock, calls, ledger } = await setup()
    replies['gp-westford'] = () => new Response(csv(7))
    await provider().check()
    const original = (await current()).manifest.id
    const stop = epoch + 2 * hour
    clock.t = stop
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(epoch + hour / 4) }])
    replies['gp-westford'] = () => new Response('unavailable', { status: 503 })
    await provider().check()
    expect((await ledger()).pause.key).toBe('gp-westford')
    clock.t += hour / 4
    calls.length = 0
    await provider().resume()
    expect(await provider().check()).toBe(stop + 2 * hour)
    expect(calls).toEqual([])
    expect(await provider().status()).toMatch(/Waiting for the next CelesTrak/)
    expect((await current()).manifest.id).toBe(original)
    clock.t = stop + 2 * hour
    replies.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    replies['gp-westford'] = () => new Response(csv(7))
    await provider().check()
    expect(calls.filter((k) => k === 'gp-westford')).toHaveLength(1)
    expect((await current()).records.find((r) => r.id === '7')?.groups).toEqual(['westford'])
    expect((await current()).manifest.id).not.toBe(original)
  })
  it.each(['missing', 'damaged'])(
    'publishes surviving data after a mid-batch stop if the only saved snapshot is %s',
    async (loss) => {
      const { provider, current, replies, clock, calls, ledger, cacheDir } = await setup()
      await provider().check()
      const original = (await current()).manifest
      const path = join(cacheDir, `${original.id}.json`)
      if (loss === 'missing') await rm(path)
      else {
        const bytes = await readFile(path)
        bytes[bytes.length - 3] ^= 1
        await writeFile(path, bytes)
      }
      expect(await provider().manifest()).toBeNull()
      calls.length = 0
      clock.t += 2 * hour
      replies['gp-westford'] = () => new Response(null, { status: 503 })
      await provider().check()
      expect(calls.splice(0)).toEqual([
        'gp',
        'gp-active',
        'gp-analyst',
        'gp-rocket-bodies',
        'gp-debris',
        'gp-cosmos',
        'gp-westford',
      ])
      const recovered = await current()
      expect(recovered.manifest.id).not.toBe(original.id)
      expect(recovered.manifest.catalog?.satTrack?.fetched).toBe(epoch)
      expect(recovered.manifest.metadataTime).toBe(epoch)
      expect(recovered.manifest.metadataUpdated).toBe(epoch)
      expect(recovered.records.some((r) => r.id === '6')).toBe(false)
      expect(recovered.directory?.find((r) => r.id === '6')?.state).toBe('decayed')
      expect(recovered.records.find((r) => r.id === '2')?.elementSource).toBe('spacetrack')
      expect(recovered.records.find((r) => r.id === '100001')?.elementSource).toBe('celestrak')
      expect(recovered.manifest.coverage).not.toMatch(/Westford|Vela/)
      expect((await ledger()).pause.key).toBe('gp-westford')
      clock.t += 24 * hour
      await provider().check()
      expect(calls).toEqual([])
      expect((await current()).manifest.id).toBe(recovered.manifest.id)
    },
  )
  it('falls back to verified elements alone if the saved metadata no longer matches its hash', async () => {
    const { provider, current, replies, clock, calls, ledger, cacheDir } = await setup()
    await provider().check()
    const before = await ledger()
    await rm(join(cacheDir, `${before.published[0].id}.json`))
    const prior = before.attempts['satcat-full']
    await writeFile(join(cacheDir, `${prior.hash}.data`), meta.replace('PAY,D,US', 'PAY,+,US'))
    calls.length = 0
    clock.t += 2 * hour
    replies.gp = () => new Response(null, { status: 503 })
    await provider().check()
    const recovered = await current()
    expect(recovered.manifest.source).toBe('SatTrack')
    expect(recovered.manifest.catalog?.satcatRows).toBe(0)
    expect(recovered.manifest.metadataTime).toBeUndefined()
    expect(recovered.records.every((r) => r.ops === undefined)).toBe(true)
    expect((await ledger()).attempts['satcat-full']).toEqual(prior)
    expect(calls).toEqual(['gp'])
    expect(await provider().status()).toContain('503')
  })
  it('keeps the intact predecessor when a refresh stops with a missing latest snapshot', async () => {
    const { provider, current, replies, clock, calls, ledger, cacheDir } = await setup()
    await provider().check()
    const first = await current()
    clock.t += 2 * hour
    await provider().check()
    const before = await ledger()
    await rm(join(cacheDir, `${before.published[0].id}.json`))
    clock.t += 2 * hour
    replies['gp-westford'] = () => new Response(null, { status: 503 })
    calls.length = 0
    await provider().check()
    expect(calls.at(-1)).toBe('gp-westford')
    expect((await ledger()).published).toEqual(before.published)
    expect(await current()).toEqual(first)
    expect(await provider().status()).toContain('503')
  })
  it('keeps a reduced first source functional when network coverage is incomplete', async () => {
    const { provider, current, replies, calls } = await setup()
    replies.gp = () => new Response(null, { status: 403 })
    await provider().check()
    const data = await current()
    expect(data.manifest.source).toBe('SatTrack')
    expect(data.manifest.valid).toBe(5)
    expect(calls).toEqual(['bulk', 'gp'])
    expect(data.records[0].ops).toBeUndefined()
  })
  it('accepts static CSV as a binary attachment, treats a padded D as historical, and floors fractional publication time', async () => {
    const { provider, current, list, replies, ledger } = await setup()
    replies['satcat-full'] = () =>
      new Response(meta.replace('PAY,D,US,2026-01-01,2026-01-02', 'PAY, d ,US,2026-01-01,'), {
        headers: { 'Content-Type': 'application/octet-stream' },
      })
    replies.bulk = () => Response.json({ ...release(), generated_at: '2026-01-03T00:00:00.123456Z' })
    await provider().check()
    expect(new Headers(list.at(-1)?.headers).get('accept')).toBe('*/*')
    expect((await ledger()).bulk.sattrack.published).toBe(epoch + 123)
    expect((await current()).directory?.find((e) => e.id === '6')?.state).toBe('decayed')
  })
  it('preserves verified expanded coverage and replaces missing SatTrack raw data without a stale ETag', async () => {
    const { provider, current, clock, ledger, cacheDir, calls, list } = await setup()
    await provider().check()
    const id = (await current()).manifest.id
    await rm(join(cacheDir, `${(await ledger()).bulk.sattrack.raw}.data`))
    clock.t += 2 * hour
    calls.length = 0
    await provider().check()
    expect(calls).not.toContain('bulk')
    expect((await current()).manifest.id).toBe(id)
    expect((await ledger()).bulk.sattrack.etag).toBeUndefined()
    clock.t += 4 * hour
    list.length = 0
    await provider().check()
    expect(new Headers(list[0]?.headers).has('if-none-match')).toBe(false)
    expect((await current()).manifest.id).not.toBe(id)
  })
  it('never retries a refused static file from the scheduler, even across boots or a manual resume for the same update', async () => {
    const { provider, current, replies, clock, calls } = await setup()
    replies['satcat-full'] = () => new Response(null, { status: 406 })
    await provider().check()
    const initial = (await current()).manifest
    expect(initial.catalog?.satcatRows).toBe(0)
    expect(await provider().status()).toContain('406')
    calls.length = 0
    clock.t += hour
    await provider().check()
    await provider().resume()
    await provider().check()
    expect(calls).toEqual([])
    replies['satcat-full'] = () => new Response(meta)
    clock.t += 12 * hour
    await provider().check()
    expect(calls.filter((k) => k === 'satcat-full')).toHaveLength(1)
    expect((await current()).manifest.catalog?.satcatRows).toBe(9)
  })
  it('does not downgrade to an earlier bulk run or a truncated directory and follows no redirects', async () => {
    const { provider, current, replies, clock, calls } = await setup()
    await provider().check()
    clock.t += 6 * hour
    replies.bulk = () => Response.json(release(epoch - hour))
    await provider().check()
    const last = (await current()).manifest
    expect(last.catalog?.satTrack?.published).toBe(epoch)
    expect(last.fetched).toBe(epoch)
    expect(await provider().status()).toContain('previous Space-Track')
    clock.t += 6 * hour
    calls.length = 0
    replies.bulk = () =>
      new Response(null, { status: 302, headers: { location: 'https://example.invalid' } })
    replies['satcat-full'] = () => new Response(meta.split('\n').slice(0, 3).join('\n'))
    await provider().check()
    expect(calls.filter((k) => k === 'bulk')).toHaveLength(1)
    expect(await provider().status()).toContain('satcat-full')
    expect((await current()).manifest.id).toBe(last.id)
  })
  it('retains a useful alternate name from matching bulk elements even if SATCAT agrees with GP', async () => {
    const { provider, current } = await setup()
    await provider().check()
    const snapshot = await current()
    expect(snapshot.records.find((r) => r.id === '1')).toMatchObject({
      name: 'TEST 1',
      alternateName: 'TRACK 1',
      elementSource: 'celestrak',
    })
    expect(snapshot.records.find((r) => r.id === '2')?.alternateName).toBeUndefined()
    const index = searchIndex(snapshot.records)
    expect(searchMatches(index, 'TRACK 1')[0]?.index).toBe(
      snapshot.records.findIndex((r) => r.id === '1'),
    )
  })
  it('finds alternate catalog names when both IDs agree and retains the winning epoch', async () => {
    const { provider, current, replies } = await setup()
    replies['satcat-full'] = () => new Response(meta.replace('TEST 3,2026-001C', 'STAGE R/B,2026-001A'))
    await provider().check()
    const { records } = await current()
    const i = records.findIndex((e) => e.id === '3')
    expect(records[i]).toMatchObject({
      name: 'STAGE R/B',
      alternateName: 'TRACK 3',
      omm: { EPOCH: '2026-01-03T00:02:00.123456' },
    })
    expect(records.find((e) => e.id === '2')?.alternateName).toBeUndefined()
    const index = searchIndex(records)
    for (const query of ['stage r/b', 'track 3', 'rack 3'])
      expect(searchMatches(index, query)[0]?.index).toBe(i)
  })
  it('rejects incomplete exports, duplicate IDs and non-SGP4 model fields without trusting inferred status', () => {
    const bytes = (v: unknown) => Buffer.from(JSON.stringify(v))
    const packet = release()
    expect(parseBulk(bytes(packet), 5).records[0].ops).toBeUndefined()
    expect(() => parseBulk(bytes({ ...packet, count: 9 }), 1)).toThrow()
    expect(() =>
      parseBulk(
        bytes({ ...packet, records: packet.records.map((r) => ({ ...r, time_system: 'TT' })) }),
        1,
      ),
    ).toThrow()
    expect(() =>
      parseBulk(bytes({ ...packet, records: packet.records.map(() => sample(4)) }), 1),
    ).toThrow()
  })
})

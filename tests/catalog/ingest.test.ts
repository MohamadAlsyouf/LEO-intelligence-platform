import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProvider } from '../../server/providers'
import { endpoints, rejectionNote, type RequestKey, updateMarker } from '../../server/providers/data'
import { validateManifest, validatePublicBytes, validateSnapshot } from '../../src/catalog'

const csv = readFileSync('tests/fixtures/tiny.csv', 'utf8')
const debris = csv.replace('900000001', '100000').replace('LEO to GEO, TEST', 'TEST DEB')
const cosmos = csv
  .replace('900000001', '100001')
  .replace('LEO to GEO, TEST', 'COSMOS 2251 DEB')
  .replace('2026-001A', '1993-036ZZZ')
const fengyun = csv
  .replace('900000001', '100002')
  .replace('LEO to GEO, TEST', 'FENGYUN 1C DEB')
  .replace('2026-001A', '1999-025ZZZ')
const satHeader = 'OBJECT_NAME,NORAD_CAT_ID,OWNER,OBJECT_TYPE,PERIOD,LAUNCH_SITE'
const expandedGroups = [
  'active',
  'iridium-33-debris',
  'cosmos-2251-debris',
  'fengyun-1c-debris',
] as const
const expandedCoverage = 'Active + IRIDIUM 33, COSMOS 2251 & FENGYUN 1C debris'
const gpRequests: RequestKey[] = [
  'gp',
  'gp-active',
  'gp-iridium-33-debris',
  'gp-cosmos-2251-debris',
  'gp-fengyun-1c-debris',
]
const metadataRequests: RequestKey[] = [
  'satcat',
  'satcat-active',
  'satcat-iridium-33-debris',
  'satcat-cosmos-2251-debris',
  'satcat-fengyun-1c-debris',
]
const hour = 3_600_000
const secret = 'LEO_TO_GEO_TEST_PRIVATE_CANARY_49256'
const temporary: string[] = []

function stamp(t: number) {
  return `${new Date(t).toISOString().slice(0, 19).replace('T', ' ')} UTC`
}

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  for (const dir of temporary.splice(0)) await rm(dir, { recursive: true, force: true })
})

const fakePid = process.pid === 4242 ? 4243 : 4242
async function abandon(dir: string, format: 'legacy' | 'directory' = 'legacy') {
  const path = join(dir, 'ingest.lock')
  if (format === 'legacy') await writeFile(path, String(fakePid))
  else {
    await mkdir(path)
    await writeFile(join(path, `${fakePid}.0e1328ee-b136-47d5-9fbf-911c3f694ed7`), '')
  }
  return vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
    if (pid === fakePid && signal === 0) throw Object.assign(new Error('Stopped'), { code: 'ESRCH' })
    return true
  })
}

async function setup(debrisEnabled: boolean | 'iridium' = false, satcat = false) {
  const cacheDir = await mkdtemp(join(tmpdir(), 'leo-to-geo-test-'))
  temporary.push(cacheDir)
  const clock = { t: Date.UTC(2026, 0, 3) }
  const calls: RequestKey[] = []
  const raw: Record<RequestKey, () => Response | Promise<Response>> = {
    'satcat-full': () => {
      throw Error('Unexpected full SATCAT query')
    },
    'gp-analyst': () => {
      throw Error('Unexpected analyst query')
    },
    'gp-rocket-bodies': () => {
      throw Error('Unexpected rocket body query')
    },
    'gp-cosmos': () => {
      throw Error('Unexpected cosmos query')
    },
    'gp-westford': () => {
      throw Error('Unexpected westford query')
    },
    'gp-vela': () => {
      throw Error('Unexpected vela query')
    },
    'gp-debris': () => {
      throw Error('Unexpected debris query')
    },
    gp: () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: '2026-01-02 22:05:01 UTC' }]),
    satcat: () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: '2026-01-02 19:00:00 UTC' }]),
    'gp-active': () => new Response(csv),
    'gp-iridium-33-debris': () => new Response(debris),
    'gp-cosmos-2251-debris': () => new Response(cosmos),
    'gp-fengyun-1c-debris': () => new Response(fengyun),
    'satcat-active': () =>
      new Response([satHeader, '"A, B",900000001,ISS,PAY,123.456,OTHER'].join('\n')),
    'satcat-iridium-33-debris': () =>
      new Response([satHeader, 'DEB,100000,UNK,DEB,333,TEST'].join('\n')),
    'satcat-cosmos-2251-debris': () =>
      new Response([satHeader, 'DEB,100001,CIS,DEB,333,TEST'].join('\n')),
    'satcat-fengyun-1c-debris': () =>
      new Response([satHeader, 'DEB,100002,PRC,DEB,333,TEST'].join('\n')),
  }
  const requests: RequestInit[] = []
  const fetchMock: typeof fetch = async (url, init) => {
    const key = Object.entries(endpoints).find(([, target]) => target === String(url))?.[0] as RequestKey
    if (!key) throw new Error('Unexpected external request')
    calls.push(key)
    requests.push(init ?? {})
    return raw[key]()
  }
  const options = {
    cacheDir,
    catalog: 'groups' as const,
    debris: debrisEnabled,
    satcat,
    test: { fetch: fetchMock, now: () => clock.t, minimumRows: 1 },
  }
  const restart = () => createProvider(options)
  const provider = restart()
  const advance = () => {
    clock.t += 2 * hour
    const marker = stamp(clock.t)
    raw.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: marker }])
  }
  async function current() {
    const manifest = await provider.manifest()
    if (!manifest) throw new Error(await provider.status())
    const bytes = await provider.read(manifest.id)
    if (!bytes) throw new Error('Missing published bytes')
    const snapshot = await validatePublicBytes(bytes, manifest.id)
    return { manifest, bytes, snapshot }
  }
  return { provider, raw, clock, advance, calls, restart, current, requests, cacheDir, options }
}

describe('expanded CelesTrak debris coverage', () => {
  it('requests each group once and keeps GP and SATCAT on separate schedules', async () => {
    const { provider, restart, calls, current, advance, clock, raw } = await setup(true, true)
    for (const group of expandedGroups) {
      expect(endpoints[`gp-${group}`]).toBe(
        `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=CSV`,
      )
      expect(endpoints[`satcat-${group}`]).toBe(
        `https://celestrak.org/satcat/records.php?GROUP=${group}&FORMAT=CSV`,
      )
    }
    await Promise.all([provider.check(), provider.check(), restart().check()])
    const first = await current()
    expect(first.manifest).toMatchObject({ coverage: expandedCoverage, valid: 4, rejected: 0 })
    expect(first.snapshot.records).toMatchObject([
      { id: '900000001', groups: ['active'], owner: 'ISS', category: 'Payload' },
      { id: '100000', groups: ['iridium-33-debris'], owner: null, category: 'Debris' },
      { id: '100001', groups: ['cosmos-2251-debris'], owner: 'CIS', category: 'Debris' },
      { id: '100002', groups: ['fengyun-1c-debris'], owner: 'PRC', category: 'Debris' },
    ])
    await restart().check()
    expect(calls.splice(0)).toEqual([...gpRequests, ...metadataRequests])
    advance()
    await restart().check()
    expect(calls.splice(0)).toEqual(gpRequests)
    const changed = await current()
    expect(changed.manifest.fetched).toBe(clock.t)
    expect(changed.manifest.metadataTime).toBe(first.manifest.metadataTime)
    clock.t += 10 * hour
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    await restart().check()
    expect(calls).toEqual(['gp', ...metadataRequests])
    const enriched = await current()
    expect(enriched.manifest.metadataTime).toBe(clock.t)
    expect(enriched.manifest.fetched).toBe(changed.manifest.fetched)
    expect(enriched.manifest.id).not.toBe(changed.manifest.id)
  })

  it('checks SATCAT on time after a late GP refresh, including a saved GP-only deadline', async () => {
    const { provider, restart, cacheDir, current, clock, calls, raw } = await setup(false, true)
    const start = clock.t
    await provider.check()
    expect(calls.splice(0)).toEqual(['gp', 'gp-active', 'satcat', 'satcat-active'])

    clock.t += 11 * hour
    raw.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
    expect(await restart().check()).toBe(start + 12 * hour)
    expect(calls.splice(0)).toEqual(['gp', 'gp-active'])
    const prior = await current()

    // A server upgrade may inherit a timestamp based solely on GP.
    const path = join(cacheDir, 'updates.json')
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    ledger.config = JSON.stringify([['active'], true])
    ledger.nextCheck = start + 13 * hour
    await writeFile(path, JSON.stringify(ledger))
    clock.t = start + 12 * hour - 1
    expect(await restart().check()).toBe(start + 12 * hour)
    expect(JSON.parse(await readFile(path, 'utf8')).nextCheck).toBe(start + 12 * hour)
    expect(calls).toEqual([])

    clock.t++
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    raw['satcat-active'] = () => new Response([satHeader, 'A,900000001,US,PAY,123,TEST'].join('\n'))
    expect(await restart().check()).toBe(start + 13 * hour)
    await restart().check()
    expect(calls).toEqual(['satcat', 'satcat-active'])
    const enriched = await current()
    expect(enriched.manifest.fetched).toBe(prior.manifest.fetched)
    expect(enriched.manifest.metadataTime).toBe(clock.t)
    expect(enriched.manifest.id).not.toBe(prior.manifest.id)
    expect(enriched.snapshot.records[0].owner).toBe('US')
  })

  it('wakes for staggered SATCAT groups without repeating the directory or other files', async () => {
    const { provider, restart, options, current, clock, calls, raw, cacheDir } = await setup(
      'iridium',
      true,
    )
    const start = clock.t
    await provider.check()
    clock.t += hour
    options.debris = true
    await restart().check()
    calls.length = 0

    clock.t = start + 11.5 * hour
    expect(await restart().check()).toBe(start + 12 * hour)
    expect(calls.splice(0)).toEqual(['gp'])
    clock.t = start + 12 * hour
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    expect(await restart().check()).toBe(start + 13 * hour)
    expect(calls.splice(0)).toEqual(metadataRequests.slice(0, 3))
    const mixed = await current()
    expect(mixed.manifest.metadataTime).toBe(start + hour)
    // A legacy scheduler might already have the new directory and only
    // some of its group files, with the next wake still based on GP.
    const path = join(cacheDir, 'updates.json')
    const legacy = JSON.parse(await readFile(path, 'utf8'))
    legacy.config = JSON.stringify([expandedGroups, true])
    legacy.nextCheck = start + 13.5 * hour
    await writeFile(path, JSON.stringify(legacy))
    clock.t = start + 13 * hour - 1
    expect(await restart().check()).toBe(clock.t + 1)
    expect(calls).toEqual([])
    clock.t++
    expect(await restart().check()).toBe(start + 13.5 * hour)
    expect(calls.splice(0)).toEqual(metadataRequests.slice(3))
    const complete = await current()
    expect(complete.manifest.metadataTime).toBe(start + 12 * hour)
    expect(complete.manifest.id).not.toBe(mixed.manifest.id)
    clock.t = start + 13.5 * hour
    await restart().check()
    expect(calls).toEqual(['gp'])
  })

  it.each([
    { mode: true, previous: [expandedGroups, true] },
    { mode: false, previous: [false, true] },
    { mode: 'iridium' as const, previous: [true, true] },
  ])('preserves an explicit wait when upgrading coverage $mode', async ({ mode, previous }) => {
    const { provider, restart, cacheDir, clock, calls } = await setup(mode, true)
    await provider.check()
    calls.length = 0
    const path = join(cacheDir, 'updates.json')
    const legacy = JSON.parse(await readFile(path, 'utf8'))
    legacy.config = JSON.stringify(previous)
    legacy.nextCheck = clock.t + 13 * hour
    legacy.waiting = true
    await writeFile(path, JSON.stringify(legacy))
    clock.t += 12 * hour
    expect(await restart().check()).toBe(legacy.nextCheck)
    expect(calls).toEqual([])
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(legacy)
  })

  it('upgrades a warm v1 ledger without replaying the old groups or losing the old edition', async () => {
    const { provider, restart, cacheDir, current, clock, calls, options } = await setup('iridium', true)
    await provider.check()
    const previous = await current()
    const path = join(cacheDir, 'updates.json')
    const legacy = JSON.parse(await readFile(path, 'utf8'))
    // Old versions stored two booleans. The next scheduled check is still an hour away.
    legacy.config = JSON.stringify([true, true])
    await writeFile(path, JSON.stringify(legacy))
    clock.t += hour
    expect(legacy.nextCheck).toBeGreaterThan(clock.t)
    calls.length = 0
    options.debris = true
    await Promise.all([restart().check(), restart().check()])
    expect(calls.splice(0)).toEqual([
      'gp-cosmos-2251-debris',
      'gp-fengyun-1c-debris',
      'satcat-cosmos-2251-debris',
      'satcat-fengyun-1c-debris',
    ])
    const upgraded = await current()
    expect(upgraded.manifest).toMatchObject({
      coverage: expandedCoverage,
      valid: 4,
      fetched: previous.manifest.fetched,
      metadataTime: previous.manifest.metadataTime,
      generated: clock.t,
    })
    expect(upgraded.manifest.id).not.toBe(previous.manifest.id)
    expect(await restart().read(previous.manifest.id)).toEqual(previous.bytes)
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    expect(ledger.config).toBe(`v2:${JSON.stringify([expandedGroups, true])}`)
    expect(ledger.attempts).toMatchObject(legacy.attempts)
    expect(ledger.counts).toMatchObject(legacy.counts)
    expect(ledger.nextCheck).toBe(clock.t + 2 * hour)
    for (const debrisMode of ['iridium', false, true] as const) {
      options.debris = debrisMode
      await restart().check()
      expect((await current()).manifest.valid).toBe(debrisMode === 'iridium' ? 2 : debrisMode ? 4 : 1)
    }
    expect(calls).toEqual([])
  })

  it('merges shared IDs and uses metadata only from a matching GP group', async () => {
    const { provider, raw, current } = await setup(true, true)
    const row = (text: string) => text.trimEnd().split(/\r?\n/)[1]
    const newer = row(cosmos).replace('2026-01-03', '2026-01-04').replace('COSMOS 2251 DEB', 'NEWER')
    const tied = row(debris).replace('TEST DEB', 'TIED')
    raw['gp-fengyun-1c-debris'] = () => new Response([fengyun.trimEnd(), newer, tied, ''].join('\n'))
    // The second Active metadata row belongs only to Fengyun. It must not attach there.
    raw['satcat-active'] = () =>
      new Response([satHeader, 'A,900000001,ISS,PAY,1,X', 'B,100002,US,PAY,2,X'].join('\n'))
    raw['satcat-cosmos-2251-debris'] = () => new Response([satHeader, 'C,100001,CIS,UNK,1,X'].join('\n'))
    raw['satcat-fengyun-1c-debris'] = () =>
      new Response(
        [satHeader, 'D,100002,PRC,DEB,1,X', 'E,100001,PRC,DEB,1,X', 'F,100000,US,PAY,1,X'].join('\n'),
      )
    await provider.check()
    const { manifest, snapshot } = await current()
    expect(manifest).toMatchObject({ valid: 4, rejected: 2, coverage: expandedCoverage })
    expect(snapshot.records).toMatchObject([
      { id: '900000001', owner: 'ISS', category: 'Payload' },
      {
        id: '100000',
        name: 'TEST DEB',
        groups: ['iridium-33-debris', 'fengyun-1c-debris'],
        owner: 'US',
        category: 'Debris',
      },
      {
        id: '100001',
        name: 'NEWER',
        groups: ['cosmos-2251-debris', 'fengyun-1c-debris'],
        owner: 'CIS',
        category: 'Debris',
      },
      { id: '100002', owner: 'PRC', category: 'Debris', groups: ['fengyun-1c-debris'] },
    ])
    expect(await provider.status()).toContain('2 × duplicate NORAD ID')
  })

  it('keeps the published edition when a metadata group contains only unrelated IDs', async () => {
    const { provider, raw, current, calls, restart, clock } = await setup(true, true)
    await provider.check()
    const original = await current()
    calls.length = 0
    clock.t += 12 * hour
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    // Valid SATCAT schema and row count. The ID belongs to Active, never to Cosmos.
    raw['satcat-cosmos-2251-debris'] = () =>
      new Response([satHeader, 'X,900000001,CIS,DEB,1,X'].join('\n'))
    await restart().check()
    expect(await provider.status()).toContain('paused')
    expect(await provider.status()).toContain('satcat-cosmos-2251-debris')
    expect(await current()).toEqual(original)
    await restart().check()
    expect(calls).toEqual(['gp', ...metadataRequests.slice(0, -1)])
  })

  it('publishes only the successful GP groups on a first run and keeps the stop across modes', async () => {
    const { provider, raw, current, calls, restart, clock, options } = await setup(true, true)
    raw['gp-fengyun-1c-debris'] = () => new Response('Unavailable', { status: 404 })
    await provider.check()
    expect(calls.splice(0)).toEqual(gpRequests)
    const partial = await current()
    expect(partial.manifest).toMatchObject({
      source: 'CelesTrak GP',
      coverage: 'Active + IRIDIUM 33 & COSMOS 2251 debris',
      valid: 3,
    })
    expect(partial.manifest.metadataTime).toBeUndefined()
    clock.t += 24 * hour
    options.debris = 'iridium'
    await restart().check()
    expect(await restart().status()).toContain('gp-fengyun-1c-debris')
    expect(await current()).toEqual(partial)
    expect(calls).toEqual([])
  })

  it('labels partial SATCAT coverage and waits for a new marker after a stop', async () => {
    const { provider, raw, current, calls, restart, clock } = await setup(true, true)
    const valid = raw['satcat-cosmos-2251-debris']
    raw['satcat-cosmos-2251-debris'] = () => new Response('Unavailable', { status: 503 })
    await provider.check()
    expect(calls.splice(0)).toEqual([...gpRequests, ...metadataRequests.slice(0, -1)])
    const original = await current()
    expect(original.manifest).toMatchObject({
      valid: 4,
      source: 'CelesTrak GP + SATCAT',
      coverage: `${expandedCoverage} · SATCAT on Active + IRIDIUM 33 debris only`,
    })
    expect(original.snapshot.records).toMatchObject([
      { id: '900000001', owner: 'ISS', category: 'Payload' },
      { id: '100000', owner: null, category: 'Debris' },
      { id: '100001', owner: null, category: 'Unknown' },
      { id: '100002', owner: null, category: 'Unknown' },
    ])
    expect(await restart().status()).toContain('HTTP 503')
    clock.t += 15 * 60_000 - 1
    await expect(restart().resume()).rejects.toThrow('Do not resume')
    clock.t++
    await restart().check()
    expect(await restart().status()).toContain('HTTP 503')
    await restart().resume()
    await restart().check()
    expect(calls).toEqual([])
    expect(await current()).toEqual(original)
    expect(await restart().status()).toContain('Waiting')
    clock.t += 12 * hour - 15 * 60_000
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    raw['satcat-cosmos-2251-debris'] = valid
    await restart().check()
    expect(calls).toEqual(['gp', ...metadataRequests])
    const full = await current()
    expect(full.manifest.coverage).toBe(expandedCoverage)
    expect(full.snapshot.records.slice(2)).toMatchObject([
      { owner: 'CIS', category: 'Debris' },
      { owner: 'PRC', category: 'Debris' },
    ])
    expect(await restart().read(original.manifest.id)).toEqual(original.bytes)
  })

  it('recovers an interrupted final debris request without redownloading its marker', async () => {
    const { provider, restart, advance, current, calls, clock, raw, cacheDir } = await setup(true)
    await provider.check()
    const original = await current()
    advance()
    const interrupted = clock.t
    const key = 'gp-fengyun-1c-debris'
    const valid = raw[key]
    raw[key] = () => new Response('Interrupted', { status: 503 })
    await provider.check()
    expect(calls.splice(0)).toEqual([...gpRequests, ...gpRequests])
    // Recreate the state immediately after persisting the final request, before any response.
    const path = join(cacheDir, 'updates.json')
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    expect(ledger.pause.key).toBe(key)
    delete ledger.pause
    ledger.pending = key
    await writeFile(path, JSON.stringify(ledger))
    await abandon(cacheDir, 'directory')
    raw[key] = valid
    clock.t += 16 * 60_000 - 1
    expect(await restart().check()).toBe(interrupted + 16 * 60_000)
    expect(await readdir(cacheDir)).not.toContain('ingest.lock')
    clock.t++
    expect(await restart().check()).toBe(interrupted + 2 * hour)
    expect(calls).toEqual([])
    clock.t = interrupted + 2 * hour
    await restart().check()
    expect(calls.splice(0)).toEqual(['gp'])
    expect(await current()).toEqual(original)
    advance()
    await restart().check()
    expect(calls).toEqual(gpRequests)
    expect((await current()).manifest.gpUpdated).toBe(clock.t)
  })
})

describe('durable public ingestion with an injected transport', () => {
  it('fetches each enabled dataset once across concurrent jobs and many readers', async () => {
    const { provider, restart, calls, current, requests } = await setup('iridium', true)
    expect(await provider.manifest()).toBeNull()
    expect(calls).toEqual([])
    await Promise.all([...Array.from({ length: 20 }, () => provider.check()), restart().check()])
    const { manifest, snapshot, bytes } = await current()
    expect(calls).toEqual([
      'gp',
      'gp-active',
      'gp-iridium-33-debris',
      'satcat',
      'satcat-active',
      'satcat-iridium-33-debris',
    ])
    for (const request of requests) {
      expect(request).toMatchObject({
        method: 'GET',
        redirect: 'manual',
        headers: { 'Accept-Encoding': 'gzip, br' },
      })
    }
    expect(manifest).toMatchObject({
      version: 1,
      kind: 'public',
      source: 'CelesTrak GP + SATCAT',
      coverage: 'Active + IRIDIUM 33 debris',
      valid: 2,
      rejected: 0,
      bytes: bytes.length,
      retain: true,
      metadataTime: Date.UTC(2026, 0, 3),
      gpUpdated: Date.UTC(2026, 0, 2, 22, 5, 1),
      metadataUpdated: Date.UTC(2026, 0, 2, 19),
    })
    expect(snapshot.records).toMatchObject([
      {
        id: '900000001',
        name: 'LEO to GEO, TEST',
        owner: 'ISS',
        category: 'Payload',
        omm: { MEAN_MOTION: 15.06 },
      },
      { id: '100000', groups: ['iridium-33-debris'], owner: null, category: 'Debris' },
    ])
    await Promise.all(Array.from({ length: 30 }, () => restart().read(manifest.id)))
    await restart().check()
    expect(calls).toHaveLength(6)
    expect(await provider.read('../updates.json')).toBeNull()
    expect(await provider.read(`ct-${'f'.repeat(32)}`)).toBeNull()
  })

  it('honors directory and dataset cadence, reuses SATCAT, and distinguishes fetch and metadata ages', async () => {
    const { provider, restart, calls, clock, advance, current, raw } = await setup(false, true)
    await provider.check()
    const original = await current()
    clock.t += 2 * hour - 1
    await restart().check()
    expect(calls).toHaveLength(4)
    clock.t++
    await restart().check()
    expect(calls.slice(4)).toEqual(['gp'])
    expect(await provider.manifest()).toEqual(original.manifest)
    advance()
    await restart().check()
    const { manifest } = await current()
    expect(calls.slice(5)).toEqual(['gp', 'gp-active'])
    expect(manifest.metadataTime).toBe(original.manifest.metadataTime)
    expect(manifest.metadataUpdated).toBe(original.manifest.metadataUpdated)
    expect(manifest.gpUpdated).toBe(clock.t)
    expect(manifest.fetched).toBe(clock.t)
    expect(await restart().read(original.manifest.id)).toEqual(original.bytes)
    clock.t += 8 * hour
    raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
    await restart().check()
    expect(calls.slice(7)).toEqual(['gp', 'satcat', 'satcat-active'])
    expect((await current()).manifest.metadataTime).toBe(clock.t)
  })

  it('reports bounded aggregate rejection reasons for the actual served version across restarts', async () => {
    const { provider, restart, raw, current, advance, cacheDir } = await setup('iridium')
    const [header, row] = csv.trimEnd().split(/\r?\n/)
    const invalidEpoch = row.replace('2026-01-03', '2026-02-31')
    const invalidMotion = row.replace('15.06', secret)
    raw['gp-active'] = () => new Response([header, row, row, invalidEpoch, invalidMotion, ''].join('\n'))
    raw['gp-iridium-33-debris'] = () => new Response(csv)
    await provider.check()
    const first = await current()
    expect(first.manifest).toMatchObject({ valid: 1, rejected: 4 })
    expect(first.snapshot.records[0].groups).toEqual(['active', 'iridium-33-debris'])
    expect(first.manifest).not.toHaveProperty('rejections')
    const status = await restart().status()
    expect(status).toContain('Rejected 4 GP rows')
    expect(status).toContain('2 × duplicate NORAD ID')
    expect(status).toContain('1 × invalid epoch')
    expect(status).toContain('1 × invalid elements')
    expect(status).not.toContain(secret)
    expect(status.length).toBeLessThanOrEqual(300)
    const path = join(cacheDir, 'updates.json')
    expect(await readFile(path, 'utf8')).not.toContain(secret)
    advance()
    raw['gp-active'] = () => new Response(csv)
    raw['gp-iridium-33-debris'] = () => new Response(debris)
    await restart().check()
    const second = await current()
    expect(await restart().status()).toBe('CelesTrak snapshot available')
    await unlink(join(cacheDir, `${second.manifest.id}.json`))
    expect(await restart().status()).toContain('2 × duplicate NORAD ID')
    // An older ledger lacks the optional private diagnostic map.
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    delete ledger.rejections
    await writeFile(path, JSON.stringify(ledger))
    expect(await restart().status()).toContain('Rejected 4 GP rows (breakdown unavailable)')
    expect(await restart().read(first.manifest.id)).toEqual(first.bytes)
  })

  it('keeps action messages readable, never displaying arbitrary rejection labels or inconsistent counts', () => {
    const counts = { duplicate: 31, epoch: 2, elements: 6, model: 3, [secret]: 5 }
    const note = rejectionNote(42, counts, 64)
    expect(note.length).toBeLessThanOrEqual(64)
    expect(note).toContain('31 × duplicate NORAD ID')
    expect(note).toContain('11 more')
    expect(rejectionNote(42, counts, 300)).not.toContain(secret)
    expect(rejectionNote(47, counts, 300)).toContain('breakdown unavailable')
    expect(rejectionNote(0, counts, 300)).toBe('')
  })

  it('ignores unrelated directory metadata and rejects unverifiable updates', () => {
    const first = [{ FILE_NAME: 'satcat.csv', FILE_MTIME: '2026-01-01 12:34:56 UTC' }]
    const second = [...first, { FILE_NAME: 'satcat-annex.csv', FILE_MTIME: '2026-01-03 00:00:00 UTC' }]
    expect(updateMarker(JSON.stringify(first), 'satcat')).toEqual(
      updateMarker(JSON.stringify(second), 'satcat'),
    )
    expect(() => updateMarker('[]', 'gp')).toThrow('Unrecognized')
    expect(() => updateMarker('{"requestTime":2}', 'gp')).toThrow('Unrecognized')
    expect(() => updateMarker(JSON.stringify(first), 'gp')).toThrow('Unrecognized')
    expect(() => updateMarker(JSON.stringify([...first, ...first]), 'satcat')).toThrow('Unrecognized')
    expect(updateMarker(JSON.stringify(first), 'satcat').updated).toBe(Date.UTC(2026, 0, 1, 12, 34, 56))
  })

  it('prevents a directory rollback from redownloading an earlier dataset', async () => {
    const { provider, advance, raw, current, calls } = await setup()
    await provider.check()
    const original = await current()
    advance()
    raw.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: '2025-01-01 00:00:00 UTC' }])
    await provider.check()
    expect(await provider.status()).toContain('backwards')
    expect(await current()).toEqual(original)
    expect(calls).toEqual(['gp', 'gp-active', 'gp'])
  })

  it('resumes a directory schema review from saved FILE_MTIME metadata with zero duplicate requests', async () => {
    const { provider, raw, cacheDir, calls, restart } = await setup(false, true)
    raw.gp = () =>
      Response.json([
        { FILE_NAME: 'gp-data.csv', FILE_SIZE: 1000000, FILE_MTIME: '2026-01-03 00:05:26 UTC' },
      ])
    raw.satcat = () =>
      Response.json([
        { FILE_NAME: 'satcat.csv', FILE_SIZE: 101010, FILE_MTIME: '2026-01-02 19:02:13 UTC' },
        { FILE_NAME: 'satcat-annex.csv', FILE_SIZE: 10, FILE_MTIME: '2026-01-01 00:00:00 UTC' },
      ])
    await provider.check()
    const path = join(cacheDir, 'updates.json')
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    expect(calls).toEqual(['gp', 'gp-active', 'satcat', 'satcat-active'])
    // Simulate a previous program version stopped after receiving only
    // the GP directory. The resume operation has no transport of its own.
    await writeFile(
      path,
      JSON.stringify({
        version: 1,
        attempts: { gp: ledger.attempts.gp },
        counts: {},
        published: [],
        pause: { key: 'gp', message: 'Unrecognized update directory', until: ledger.attempts.gp.at },
      }),
    )
    calls.length = 0
    await restart().resume()
    expect(calls).toEqual([])
    await restart().check()
    expect(calls).toEqual(['gp-active', 'satcat', 'satcat-active'])
    expect((await restart().manifest())?.valid).toBe(1)
  })

  it.each([new TypeError(secret), new DOMException(secret, 'TimeoutError')])(
    'recovers a failed GP directory connection after its full interval without manual resume',
    async (error) => {
      const { provider, restart, current, raw, advance, clock, calls } = await setup()
      await provider.check()
      const original = await current()
      advance()
      raw.gp = () => Promise.reject(error)
      expect(await restart().check()).toBe(clock.t + 2 * hour)
      expect(await restart().status()).toContain('Automatic check due')
      expect(await restart().status()).not.toContain(secret)
      expect(await current()).toEqual(original)
      clock.t += 2 * hour - 1
      await restart().check()
      expect(calls).toEqual(['gp', 'gp-active', 'gp'])
      clock.t++
      raw.gp = () => Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: stamp(clock.t) }])
      await restart().check()
      expect(calls).toEqual(['gp', 'gp-active', 'gp', 'gp', 'gp-active'])
      expect((await current()).manifest.generated).toBe(clock.t)
    },
  )

  it('keeps a directory HTTP refusal paused even after its request interval', async () => {
    const { provider, restart, raw, clock, calls } = await setup()
    raw.gp = () => new Response(null, { status: 429 })
    await provider.check()
    clock.t += 24 * hour
    await restart().check()
    expect(await restart().status()).toContain('HTTP 429')
    expect(calls).toEqual(['gp'])
  })

  it.each([301, 403, 404, 429, 500, 503])(
    'stops all datasets on HTTP %i, including across restarts',
    async (status) => {
      const { provider, restart, calls, clock, raw, cacheDir, advance } = await setup('iridium', true)
      raw['gp-active'] = () =>
        new Response(secret, { status, headers: { Location: `https://example.invalid/${secret}` } })
      await provider.check()
      expect(calls).toEqual(['gp', 'gp-active'])
      expect(await provider.status()).toContain(`HTTP ${status}`)
      expect(await provider.status()).not.toContain(secret)
      expect(await readFile(join(cacheDir, 'updates.json'), 'utf8')).not.toContain(secret)
      if (status === 500 || status === 503) {
        clock.t += 15 * 60_000 - 1
        await expect(restart().resume()).rejects.toThrow('Do not resume')
        clock.t++
      }
      clock.t += 24 * hour
      await abandon(cacheDir)
      await restart().check()
      expect(await restart().status()).toContain(`HTTP ${status}`)
      expect(await readdir(cacheDir)).not.toContain('ingest.lock')
      expect(calls).toHaveLength(2)
      raw['gp-active'] = () => new Response(csv)
      await restart().resume()
      expect(calls).toHaveLength(2)
      await restart().check()
      expect(calls.slice(2)).toEqual(['gp'])
      expect(await restart().manifest()).toBeNull()
      advance()
      await restart().check()
      expect((await provider.manifest())?.valid).toBe(2)
    },
  )

  it('keeps a valid initial GP snapshot when optional SATCAT fails, without inventing owner metadata', async () => {
    const { provider, raw, current, calls } = await setup(false, true)
    raw.satcat = () => new Response('Overloaded', { status: 503 })
    await provider.check()
    expect(calls).toEqual(['gp', 'gp-active', 'satcat'])
    const { manifest, snapshot } = await current()
    expect(manifest.source).toBe('CelesTrak GP')
    expect(manifest.metadataTime).toBeUndefined()
    expect(manifest.metadataUpdated).toBeUndefined()
    expect(snapshot.records[0].owner).toBeNull()
    expect(snapshot.records[0].category).toBe('Unknown')
    expect(await provider.status()).toContain('HTTP 503')
  })

  it.each([
    'html',
    'empty',
    'misquoted',
    'truncated',
    'length',
    'offline',
    'status',
    'oversized',
    'metadata',
  ])('preserves the exact last good snapshot after %s failures', async (caseName) => {
    const { provider, raw, advance, current, restart, clock, calls } = await setup(false, true)
    await provider.check()
    const original = await current()
    advance()
    if (caseName === 'metadata') {
      clock.t += 12 * hour
      raw.satcat = () => Response.json([{ FILE_NAME: 'satcat.csv', FILE_MTIME: stamp(clock.t) }])
      raw['satcat-active'] = () => new Response(satHeader)
    } else {
      raw['gp-active'] = () => {
        switch (caseName) {
          case 'html':
            return new Response('<html>ERROR</html>')
          case 'empty':
            return new Response('')
          case 'misquoted':
            return new Response(csv.replace('"LEO to GEO, TEST"', '"LEO to GEO'))
          case 'truncated':
            return new Response(`${csv}\r\npartial,bad,line`)
          case 'length':
            return new Response(csv, { headers: { 'Content-Length': '20000' } })
          case 'oversized':
            return new Response(csv, { headers: { 'Content-Length': '998000000' } })
          case 'status':
            return new Response('', { status: 404 })
          default:
            throw new Error(`offline ${secret}`)
        }
      }
    }
    await restart().check()
    const callCount = calls.length
    expect(await restart().status()).toContain('paused')
    expect(await restart().status()).not.toContain(secret)
    clock.t += 24 * hour
    await restart().check()
    expect(calls).toHaveLength(callCount)
    expect(await current()).toEqual(original)
  })

  it('detects interrupted work, enforces a recovery interval and avoids replaying the same dataset', async () => {
    const { provider, raw, clock, cacheDir, calls, restart, advance } = await setup()
    raw['gp-active'] = () => new Response('Overloaded', { status: 503 })
    await provider.check()
    const path = join(cacheDir, 'updates.json')
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    delete ledger.pause
    ledger.pending = 'gp-active'
    await writeFile(path, JSON.stringify(ledger))
    await restart().check()
    expect(await restart().status()).toContain('interrupted')
    await expect(restart().resume()).rejects.toThrow('Do not resume')
    clock.t += 16 * 60_000
    await restart().check()
    expect(calls).toHaveLength(2)
    expect(await restart().status()).toContain('Waiting')
    clock.t += 2 * hour
    await restart().check()
    expect(calls).toEqual(['gp', 'gp-active', 'gp'])
    advance()
    raw['gp-active'] = () => new Response(csv)
    await restart().check()
    expect(await restart().manifest()).not.toBeNull()
  })

  it('persists an HTTP stop even when canceling the body stalls', async () => {
    const { raw, provider, restart } = await setup()
    raw.gp = () =>
      new Response(new ReadableStream({ cancel: () => new Promise<void>(() => {}) }), { status: 503 })
    await provider.check()
    expect(await restart().status()).toContain('HTTP 503')
  })

  it('recovers a stopped directory request at startup, retaining its timeout and GP cadence', async () => {
    const { provider, restart, current, calls, advance, cacheDir, clock } = await setup()
    await provider.check()
    const first = await current()
    advance()
    const at = clock.t
    const path = join(cacheDir, 'updates.json')
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    ledger.pending = 'gp'
    ledger.attempts.gp = { at }
    await writeFile(path, JSON.stringify(ledger))
    const probe = await abandon(cacheDir)
    clock.t += 16 * 60_000 - 1
    expect(await restart().check()).toBe(at + 16 * 60_000)
    expect(probe).toHaveBeenCalledWith(fakePid, 0)
    expect(await restart().status()).toContain('Automatic recovery')
    expect(JSON.parse(await readFile(path, 'utf8')).pending).toBe('gp')
    expect(await readdir(cacheDir)).not.toContain('ingest.lock')
    expect(await current()).toEqual(first)
    clock.t++
    expect(await restart().check()).toBe(at + 2 * hour)
    const after = JSON.parse(await readFile(path, 'utf8'))
    expect(after.pending).toBeUndefined()
    expect(after.attempts.gp).toEqual({ at })
    clock.t = at + 2 * hour - 1
    await restart().check()
    expect(calls).toEqual(['gp', 'gp-active'])
    clock.t++
    await restart().check()
    expect(calls).toEqual(['gp', 'gp-active', 'gp', 'gp-active'])
    expect((await current()).manifest.id).not.toBe(first.manifest.id)
    expect(await restart().read(first.manifest.id)).toEqual(first.bytes)
  })

  it.each(['legacy', 'directory'] as const)(
    'allows exactly one new writer after a dead %s lock',
    async (format) => {
      const { provider, restart, current, calls, advance, cacheDir, raw, clock } = await setup()
      await provider.check()
      const first = await current()
      const path = join(cacheDir, 'updates.json')
      const ledger = JSON.parse(await readFile(path, 'utf8'))
      ledger.pending = 'gp'
      ledger.attempts.gp = { at: clock.t }
      await writeFile(path, JSON.stringify(ledger))
      advance()
      await abandon(cacheDir, format)
      let unblock = () => {}
      const gate = new Promise<void>((resolve) => {
        unblock = resolve
      })
      raw['gp-active'] = async () => {
        await gate
        return new Response(csv)
      }
      let completed = 0
      const results = Promise.allSettled(
        Array.from({ length: 12 }, () =>
          restart()
            .check()
            .finally(() => {
              completed++
            }),
        ),
      )
      try {
        await vi.waitFor(
          () => {
            expect(completed).toBe(11)
            expect(calls).toEqual(['gp', 'gp-active', 'gp', 'gp-active'])
          },
          { timeout: 3000 },
        )
        await restart().check()
        expect(await restart().status()).toContain('in progress')
        await restart().check()
        await expect(restart().resume()).rejects.toThrow('lock owner')
        expect(await current()).toEqual(first)
      } finally {
        unblock()
        await results
      }
      expect((await results).filter((r) => r.status === 'rejected')).toEqual([])
      expect(await restart().status()).toBe('CelesTrak snapshot available')
      expect(await restart().read(first.manifest.id)).toEqual(first.bytes)
      expect((await readdir(cacheDir)).filter((x) => x.includes('ingest'))).toEqual([])
    },
  )

  it('cleans up a release interrupted after unlink without repeating a fresh update', async () => {
    const { provider, cacheDir, calls, restart } = await setup()
    const expected = await provider.check()
    await mkdir(join(cacheDir, 'ingest.lock'))
    expect(await restart().check()).toEqual(expected)
    expect(await readdir(cacheDir)).not.toContain('ingest.lock')
    await abandon(cacheDir)
    expect(await restart().check()).toEqual(expected)
    expect(calls).toEqual(['gp', 'gp-active'])
  })

  it('preserves an unrecognized lock directory', async () => {
    const { cacheDir, calls, restart } = await setup()
    const path = join(cacheDir, 'ingest.lock')
    await mkdir(path)
    await writeFile(join(path, 'note'), 'unknown')
    await restart().check()
    await expect(restart().resume()).rejects.toThrow('lock owner')
    expect(await readFile(join(path, 'note'), 'utf8')).toBe('unknown')
    expect(calls).toEqual([])
  })

  it('does not take over a token-shaped directory even for a stopped owner', async () => {
    const { cacheDir, calls, restart } = await setup()
    const probe = await abandon(cacheDir, 'directory')
    const dir = join(cacheDir, 'ingest.lock')
    const [name] = await readdir(dir)
    const path = join(dir, name)
    await unlink(path)
    await mkdir(path)
    await restart().check()
    expect(await readdir(dir)).toEqual([name])
    expect(await readdir(path)).toEqual([])
    expect(probe).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it('cannot remove a live, inaccessible or malformed lock even on manual resume', async () => {
    const { provider, restart, calls, cacheDir } = await setup()
    const path = join(cacheDir, 'ingest.lock')
    await writeFile(path, String(fakePid))
    const probe = vi.spyOn(process, 'kill').mockReturnValue(true)
    try {
      await restart().check()
      expect(await provider.status()).toContain('in progress')
      expect(await provider.refreshing()).toBe(true)
      await expect(restart().resume()).rejects.toThrow('lock owner')
      probe.mockImplementation(() => {
        throw Object.assign(new Error('Permission denied'), { code: 'EPERM' })
      })
      await restart().check()
      expect(await provider.status()).toContain('Cannot verify')
      expect(await provider.refreshing()).toBe(false)
      await expect(restart().resume()).rejects.toThrow('lock owner')
      expect(await readFile(path, 'utf8')).toBe(String(fakePid))
      await writeFile(path, '')
      await restart().check()
      expect(await restart().status()).toContain('Cannot verify')
      await expect(restart().resume()).rejects.toThrow('lock owner')
      expect(await readFile(path, 'utf8')).toBe('')
      expect(calls).toEqual([])
    } finally {
      probe.mockRestore()
    }
  })

  it('retains only the latest three snapshot versions and evicts superseded staging bytes', async () => {
    const { provider, raw, current, advance, cacheDir } = await setup()
    const ids: string[] = []
    for (let i = 0; i < 5; i++) {
      advance()
      const input = csv.replace('LEO to GEO, TEST', `TEST ${i}`).trimEnd()
      raw['gp-active'] = () => new Response(`${input}\n${input.split(/\r?\n/)[1]}\n`)
      await provider.check()
      ids.push((await current()).manifest.id)
    }
    expect(await provider.read(ids[0])).toBeNull()
    expect(await provider.read(ids[1])).toBeNull()
    expect(await provider.retains(ids[1])).toBe(false)
    expect(await provider.retains(ids[2])).toBe(true)
    expect(await provider.read(ids[2])).not.toBeNull()
    expect((await readdir(cacheDir)).filter((file) => file.endsWith('.data'))).toHaveLength(2)
    const ledger = JSON.parse(await readFile(join(cacheDir, 'updates.json'), 'utf8'))
    expect(Object.keys(ledger.rejections).sort()).toEqual(ids.slice(-3).sort())
  })

  it('refuses invalid, replayed or tampered data before use', async () => {
    const { provider, current, cacheDir } = await setup()
    await provider.check()
    const { manifest, bytes, snapshot } = await current()
    expect(() => validateManifest({ ...manifest, version: 2 })).toThrow('Invalid')
    expect(() => validateManifest({ ...manifest, fetched: null })).toThrow('Invalid')
    expect(() => validateSnapshot({ manifest, records: [] })).toThrow('length')
    expect(() => validateSnapshot({ ...snapshot, manifest: { ...manifest, epochs: [0, 1] } })).toThrow(
      'span',
    )
    expect(() =>
      validateSnapshot({ manifest, records: [{ ...snapshot.records[0], id: '11' }] }),
    ).toThrow('Inconsistent')
    await expect(validatePublicBytes(bytes, `ct-${'f'.repeat(32)}`)).rejects.toThrow('ID')
    const damaged = Uint8Array.from(bytes)
    damaged[damaged.length - 18] ^= 1
    await expect(validatePublicBytes(damaged, manifest.id)).rejects.toThrow('content')
    await writeFile(join(cacheDir, `${manifest.id}.json`), damaged)
    expect(await provider.read(manifest.id)).toBeNull()
    expect(await provider.manifest()).toBeNull()
    expect(await provider.status()).toContain('No intact')
  })

  it('serves an earlier verified publication if the latest file disappears, with no extra requests', async () => {
    const { provider, restart, current, calls, cacheDir, advance } = await setup()
    await provider.check()
    const previous = await current()
    advance()
    await provider.check()
    const latest = await current()
    await unlink(join(cacheDir, `${latest.manifest.id}.json`))
    const count = calls.length
    expect(await restart().status()).toContain('earlier verified')
    expect(await current()).toEqual(previous)
    expect(calls).toHaveLength(count)
  })

  it('refuses to reset damaged rate-limit metadata or to call an upstream host from CI', async () => {
    const { cacheDir, provider, calls } = await setup()
    await writeFile(join(cacheDir, 'updates.json'), 'bad')
    await expect(provider.check()).rejects.toThrow('ledger')
    expect(await provider.manifest()).toBeNull()
    expect(await provider.status()).toContain('ledger')
    expect(calls).toEqual([])
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    vi.stubEnv('CI', 'true')
    const ci = createProvider({ cacheDir, debris: true, satcat: true })
    await ci.check()
    expect(await ci.status()).toContain('disabled in CI')
    expect(network).not.toHaveBeenCalled()
  })

  it('keeps rate limits in force when changing group settings and losing the ledger', async () => {
    const { provider, restart, calls, cacheDir, options } = await setup()
    await provider.check()
    expect(calls).toEqual(['gp', 'gp-active'])
    options.debris = 'iridium'
    options.satcat = true
    await restart().check()
    expect((await restart().manifest())?.valid).toBe(2)
    options.debris = false
    options.satcat = false
    await restart().check()
    expect((await restart().manifest())?.valid).toBe(1)
    options.debris = 'iridium'
    options.satcat = true
    await restart().check()
    expect((await restart().manifest())?.valid).toBe(2)
    expect(new Set(calls).size).toBe(6)
    expect(calls).toHaveLength(6)
    await unlink(join(cacheDir, 'updates.json'))
    await expect(restart().check()).rejects.toThrow('ledger')
    expect(calls).toHaveLength(6)
  })
})

import { readFileSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProvider } from '../../server/providers'
import { DiskCache } from '../../server/providers/cache'
import { digest, StagedCatalog } from '../../server/providers/data'
import { PUBLIC_PREFIX } from '../../src/catalog/snapshot'
import type { CatalogListing, Manifest } from '../../src/shared'

const temporary: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const dir of temporary.splice(0)) await rm(dir, { recursive: true, force: true })
})

const [header, example] = readFileSync('tests/fixtures/tiny.csv', 'utf8').trim().split(/\r?\n/)
const epoch = Date.UTC(2026, 0, 3) + 123.456
function csv(ids: number[]) {
  return [
    header,
    ...ids.map((id) =>
      example.replace('900000001', String(id)).replace('LEO to GEO, TEST', `TEST ${id}`),
    ),
    '',
  ].join('\n')
}

async function setup() {
  const cacheDir = await mkdtemp(join(tmpdir(), 'leo-to-geo-editions-'))
  temporary.push(cacheDir)
  const cache = new DiskCache(cacheDir)
  const request = vi.fn(async () => {
    throw Error('Unexpected provider request')
  })
  const provider = createProvider({
    cacheDir,
    debris: true,
    satcat: true,
    test: { fetch: request, now: () => epoch },
  })
  let at = Date.UTC(2026, 0, 4)
  async function publish(
    active: number[],
    analyst: number[] = [],
    directory?: Record<number, CatalogListing['state']>,
    pieces: Record<number, string> = {},
  ) {
    const stage = new StagedCatalog(true)
    at += 3600_000
    if (active.length) stage.add('gp', 'active', csv(active), at, 1)
    if (analyst.length) stage.add('gp', 'analyst', csv(analyst), at, 1)
    if (directory) {
      const metadata = [
        'OBJECT_NAME,OBJECT_ID,NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,DECAY_DATE,ORBIT_CENTER,ORBIT_TYPE',
        ...[...active, ...analyst, ...Object.keys(directory).map(Number)].map((id) => {
          const decay = directory[id] === 'decayed' ? '2026-01-03' : ''
          const center = directory[id] === 'other' ? 'MO' : 'EA'
          return `TEST ${id},${pieces[id] ?? '2026-001A'},${id},R/B,,US,2026-01-01,${decay},${center},ORB`
        }),
        '',
      ].join('\n')
      stage.fullCatalog(metadata, at, 1)
    }
    const { manifest, bytes } = await stage.encode(at)
    await cache.publish(await cache.load(), manifest, bytes, {})
    return manifest
  }
  const file = (m: Manifest) => join(cacheDir, `${m.id}.json`)
  return { cacheDir, cache, provider, request, publish, file }
}

describe('read-only saved public editions', () => {
  it('does no work until requested and reports an empty or single edition without a comparison', async () => {
    const read = vi.spyOn(DiskCache.prototype, 'read')
    const { provider, request, publish, cacheDir } = await setup()
    expect(await provider.editions()).toEqual({ editions: [], comparison: null })
    expect(await readdir(cacheDir)).toEqual([])
    const first = await publish([1])
    expect((await provider.manifest())?.id).toBe(first.id)
    expect(read).not.toHaveBeenCalled()
    expect(await provider.editions('2')).toEqual({
      editions: [{ id: first.id, generated: first.generated, valid: 1 }],
      comparison: null,
      matches: [],
    })
    expect(read).toHaveBeenCalledTimes(1)
    expect(request).not.toHaveBeenCalled()
  })

  it('uses the opposite directory for each GP change and never returns elements or private data', async () => {
    const { provider, publish, request, cacheDir, cache } = await setup()
    const old = await publish([1, 2, 3, 4], [5], { 6: 'unplaced', 7: 'decayed', 8: 'other' })
    const next = await publish([1, 6, 7, 8, 9], [], { 2: 'unplaced', 3: 'decayed', 4: 'other' })
    const ledger = await cache.load()
    ledger.pause = { key: 'gp', until: 0, message: 'PRIVATE_CANARY' }
    await cache.save(ledger)
    await writeFile(join(cacheDir, 'private.json'), 'PRIVATE_CANARY')
    const history = await provider.editions()
    expect(history).not.toHaveProperty('matches')
    expect(history.editions).toEqual([
      { id: next.id, generated: next.generated, valid: 5 },
      { id: old.id, generated: old.generated, valid: 5 },
    ])
    const row = (id: number) => ({
      id: String(id),
      name: `TEST ${id}`,
      category: 'Rocket body',
      designator: '2026-001A',
      provisional: id === 5,
      epoch,
    })
    const states = ['unplaced', 'decayed', 'other', 'absent']
    expect(history.comparison).toEqual({
      from: old.id,
      to: next.id,
      epochs: { newer: 0, older: 0, same: 1, excluded: 0 },
      added: { total: 4, rows: states.map((state, i) => ({ ...row(i + 6), state })) },
      removed: { total: 4, rows: states.map((state, i) => ({ ...row(i + 2), state })) },
    })
    expect((await provider.editions('2')).matches).toEqual([{ snapshot: old.id, ...row(2) }])
    expect((await provider.editions('5')).matches).toEqual([{ snapshot: old.id, ...row(5) }])
    expect((await provider.editions('10')).matches).toEqual([])
    expect(JSON.stringify(history)).not.toMatch(/PRIVATE_CANARY|omm|MEAN_MOTION|updates.json/)
    expect(await cache.load()).toEqual(ledger)
    expect(request).not.toHaveBeenCalled()
  })

  it('distinguishes subsecond epoch shifts from changes of exactly a second', async () => {
    const { provider, publish, cache, request } = await setup()
    const first = await publish([1, 2, 3, 4, 5])
    const stage = new StagedCatalog(true)
    const time = first.generated + 3600_000
    const stamps = ['00.123457', '00.123455', '01.123456', '00.123456', '01.123455']
    const shifted = csv([1, 2, 3, 4, 5]).replace(
      /00\.123456/g,
      () => stamps.shift() ?? 'Invalid fixture',
    )
    stage.add('gp', 'active', shifted, time, 1)
    const { manifest, bytes } = await stage.encode(time)
    await cache.publish(await cache.load(), manifest, bytes, {})
    const { comparison } = await provider.editions()
    expect(comparison?.epochs).toEqual({ newer: 3, older: 1, same: 1, excluded: 0 })
    expect(comparison?.subsecond).toEqual({ newer: 2, older: 1 })
    expect(request).not.toHaveBeenCalled()
  })

  it('does not attribute reentry to a reassigned piece or an analyst number', async () => {
    const { provider, publish } = await setup()
    await publish([1, 2], [3], {})
    await publish([1], [], { 2: 'decayed', 3: 'decayed' }, { 2: '2026-001Q' })
    const { comparison } = await provider.editions()
    expect(comparison?.removed.rows).toMatchObject([
      { id: '2', state: 'unconfirmed', provisional: false },
      { id: '3', state: 'unconfirmed', provisional: true },
    ])
  })

  it('skips a single unavailable file and retries it without caching a partial result', async () => {
    const { provider, publish } = await setup()
    const prior = await publish([1])
    const latest = await publish([2])
    vi.spyOn(DiskCache.prototype, 'read').mockRejectedValueOnce(
      Object.assign(Error('Offline file'), { code: 'EIO' }),
    )
    expect((await provider.editions()).editions.map((e) => e.id)).toEqual([prior.id])
    expect((await provider.editions()).editions.map((e) => e.id)).toEqual([latest.id, prior.id])
  })

  it('omits an out-of-range publication without blocking access to a supported edition', async () => {
    const { provider, publish, cache } = await setup()
    const good = await publish([1])
    const other = new StagedCatalog(true)
    other.add('gp', 'active', csv([2]), epoch, 1)
    const { manifest, bytes } = await other.encode(Date.UTC(2200, 0))
    await cache.publish(await cache.load(), manifest, bytes, {})
    expect((await provider.editions()).editions.map((e) => e.id)).toEqual([good.id])
  })

  it('limits samples to twelve while counting all changed IDs and looking up unsampled IDs', async () => {
    const { provider, publish } = await setup()
    const old = await publish(Array.from({ length: 17 }, (_, i) => i + 1))
    await publish(Array.from({ length: 15 }, (_, i) => i + 50))
    const { comparison, matches } = await provider.editions('17')
    expect(comparison?.removed.total).toBe(17)
    expect(comparison?.added.total).toBe(15)
    expect(comparison?.removed.rows).toHaveLength(12)
    expect(comparison?.added.rows).toHaveLength(12)
    expect(matches).toMatchObject([{ snapshot: old.id, id: '17' }])
  })

  it('uses only retained IDs, keeps per-edition provisional flags and coalesces independent lookups', async () => {
    const { provider, publish, file } = await setup()
    const retired = await publish([1, 2])
    const first = await publish([1, 3])
    const second = await publish([1])
    const last = await publish([], [1])
    // Leave the superseded file on disk. Its absence from the ledger is authoritative.
    expect((await readFile(file(retired))).length).toBe(retired.bytes)
    const read = vi.spyOn(DiskCache.prototype, 'read')
    const [summary, one, two, three] = await Promise.all([
      provider.editions(),
      provider.editions('1'),
      provider.editions('2'),
      provider.editions('3'),
    ])
    expect(summary.editions.map((m) => m.id)).toEqual([last.id, second.id, first.id])
    expect(summary.comparison).toEqual({
      from: second.id,
      to: last.id,
      epochs: { newer: 0, older: 0, same: 0, excluded: 1 },
      added: { total: 0, rows: [] },
      removed: { total: 0, rows: [] },
    })
    expect(one.matches?.map((r) => [r.snapshot, r.provisional])).toEqual([
      [last.id, true],
      [second.id, false],
      [first.id, false],
    ])
    expect(two.matches).toEqual([])
    expect(three.matches).toMatchObject([{ snapshot: first.id, id: '3' }])
    expect(await provider.editions()).toEqual(summary)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('rechecks changed files and skips missing or corrupt editions without inventing a change', async () => {
    const { provider, publish, file } = await setup()
    const first = await publish([1])
    const middle = await publish([2])
    const latest = await publish([3])
    expect((await provider.editions()).comparison?.from).toBe(middle.id)
    const damaged = await readFile(file(middle))
    damaged[damaged.length - 3] ^= 1
    await writeFile(file(middle), damaged)
    await utimes(file(middle), new Date(epoch), new Date(epoch))
    const reduced = await provider.editions('2')
    expect(reduced.editions.map((m) => m.id)).toEqual([latest.id, first.id])
    expect(reduced.comparison).toMatchObject({ from: first.id, to: latest.id })
    expect(reduced.matches).toEqual([])
    await rm(file(latest))
    const single = await provider.editions()
    expect(single.editions.map((m) => m.id)).toEqual([first.id])
    expect(single.comparison).toBeNull()
  })

  it('rejects a digest-consistent but invalid record and never resets a damaged ledger', async () => {
    const { provider, publish, cache, cacheDir, file } = await setup()
    const good = await publish([1])
    const bad = await publish([2])
    const bytes = Buffer.from((await readFile(file(bad), 'utf8')).replace('"id":"2"', '"id":"3"'))
    const start = PUBLIC_PREFIX.length
    const hash = digest(bytes.subarray(start + 32)).slice(0, 32)
    bytes.write(hash, start)
    bad.id = `ct-${hash}`
    const ledger = await cache.load()
    await cache.publish(ledger, bad, bytes, {})
    expect(await cache.read(bad.id)).toEqual(bytes)
    const result = await provider.editions('3')
    expect(result.editions.map((m) => m.id)).toEqual([ledger.published[1].id, good.id])
    expect(result.matches).toEqual([])
    const path = join(cacheDir, 'updates.json')
    await writeFile(path, 'broken')
    await expect(provider.editions()).rejects.toThrow('ledger')
    expect(await readFile(path, 'utf8')).toBe('broken')
  })

  it('reconciles an atomic publication arriving during a scan before comparing', async () => {
    const { provider, publish } = await setup()
    await publish([1])
    const prior = await publish([2])
    const read = DiskCache.prototype.read
    let latest = ''
    vi.spyOn(DiskCache.prototype, 'read').mockImplementationOnce(async function (this: DiskCache, id) {
      const bytes = await read.call(this, id)
      latest = (await publish([3])).id
      return bytes
    })
    const result = await provider.editions('3')
    expect(result.comparison).toMatchObject({ from: prior.id, to: latest })
    expect(result.matches).toMatchObject([{ snapshot: latest, id: '3' }])
  })

  it('stops after two unstable scans and recovers once the retained files settle', async () => {
    const { provider, publish } = await setup()
    let latest = await publish([1])
    let count = 1
    const read = DiskCache.prototype.read
    const spy = vi.spyOn(DiskCache.prototype, 'read').mockImplementation(async function (
      this: DiskCache,
      id,
    ) {
      const bytes = await read.call(this, id)
      if (id === latest.id) latest = await publish([++count])
      return bytes
    })
    await expect(provider.editions()).rejects.toThrow('changed during the read')
    expect(count).toBe(3)
    spy.mockRestore()
    expect((await provider.editions()).comparison?.to).toBe(latest.id)
  })
})

import { Dirent, readFileSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProvider } from '../../server/providers'
import { DiskCache } from '../../server/providers/cache'
import { acquireLock, lockState } from '../../server/providers/lock'

vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>()
  return { ...fs, rename: vi.fn(fs.rename) }
})
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn(async () => {}) }))

const fs = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
const fail = (code: string) => Object.assign(new Error('injected failure'), { code })
let path: string

beforeEach(async () => {
  path = await mkdtemp(join(tmpdir(), 'leo-to-geo-busy-'))
})
afterEach(async () => {
  vi.resetAllMocks()
  await rm(path, { recursive: true, force: true })
})

describe('Atomic publication under local file contention', () => {
  it('recognizes a live token even if the directory entry mislabels a synced file', async () => {
    const release = await acquireLock(path)
    expect(release).toBeDefined()
    const listing = vi.spyOn(Dirent.prototype, 'isFile').mockReturnValue(false)
    try {
      expect(await lockState(path)).toBe('running')
      expect(await acquireLock(path)).toBeUndefined()
    } finally {
      listing.mockRestore()
      await release?.()
    }
    expect(await lockState(path)).toBe('absent')
  })

  it('keeps the existing ledger readable, retries the same local file and never repeats an upstream request', async () => {
    const csv = readFileSync('tests/fixtures/tiny.csv', 'utf8')
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: '2026-01-02 22:05:01 UTC' }]),
      )
      .mockResolvedValueOnce(new Response(csv))
    const provider = createProvider({
      cacheDir: path,
      debris: false,
      satcat: false,
      test: { fetch: request, now: () => Date.UTC(2026, 0, 3), minimumRows: 1 },
    })
    const attempts: string[] = []
    const codes = ['EPERM', 'EACCES', 'EBUSY']
    vi.mocked(rename).mockImplementation(async (from, to) => {
      if (basename(String(to)) === 'updates.json' && request.mock.calls.length === 2 && codes.length) {
        const ledger = JSON.parse(await readFile(String(from), 'utf8'))
        if (!ledger.pending && ledger.attempts['gp-active']?.hash) {
          const current = await new DiskCache(path).load()
          expect(current.pending).toBe('gp-active')
          expect(current.attempts['gp-active']?.hash).toBeUndefined()
          attempts.push(String(from))
          const code = codes.shift()
          if (code) throw fail(code)
        }
      }
      return fs.rename(from, to)
    })
    await provider.check()
    await provider.check()
    expect(request).toHaveBeenCalledTimes(2)
    expect(attempts).toHaveLength(3)
    expect(new Set(attempts).size).toBe(1)
    expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([20, 40, 80])
    expect(await provider.status()).toBe('CelesTrak snapshot available')
    expect((await provider.manifest())?.valid).toBe(1)
    expect((await readdir(path)).filter((p) => p.endsWith('.tmp'))).toEqual([])
  })
  it.each([
    ['EACCES', 8, 'still busy'],
    ['ENOSPC', 1, 'Could not write'],
  ] as const)('bounds retries for %s and preserves the old cache', async (code, calls, message) => {
    const cache = new DiskCache(path)
    const previous = await cache.load()
    await cache.save(previous)
    vi.mocked(rename).mockClear().mockRejectedValue(fail(code))
    await expect(cache.save({ ...previous, waiting: true })).rejects.toThrow(message)
    expect(rename).toHaveBeenCalledTimes(calls)
    expect(delay).toHaveBeenCalledTimes(calls - 1)
    expect(await cache.load()).toEqual(previous)
    expect(await readdir(path)).toEqual(['updates.json'])
  })
})

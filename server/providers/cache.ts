import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { PUBLIC_ID, PUBLIC_PREFIX, validateManifest } from '../../src/catalog/snapshot'
import type { Manifest } from '../../src/shared'
import { ProviderError } from './contracts'
import { digest, endpoints, type RejectionCounts, type RequestKey } from './data'

export interface Attempt {
  at: number
  marker?: string
  updated?: number
  hash?: string
  reviewed?: boolean
}

export interface Ledger {
  version: 1
  attempts: Partial<Record<RequestKey, Attempt>>
  counts: Partial<Record<RequestKey, number>>
  published: Manifest[]
  rejections?: Record<string, RejectionCounts>
  signature?: string
  nextCheck?: number
  config?: string
  pending?: RequestKey
  pause?: { message: string; until: number; key: RequestKey }
  waiting?: boolean
}

const hashPattern = /^[a-f0-9]{64}$/

function persistedNames(ledger: Ledger): Set<string> {
  const names = new Set(ledger.published.map((m) => `${m.id}.json`))
  for (const { hash } of Object.values(ledger.attempts)) {
    if (hash && hashPattern.test(hash)) names.add(`${hash}.data`)
  }
  return names
}

function hasCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException)?.code === code
}

export class DiskCache {
  private verified = new Map<string, { stamp: string; valid: boolean }>()

  constructor(private readonly dir: string) {}

  async load(): Promise<Ledger> {
    try {
      const value: Ledger = JSON.parse(await readFile(join(this.dir, 'updates.json'), 'utf8'))
      if (
        value.version !== 1 ||
        !value.counts ||
        typeof value.counts !== 'object' ||
        Array.isArray(value.counts) ||
        !value.attempts ||
        typeof value.attempts !== 'object' ||
        Array.isArray(value.attempts) ||
        !Array.isArray(value.published) ||
        value.published.length > 3 ||
        value.published.some(
          (m) => !PUBLIC_ID.test(validateManifest(m).id) || m.kind !== 'public' || !m.retain,
        ) ||
        Object.entries(value.counts).some(
          ([k, n]) => !Object.hasOwn(endpoints, k) || !Number.isSafeInteger(n) || n < 0,
        ) ||
        Object.entries(value.attempts).some(
          ([key, item]) =>
            !Object.hasOwn(endpoints, key) ||
            !Number.isSafeInteger(item.at) ||
            (item.updated !== undefined && !Number.isSafeInteger(item.updated)) ||
            (item.hash !== undefined && !hashPattern.test(item.hash)) ||
            (item.marker !== undefined && !hashPattern.test(item.marker)),
        ) ||
        (value.pending !== undefined && !Object.hasOwn(value.attempts, value.pending)) ||
        (value.pause !== undefined &&
          (!Number.isFinite(value.pause.until) ||
            typeof value.pause.message !== 'string' ||
            !Object.hasOwn(endpoints, value.pause.key)))
      )
        throw new Error('Invalid ledger')
      return value
    } catch (error) {
      if (hasCode(error, 'ENOENT')) {
        const entries = await readdir(this.dir).catch((e) => {
          if (hasCode(e, 'ENOENT')) return []
          throw e
        })
        const previous = entries.some((file) =>
          /^(?:[a-f0-9]{64}\.data|ct-[a-f0-9]{32}\.json)$/.test(file),
        )
        if (!previous) return { version: 1, attempts: {}, counts: {}, published: [] }
      }
      // Never reset rate limits or clear a circuit breaker on a corrupt read.
      throw new ProviderError(
        'paused',
        'CelesTrak ledger unreadable. Restore the cache before resuming.',
      )
    }
  }

  private async write(file: string, value: string | Uint8Array) {
    const tmp = join(this.dir, `${randomUUID()}.tmp`)
    const handle = await open(tmp, 'wx', 0o600)
    try {
      await handle.writeFile(value)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(tmp, join(this.dir, file))
  }

  save(ledger: Ledger) {
    return this.write('updates.json', JSON.stringify(ledger))
  }

  async storeRaw(value: Uint8Array) {
    const hash = digest(value)
    await this.write(`${hash}.data`, value)
    return hash
  }

  async raw(hash: string) {
    if (!hashPattern.test(hash)) throw new ProviderError('invalid', 'Invalid staging key')
    const body = await readFile(join(this.dir, `${hash}.data`))
    if (digest(body) !== hash) throw new ProviderError('invalid', 'Staged data changed')
    return body
  }

  async publish(ledger: Ledger, manifest: Manifest, bytes: Uint8Array, rejections: RejectionCounts) {
    if (!PUBLIC_ID.test(manifest.id) || manifest.kind !== 'public' || !manifest.retain)
      throw new ProviderError('invalid', 'Not an approved public snapshot')
    await this.write(`${manifest.id}.json`, bytes)
    // Publish the pointer only after all bytes are present and validated.
    ledger.published = [manifest, ...ledger.published.filter((m) => m.id !== manifest.id)].slice(0, 3)
    const retained: Record<string, RejectionCounts> = {}
    for (const item of ledger.published) {
      const counts = item.id === manifest.id ? rejections : ledger.rejections?.[item.id]
      if (item.rejected && counts) retained[item.id] = counts
    }
    ledger.rejections = retained
    await this.save(ledger)
  }

  async read(id: string): Promise<Uint8Array | null> {
    if (!PUBLIC_ID.test(id)) return null
    const item = (await this.load()).published.find((m) => m.id === id)
    return item ? this.readVerified(item) : null
  }

  private async readVerified(item: Manifest): Promise<Uint8Array | null> {
    const { id } = item
    try {
      const data = await readFile(join(this.dir, `${id}.json`))
      const start = PUBLIC_PREFIX.length + 32
      const prefix = Buffer.from(`{"manifest":${JSON.stringify(item)},"records":[`)
      if (
        data.length !== item.bytes ||
        !data.subarray(0, prefix.length).equals(prefix) ||
        digest(data.subarray(start)).slice(0, 32) !== id.slice(3)
      )
        return null
      return data
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return null
      throw error
    }
  }

  // Verify a version once per file change. A missing or damaged current
  // snapshot must not hide a retained predecessor that is still trustworthy.
  async available(ledger: Ledger): Promise<Manifest | null> {
    const { published } = ledger
    for (const id of this.verified.keys()) {
      if (!published.some((m) => m.id === id)) this.verified.delete(id)
    }
    for (const item of published) {
      const file = await stat(join(this.dir, `${item.id}.json`)).catch((error) => {
        if (!hasCode(error, 'ENOENT')) throw error
      })
      if (!file || file.size !== item.bytes) continue
      const stamp = `${file.mtimeMs}:${file.ctimeMs}:${JSON.stringify(item)}`
      let entry = this.verified.get(item.id)
      if (entry?.stamp !== stamp) {
        entry = { stamp, valid: Boolean(await this.readVerified(item)) }
        this.verified.set(item.id, entry)
      }
      if (entry.valid) return item
    }
    return null
  }

  async lockState(): Promise<'absent' | 'running' | 'abandoned' | 'unverified'> {
    let pid: number
    try {
      const owner = await readFile(join(this.dir, 'ingest.lock'), 'utf8')
      if (!/^[1-9]\d*$/.test(owner)) return 'unverified'
      pid = Number(owner)
    } catch (error) {
      return hasCode(error, 'ENOENT') ? 'absent' : 'unverified'
    }
    if (!Number.isSafeInteger(pid) || pid <= 0) return 'unverified'
    try {
      // Signal zero only checks for a live process. Permission errors do not
      // establish that the holder has exited and must never permit takeover.
      process.kill(pid, 0)
      return 'running'
    } catch (error) {
      return hasCode(error, 'ESRCH') ? 'abandoned' : 'unverified'
    }
  }

  async locked(resume: boolean, work: (ledger: Ledger) => Promise<void>) {
    await mkdir(this.dir, { recursive: true })
    const path = join(this.dir, 'ingest.lock')
    try {
      await this.createLock(path)
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error
      if (!resume) return
      if ((await this.lockState()) !== 'abandoned')
        throw new ProviderError('paused', 'Cannot confirm the cache lock owner has stopped')
      await unlink(path)
      await this.createLock(path)
    }
    try {
      const ledger = await this.load()
      const old = persistedNames(ledger)
      await work(ledger)
      const keep = persistedNames(ledger)
      // Delete only files this cache owned before and no longer references.
      for (const name of old) {
        if (!keep.has(name)) await unlink(join(this.dir, name)).catch(() => {})
      }
    } finally {
      await unlink(path)
    }
  }

  private async createLock(path: string) {
    const lock = await open(path, 'wx', 0o600)
    try {
      await lock.writeFile(String(process.pid))
    } finally {
      await lock.close()
    }
  }
}

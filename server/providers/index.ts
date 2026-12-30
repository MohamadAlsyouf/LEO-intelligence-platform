import { MAX_IMPORT_BYTES } from '../../src/catalog/gp'
import type { Manifest } from '../../src/shared'
import { type Attempt, DiskCache, type Ledger } from './cache'
import { type Access, ProviderError } from './contracts'
import {
  type DirectoryVersion,
  endpoints,
  type Family,
  publicGroups,
  rejectionNote,
  type RequestKey,
  StagedCatalog,
  updateMarker,
} from './data'

const hour = 3_600_000
const cooldown = 15 * 60_000
const timeout = 60_000
const cadence: Record<Family, number> = { gp: 2 * hour, satcat: 12 * hour }

// A process may have exited with the provider's response still unknown.
// Include the full request timeout before counting the recovery period.
function interruptedUntil(ledger: Ledger) {
  const attempt = ledger.pending && ledger.attempts[ledger.pending]
  return attempt ? attempt.at + timeout + cooldown : 0
}

interface Options {
  cacheDir: string
  debris: boolean | 'iridium'
  satcat: boolean
  // Dependency injection is restricted to server-side tests.
  test?: { fetch: typeof fetch; now(): number; minimumRows?: number }
}

export interface CatalogProvider {
  readonly access: Access
  /** Earliest next scheduled check in UTC milliseconds, when known. */
  check(): Promise<number | undefined>
  /** Includes an active writer in a separate local process sharing the same cache. */
  refreshing(): Promise<boolean>
  manifest(): Promise<Manifest | null>
  retains(id: string): Promise<boolean>
  read(id: string): Promise<Uint8Array | null>
  status(): Promise<string>
  resume(): Promise<void>
}

async function boundedBody(response: Response, limit: number): Promise<Buffer> {
  const size = response.headers.get('content-length')
  if (!response.body || (size && Number(size) > limit)) {
    void response.body?.cancel().catch(() => {})
    throw new ProviderError('invalid', 'Empty or oversized response')
  }
  const stream = response.body.getReader()
  let length = 0
  const chunks: Uint8Array[] = []
  for (;;) {
    const { value, done } = await stream.read()
    if (done) break
    length += value.byteLength
    if (length > limit) {
      void stream.cancel().catch(() => {})
      throw new ProviderError('invalid', 'Response exceeded its size limit')
    }
    chunks.push(value)
  }
  if (!length || (size && !response.headers.has('content-encoding') && length !== Number(size))) {
    throw new ProviderError('invalid', 'Empty or truncated response')
  }
  return Buffer.concat(chunks, length)
}

export function createProvider(options: Options): CatalogProvider {
  const cache = new DiskCache(options.cacheDir)
  const now = options.test?.now ?? Date.now
  const request = options.test?.fetch ?? fetch
  const groups = publicGroups.slice(0, options.debris === 'iridium' ? 2 : options.debris ? undefined : 1)
  // A new group can be missing from an otherwise fresh legacy cache. Reuse
  // the existing directory and per-dataset attempts on configuration changes.
  const coverage = JSON.stringify([groups, options.satcat])
  // The old scheduler stored only a GP deadline. Reconcile its cached
  // directories once, including any new SATCAT marker with groups still due.
  const config = options.satcat ? `v2:${coverage}` : coverage
  const priorConfigs = new Set([coverage])
  // The original on/off option enabled Iridium alone.
  if (options.debris !== true) {
    priorConfigs.add(JSON.stringify([options.debris === 'iridium', options.satcat]))
  }
  const families: Family[] = options.satcat ? ['gp', 'satcat'] : ['gp']
  const disabled = Boolean(process.env.CI && !options.test)
  let active: Promise<number | undefined> | undefined

  async function obtain(ledger: Ledger, family: Family, key: RequestKey, source?: DirectoryVersion) {
    const previous = ledger.attempts[key]
    if (source && previous?.updated !== undefined && source.updated < previous.updated) {
      throw new ProviderError('invalid', 'Upstream directory moved backwards')
    }
    const sameUpdate = !!source && previous?.marker === source.marker
    if (previous && (sameUpdate || now() - previous.at < cadence[family])) {
      if (!previous.hash) throw new ProviderError('paused', 'Waiting for the next upstream update')
      if (sameUpdate) previous.updated = source.updated
      return { bytes: await cache.raw(previous.hash), at: previous.at, updated: previous.updated }
    }
    // Persist the attempt before network I/O. A crash cannot result in an
    // unnoticed re-download, even between receiving a response and parsing it.
    const item: Attempt = { at: now(), ...source }
    ledger.attempts[key] = item
    ledger.pending = key
    await cache.save(ledger)
    const directory = family === key
    const response = await request(endpoints[key], {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
      headers: {
        Accept: directory ? 'application/json' : 'text/csv',
        'Accept-Encoding': 'gzip, br',
        'User-Agent': 'APSE/1.0 (local educational orbit atlas)',
      },
    })
    if (response.status !== 200) {
      // Record a known HTTP refusal promptly even if body disposal stalls.
      void response.body?.cancel().catch(() => {})
      throw new ProviderError('http', `HTTP ${response.status}`, response.status)
    }
    const bytes = await boundedBody(response, directory ? 1024 * 1024 : MAX_IMPORT_BYTES)
    item.hash = await cache.storeRaw(bytes)
    delete ledger.pending
    await cache.save(ledger)
    return { bytes, at: item.at, updated: item.updated }
  }

  function metadataDue(ledger: Ledger) {
    const directory = ledger.attempts.satcat
    return options.satcat && directory ? directory.at + cadence.satcat : Infinity
  }

  async function ingest(ledger: Ledger) {
    // We own the exclusive writer lock. An outstanding request is from an
    // interrupted job, whereas a durable stop always needs operator review.
    if (ledger.pause) return
    if (ledger.pending) {
      const until = interruptedUntil(ledger)
      if (now() < until) return until
      // Keep every attempt, time and version marker. obtain() still enforces
      // cadence and cannot replay a dataset with an unknown outcome.
      delete ledger.pending
      await cache.save(ledger)
    }
    // A schedule upgrade alone must never shorten an explicit hold.
    const keepDeadline =
      ledger.config === config || (ledger.waiting && priorConfigs.has(ledger.config ?? ''))
    if (keepDeadline && ledger.nextCheck && now() < ledger.nextCheck) return ledger.nextCheck
    const staged = new StagedCatalog()
    let deferredGroup = Infinity
    let key: RequestKey = 'gp'
    let hasPrimary = false
    const decoder = new TextDecoder('utf-8', { fatal: true })
    async function publish() {
      const validCurrent =
        ledger.published.length && (await cache.available(ledger))?.id === ledger.published[0].id
      if (validCurrent && ledger.signature === staged.signature()) return
      const { manifest, bytes } = await staged.encode(now())
      await cache.publish(ledger, manifest, bytes, staged.rejections)
      ledger.signature = staged.signature()
    }
    try {
      for (const family of families) {
        key = family
        const directory = await obtain(ledger, family, key)
        const marker = updateMarker(decoder.decode(directory.bytes), family)
        for (const group of groups) {
          key = `${family}-${group}`
          const body = await obtain(ledger, family, key, marker)
          // Groups added later can still be on their own minimum interval
          // after a new directory marker arrives. Reuse that marker when due.
          if (ledger.attempts[key]?.marker !== marker.marker) {
            deferredGroup = Math.min(deferredGroup, body.at + cadence[family])
          }
          const floor = options.test?.minimumRows ?? (group === 'active' ? 1000 : 10)
          const minimum = Math.max(floor, Math.ceil((ledger.counts[key] ?? 0) * 0.9))
          ledger.counts[key] = staged.add(
            family,
            group,
            decoder.decode(body.bytes),
            body.at,
            minimum,
            body.updated,
          )
          hasPrimary = true
        }
      }
      await publish()
      ledger.config = config
      const gpDue =
        Math.max(
          ledger.attempts.gp?.at ?? now(),
          ...groups.map((group) => ledger.attempts[`gp-${group}`]?.at ?? 0),
        ) + cadence.gp
      ledger.nextCheck = Math.min(gpDue, metadataDue(ledger), deferredGroup)
      delete ledger.waiting
      await cache.save(ledger)
    } catch (error) {
      const failure = error instanceof ProviderError ? error : null
      delete ledger.pending
      if (failure?.code === 'paused' || ledger.attempts[key]?.reviewed) {
        ledger.waiting = true
        const family = key.startsWith('gp') ? 'gp' : 'satcat'
        const due = (ledger.attempts[key]?.at ?? 0) + cadence[family]
        ledger.nextCheck = due > now() ? due : now() + hour
        ledger.config = config
      } else {
        // Never expose server exception strings, credentials, URL parameters
        // or provider response bodies in operator or client diagnostics.
        const detail =
          failure?.message ??
          (ledger.attempts[key]?.hash
            ? 'Could not validate the cached response'
            : 'Network or cache error')
        const until = now() + (failure?.status === 500 || failure?.status === 503 ? cooldown : 0)
        ledger.pause = { message: `${key} — ${detail}`, until, key }
      }
      await cache.save(ledger)
      // A first install may still use valid GP if an optional source failed.
      // An existing snapshot is never replaced by a partial refresh.
      if (hasPrimary && !ledger.published.length && key !== 'gp-active') {
        await publish()
        await cache.save(ledger)
      }
    }
    return ledger.pause ? undefined : ledger.nextCheck
  }

  return {
    access: {
      provider: 'CelesTrak',
      status: 'configured',
      readOnly: true,
      capabilities: { bulkGP: true, searchByNorad: false, state: false, tle: false, ephemeris: false },
      permissions: { display: 'local', localCache: true, redistribute: false },
    },
    check() {
      if (disabled) return Promise.resolve(undefined)
      active ??= cache
        .locked(false, ingest)
        .then(async (next) => {
          // A second process may exit during its update. Inspect its state
          // again soon without disturbing the writer or bypassing cadence.
          if (next === undefined && (await cache.lockState()) === 'running') return now() + timeout
          return next
        })
        .finally(() => {
          active = undefined
        })
      return active
    },
    async refreshing() {
      return Boolean(active) || (await cache.lockState()) === 'running'
    },
    async manifest() {
      try {
        return await cache.available(await cache.load())
      } catch {
        return null
      }
    },
    async retains(id) {
      return (await cache.load()).published.some((m) => m.id === id && m.retain)
    },
    read(id) {
      return cache.read(id)
    },
    async status() {
      if (disabled) return 'Public updates disabled in CI'
      const ledger = await cache.load().catch(() => null)
      if (!ledger) return 'CelesTrak paused. Restore the unreadable update ledger before resuming.'
      const { pause, pending, published, waiting } = ledger
      const lock = await cache.lockState()
      const current = published.length ? await cache.available(ledger).catch(() => null) : null
      const report = (message: string) => {
        if (!current?.rejected) return message
        const reasons = ledger.rejections?.[current.id]
        const prefix = message.endsWith('.') ? message : `${message}.`
        return prefix + rejectionNote(current.rejected, reasons, 300 - prefix.length)
      }
      if (pause) {
        const when = now() < pause.until ? ` after ${new Date(pause.until).toISOString()}` : ''
        const abandoned = lock === 'abandoned' ? ' Abandoned cache lock.' : ''
        return report(
          `CelesTrak paused. ${pause.message}.${abandoned} Operator review and manual resume required${when}.`,
        )
      }
      if (lock === 'unverified')
        return report(
          'CelesTrak paused. Cannot verify the cache lock owner. Check the ingestion job and disk access.',
        )
      if (lock === 'running') return report('CelesTrak update in progress.')
      if (pending) {
        const until = interruptedUntil(ledger)
        const when = now() < until ? ` after ${new Date(until).toISOString()}` : ''
        return report(`CelesTrak update interrupted. Automatic recovery on the next check${when}.`)
      }
      if (lock === 'abandoned')
        return report('Abandoned cache lock. Automatic recovery on the next CelesTrak check.')
      if (waiting) return report('Waiting for the next CelesTrak update')
      if (published.length) {
        if (!current) return 'No intact CelesTrak cache. Verify disk access and snapshot files.'
        if (current.id !== published[0].id)
          return report('Latest file unavailable. Using an earlier verified CelesTrak snapshot.')
      }
      return published.length
        ? report('CelesTrak snapshot available')
        : 'Waiting for the first CelesTrak snapshot'
    },
    resume() {
      return cache.locked(true, async (ledger) => {
        const key = ledger.pause?.key ?? ledger.pending
        if (!key) return
        const item = ledger.attempts[key]
        const until = ledger.pause?.until ?? interruptedUntil(ledger)
        if (now() < until)
          throw new ProviderError('paused', `Do not resume before ${new Date(until).toISOString()}`)
        if (item) item.reviewed = true
        delete ledger.pause
        delete ledger.pending
        delete ledger.nextCheck
        await cache.save(ledger)
      })
    },
  }
}

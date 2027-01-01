import { MAX_IMPORT_BYTES } from '../../src/catalog/gp'
import type { EditionHistory } from '../../src/editions'
import type { Manifest } from '../../src/shared'
import { type Attempt, DiskCache, type Ledger } from './cache'
import { type Access, ProviderError } from './contracts'
import {
  broadGroups,
  type DirectoryVersion,
  endpoints,
  type Family,
  type GPGroup,
  publicGroups,
  type RequestKey,
  rejectionNote,
  StagedCatalog,
  updateMarker,
} from './data'
import { editionReader } from './editions'
import { spaceTrack } from './sattrack'
import { boundedBody } from './transfer'

const hour = 3_600_000
const cooldown = 15 * 60_000
const timeout = 60_000
const gpMinimum: Partial<Record<GPGroup, number>> = {
  active: 1000,
  'rocket-bodies': 1000,
  debris: 5000,
  cosmos: 1000,
  // Only a few Vela satellites still have published elements.
  vela: 1,
}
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
  catalog?: 'public' | 'groups'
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
  editions(object?: string): Promise<EditionHistory>
  retains(id: string): Promise<boolean>
  read(id: string): Promise<Uint8Array | null>
  status(): Promise<string>
  resume(): Promise<void>
}

export function createProvider(options: Options): CatalogProvider {
  const cache = new DiskCache(options.cacheDir)
  const now = options.test?.now ?? Date.now
  const request = options.test?.fetch ?? fetch
  const broad = options.catalog !== 'groups' && options.debris === true && options.satcat
  const limited = publicGroups.slice(
    0,
    options.debris === 'iridium' ? 2 : options.debris ? undefined : 1,
  )
  const groups: readonly GPGroup[] = broad ? broadGroups : limited
  // A new group can be missing from an otherwise fresh legacy cache. Reuse
  // the existing directory and per-dataset attempts on configuration changes.
  const coverage = JSON.stringify([groups, options.satcat])
  // The old scheduler stored only a GP deadline. Reconcile its cached
  // directories once, including any new SATCAT marker with groups still due.
  const config = broad ? `public-v3:${coverage}` : options.satcat ? `v2:${coverage}` : coverage
  const priorConfigs = new Set([coverage])
  if (broad) {
    priorConfigs.add(`public-v1:${coverage}`)
    priorConfigs.add(`public-v2:${coverage}`)
  }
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
        // The bulk SATCAT is a static download and may be served as a
        // spreadsheet or binary attachment. Validate its CSV contents below.
        Accept: directory ? 'application/json' : key === 'satcat-full' ? '*/*' : 'text/csv',
        'Accept-Encoding': 'gzip, br',
        'User-Agent': 'LEO-to-GEO/1.0 (local educational orbit atlas)',
      },
    }).catch((error: unknown) => {
      // A directory probe can lose its connection before any HTTP response.
      // Keep the attempt and wait its full interval. Refusals, bad content
      // and storage failures still take the operator-review path below.
      if (
        directory &&
        (error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError'))
      )
        throw new ProviderError('paused', 'Waiting for the next directory check')
      throw error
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
    const staged = new StagedCatalog(broad)
    const bulk = broad
      ? await spaceTrack(cache, ledger, request, now, options.test?.minimumRows)
      : undefined
    // A retained ledger entry may point at a missing or damaged file. Only
    // verify the saved editions if needed, once per locked ingestion.
    let retained: Promise<Manifest | null> | undefined
    const available = () => (retained ??= cache.available(ledger))
    // Don't replace a validated mixed snapshot or block other checks on a
    // missing local bulk file. Recover the raw export at its next interval.
    if (broad && !bulk && ledger.published[0]?.catalog?.satTrack && (await available())) {
      ledger.nextCheck = ledger.bulk?.sattrack?.due ?? now() + hour
      await cache.save(ledger)
      return ledger.nextCheck
    }
    let merged = false
    function mergeBulk() {
      if (bulk && !merged) {
        staged.mergeBulk(bulk.data, bulk.fetched)
        merged = true
      }
    }
    let deferredGroup = Infinity
    let deferredCoverage = false
    let key: RequestKey = 'gp'
    let hasPrimary = false
    let publishing = false
    const decoder = new TextDecoder('utf-8', { fatal: true })
    async function publish() {
      const signature = staged.signature()
      if (
        ledger.signature === signature &&
        ledger.published.length &&
        (await available())?.id === ledger.published[0].id
      )
        return
      publishing = true
      const { manifest, bytes } = await staged.encode(now())
      await cache.publish(ledger, manifest, bytes, staged.rejections)
      ledger.signature = signature
    }
    async function restoreMetadata() {
      if (!broad || key === 'satcat-full') return
      const prior = ledger.attempts['satcat-full']
      const count = ledger.counts['satcat-full']
      if (
        !prior?.hash ||
        !count ||
        !ledger.published.some((m) => m.metadataTime === prior.at && m.catalog?.satcatRows === count)
      )
        return
      // Reuse only an accepted, digest-checked directory. In particular,
      // keep known reentries out of surviving GP without a provider call.
      try {
        const raw = await cache.raw(prior.hash)
        staged.fullCatalog(decoder.decode(raw), prior.at, count, prior.updated)
      } catch {
        // A missing file or unsuitable join still permits GP-only recovery.
      }
    }
    try {
      for (const family of families) {
        key = family
        const existing = ledger.attempts[family]
        const directory = await obtain(ledger, family, key)
        const marker = updateMarker(decoder.decode(directory.bytes), family)
        // A SATCAT wake or a missing bulk export can occur between an
        // upgrade and the next GP check. Keep unattempted groups deferred
        // until the directory itself is checked again.
        let gpGroups: readonly GPGroup[] = groups
        if (
          family === 'gp' &&
          broad &&
          existing?.at === directory.at &&
          now() - marker.updated >= cadence.gp &&
          groups.some((group) => !ledger.attempts[`gp-${group}`])
        ) {
          deferredCoverage = true
          // Keep every prior attempt, including unsuccessful or deferred
          // batches. Only obtain() can decide whether to reuse them or wait.
          const attempted = groups.filter((group) => ledger.attempts[`gp-${group}`])
          if (!attempted.length) throw new ProviderError('paused', 'Waiting for a fresh GP directory')
          const legacy = publicGroups.filter((group) => {
            const attempt = ledger.attempts[`gp-${group}`]
            return group !== 'active' && attempt?.hash && attempt.marker === marker.marker
          })
          gpGroups = [...attempted, ...legacy]
        }
        const datasets = family === 'gp' ? gpGroups : broad ? (['full'] as const) : limited
        for (const group of datasets) {
          key = (family === 'gp' ? `gp-${group}` : `satcat-${group}`) as RequestKey
          const body = await obtain(ledger, family, key, marker)
          // Groups added later can still be on their own minimum interval
          // after a new directory marker arrives. Reuse that marker when due.
          if (ledger.attempts[key]?.marker !== marker.marker) {
            deferredGroup = Math.min(deferredGroup, body.at + cadence[family])
          }
          const floor =
            options.test?.minimumRows ?? (group === 'full' ? 40_000 : (gpMinimum[group] ?? 10))
          const prior = ledger.counts[key] ?? 0
          // Small historical families can lose one object as its epoch ages
          // out of GP. Reject empty and sharply truncated responses.
          const minimum = Math.max(floor, Math.min(prior - 1, Math.ceil(prior * 0.9)))
          ledger.counts[key] =
            group === 'full'
              ? staged.fullCatalog(decoder.decode(body.bytes), body.at, minimum, body.updated)
              : staged.add(family, group, decoder.decode(body.bytes), body.at, minimum, body.updated)
          hasPrimary = true
        }
        if (family === 'gp') mergeBulk()
      }
      // Missing both the new groups and the bulk source is a partial
      // upgrade. Keep any healthy edition until the next GP check.
      if (!deferredCoverage || bulk || !(await available())) await publish()
      ledger.config = config
      const directoryAt = ledger.attempts.gp?.at ?? now()
      // Don't re-encode multiple full editions for staggered downloads
      // within the same batch. Later added groups keep their own hold.
      const batch = groups
        .map((group) => ledger.attempts[`gp-${group}`]?.at ?? 0)
        .filter((at) => !broad || at <= directoryAt + 15 * 60_000)
      const gpDue = Math.max(directoryAt, ledger.attempts['gp-active']?.at ?? 0, ...batch) + cadence.gp
      const bulkDue = broad ? (ledger.bulk?.sattrack?.due ?? Infinity) : Infinity
      ledger.nextCheck = Math.min(gpDue, metadataDue(ledger), deferredGroup, bulkDue)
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
      // A partial refresh can restore service on first install or after
      // every retained file was lost. Never displace an intact predecessor.
      if (!publishing && (bulk || (hasPrimary && key !== 'gp-active')) && !(await available())) {
        mergeBulk()
        await restoreMetadata()
        await publish()
        await cache.save(ledger)
      }
    }
    return ledger.pause ? undefined : ledger.nextCheck
  }

  return {
    access: {
      provider: broad ? 'CelesTrak + SatTrack' : 'CelesTrak',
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
    editions: editionReader(cache, options.cacheDir),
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
      if (waiting) {
        const missing = families.find((key) => ledger.attempts[key] && !ledger.attempts[key]?.hash)
        if (missing && ledger.nextCheck)
          return report(
            `CelesTrak ${missing} directory unavailable. Automatic check due ${new Date(ledger.nextCheck).toISOString()}.`,
          )
        return report('Waiting for the next CelesTrak update')
      }
      const supplement = broad ? ledger.bulk?.sattrack : undefined
      if (supplement?.issue && current) {
        const why = supplement.status ? ` (HTTP ${supplement.status})` : ''
        return report(
          `SatTrack update unavailable${why}. ${current.catalog?.satTrack ? 'Using the previous Space-Track export.' : 'CelesTrak coverage only.'}`,
        )
      }
      if (published.length) {
        if (!current) return 'No intact CelesTrak cache. Verify disk access and snapshot files.'
        if (current.id !== published[0].id)
          return report('Latest file unavailable. Using an earlier verified CelesTrak snapshot.')
      }
      return published.length
        ? report(
            current?.catalog?.satTrack
              ? 'CelesTrak and SatTrack snapshot available'
              : 'CelesTrak snapshot available',
          )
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

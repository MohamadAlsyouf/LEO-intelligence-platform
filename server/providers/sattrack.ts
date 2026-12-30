import type { BulkAttempt, DiskCache, Ledger } from './cache'
import { ProviderError } from './contracts'
import { type BulkCatalog, parseBulk } from './expanded'
import { boundedBody } from './transfer'

export const satTrackEndpoint = 'https://www.sattrackapp.com/data/v1/objects/latest.json'
const interval = 6 * 3600_000

function retryAt(raw: string | null, now: number) {
  if (!raw) return 0
  const until = /^\d+$/.test(raw) ? now + Number(raw) * 1000 : Date.parse(raw)
  return Number.isSafeInteger(until) ? until : 0
}

// Called under the same writer lock as the CelesTrak job. SatTrack publishes
// each run as one object export. Cache only a complete, validated release.
export async function spaceTrack(
  cache: DiskCache,
  ledger: Ledger,
  request: typeof fetch,
  now: () => number,
  floor = 20_000,
): Promise<{ data: BulkCatalog; fetched: number } | undefined> {
  ledger.bulk ??= {}
  const bulk = ledger.bulk
  const prior = bulk.sattrack
  const minimum = Math.max(floor, Math.ceil((prior?.count ?? 0) * 0.9))
  const cached = async () => {
    const item = bulk.sattrack
    if (!prior?.raw || !item) return
    try {
      const data = parseBulk(await cache.raw(prior.raw), minimum)
      item.published ??= data.published
      item.count ??= data.rows
      item.accepted ??= prior.at
      return { data, fetched: item.accepted }
    } catch {
      // Keep the validated publication available. A lost raw file cannot
      // satisfy a 304, so request a full copy at the next regular interval.
      delete item.raw
      delete item.etag
      item.issue = 'invalid'
      await cache.save(ledger)
    }
  }
  if (prior && now() < prior.due) return cached()
  // Check the file's digest before advertising a local copy to the server.
  if (prior?.raw && prior.etag) {
    try {
      await cache.raw(prior.raw)
    } catch {
      delete prior.raw
      delete prior.etag
    }
  }
  const at = now()
  const item: BulkAttempt = {
    ...prior,
    at,
    due: at + interval,
    issue: 'interrupted',
    status: undefined,
    accepted: prior?.accepted ?? (prior?.raw ? prior.at : undefined),
  }
  bulk.sattrack = item
  await cache.save(ledger)
  let result: { data: BulkCatalog; fetched: number } | undefined
  let received = false
  try {
    const response = await request(satTrackEndpoint, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(120_000),
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, br',
        'User-Agent': 'LEO-to-GEO/1.0 (local educational orbit atlas)',
        ...(prior?.raw && prior.etag && { 'If-None-Match': prior.etag }),
      },
    })
    received = true
    if (response.status === 304 && prior?.raw && prior.etag) {
      delete item.issue
    } else if (response.status !== 200) {
      void response.body?.cancel().catch(() => {})
      item.issue = 'http'
      if (response.status >= 100 && response.status <= 599) item.status = response.status
      item.due = Math.max(item.due, retryAt(response.headers.get('retry-after'), now()))
    } else {
      // The expanded JSON carries additional fields that the 32 MiB import
      // path does not need. Bound the decompressed bytes independently.
      const raw = await boundedBody(response, 128 * 1024 * 1024)
      const data = parseBulk(raw, minimum)
      if ((prior?.published && data.published < prior.published) || data.published > now() + 5 * 60_000)
        throw new ProviderError('invalid', 'Unexpected SatTrack publication time')
      const tag = response.headers.get('etag')
      const hash = await cache.storeRaw(raw)
      item.raw = hash
      item.etag = tag && /^(?:W\/)?"[\x21\x23-\x7e]{0,200}"$/.test(tag) ? tag : undefined
      item.published = data.published
      item.count = data.rows
      item.accepted = prior?.raw === hash ? (prior.accepted ?? prior.at) : at
      delete item.issue
      result = { data, fetched: item.accepted }
    }
  } catch {
    item.issue = received ? 'invalid' : 'network'
  }
  await cache.save(ledger)
  return result ?? cached()
}

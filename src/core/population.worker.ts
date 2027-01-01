import type { SatRec } from 'satellite.js'
import { MAX_IMPORT_BYTES, MAX_SNAPSHOT_BYTES, parseGPStream, validatePublicBytes } from '../catalog'
import { createOrbit, meanOrbit, stateInto } from '../physics'
import type { Entry, Snapshot } from '../shared'
import type { Source, WorkerReply, WorkerRequest } from './buffers'
import { cachedSnapshot, discardBrokenCopy, saveSnapshot } from './cache'
import { catalogIndex } from './catalog-index'
import { BENCH_SEED, DEMO_UTC, fromRecords, generated, historySample } from './generate'
import { SPAN } from './policy'

const port = self as unknown as DedicatedWorkerGlobalScope
const send = (message: WorkerReply, transfer: Transferable[] = []) => port.postMessage(message, transfer)
const satellites: SatRec[] = []
const epochs: number[] = []
const pool: Float32Array[] = []
let edge: { t: number; buffer: Float32Array } | undefined
let seek = 0
let catalog = 0
type Job = Extract<WorkerRequest, { type: 'advance' }>
let pending: Job | undefined
let running = false
const issues: string[] = []
let storeAfterIndex: Uint8Array | undefined

async function storedPublic(id: string) {
  const saved = await cachedSnapshot()
  if (!saved || saved.id !== id) throw Error('The stored snapshot is unavailable.')
  try {
    const snapshot = await validatePublicBytes(saved.bytes, id)
    // Migrate a prior offline copy only after the usual validation and indexing.
    if (saved.previous && snapshot.manifest.retain) storeAfterIndex = saved.bytes
    return snapshot
  } catch (error) {
    if (globalThis.crypto?.subtle && saved.bytes instanceof Uint8Array)
      await discardBrokenCopy(saved).catch(() => {})
    throw error
  }
}

async function load(source: Source): Promise<Snapshot> {
  switch (source.kind) {
    case 'demo':
      return generated(4800, false, true, source.id)
    case 'historical':
      return historySample()
    case 'benchmark': {
      if (!source.wire) return generated(source.count, true, source.count === 100000)
      const response = await fetch('/api/benchmark.csv', {
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      })
      if (!response.ok || !response.body)
        throw Error('The transfer benchmark requires the local benchmark runner.')
      const { records, rejected, bytes } = await parseGPStream(response.body, 'Synthetic benchmark')
      if (rejected || records.length !== source.count) throw Error('Incomplete benchmark snapshot.')
      return fromRecords(
        records,
        {
          kind: 'benchmark',
          id: `bench-wire-${BENCH_SEED}`,
          source: 'Synthetic benchmark',
          coverage: 'Generated GP CSV · 30,000 LEO test objects',
          fetched: DEMO_UTC,
        },
        0,
        bytes,
      )
    }
    case 'import': {
      if (source.file.size > MAX_IMPORT_BYTES) throw Error('File exceeds the 32 MiB import limit.')
      const { records, rejected, reasons } = await parseGPStream(source.file.stream(), 'Local import')
      if (!records.length)
        throw Error('No usable GP elements. Check the CSV or OMM JSON fields and frame.')
      for (const [reason, n] of Object.entries(reasons)) issues.push(`${n} × ${reason}`)
      return fromRecords(
        records,
        {
          kind: 'import',
          id: `local-${crypto.randomUUID()}`,
          source: 'Local import',
          fetched: Date.now(),
          coverage: 'Private GP file · this tab only',
        },
        rejected,
        source.file.size,
      )
    }
    case 'public': {
      if (!/^ct-[0-9a-f]{32}$/.test(source.id)) throw Error('Invalid public snapshot ID.')
      if (source.cached) return storedPublic(source.id)
      if (source.preferStored) {
        const saved = await storedPublic(source.id).catch(() => undefined)
        if (saved) return saved
      }
      const url = source.bundled ? `/catalog/${source.id}.bin` : `/api/snapshots/${source.id}`
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
        redirect: 'error',
      })
      if (!response.ok) throw Error(`Snapshot unavailable (HTTP ${response.status}).`)
      if (Number(response.headers.get('Content-Length')) > MAX_SNAPSHOT_BYTES)
        throw Error('Snapshot too large.')
      // Pages serves the self-contained backup as gzip bytes even if the
      // API is down. Both paths must pass the same content and schema checks.
      const body =
        source.bundled && response.body
          ? new Response(response.body.pipeThrough(new DecompressionStream('gzip')))
          : response
      const bytes = new Uint8Array(await body.arrayBuffer())
      const snapshot = await validatePublicBytes(bytes, source.id)
      if (snapshot.manifest.retain && !source.readOnly) storeAfterIndex = bytes
      return snapshot
    }
  }
}

async function index(source: Source) {
  const { manifest, records, directory } = await load(source)
  const entries: Entry[] = []
  let sent = 0
  for (const record of records) {
    try {
      const orbit = meanOrbit(record)
      const sat = createOrbit(record)
      satellites.push(sat)
      epochs.push(record.epoch)
      entries.push(Object.assign(record, orbit))
    } catch {
      continue
    }
    if (entries.length - sent >= 768) {
      send({ type: 'entries', catalog, entries: entries.slice(sent) })
      sent = entries.length
    }
  }
  if (!satellites.length) throw Error('No valid orbits in this snapshot.')
  if (satellites.length < records.length)
    issues.push(`${String(records.length - satellites.length)} orbits failed SGP4 initialization.`)
  if (sent < entries.length) send({ type: 'entries', catalog, entries: entries.slice(sent) })
  // A full SATCAT directory can be larger than the orbital population.
  // Bound each main-thread deserialization, as we do for the tracked rows.
  if (directory) {
    for (let i = 0; i < directory.length; i += 1024) {
      send({ type: 'listings', catalog, listings: directory.slice(i, i + 1024) })
    }
  }
  const index = catalogIndex(entries)
  if (storeAfterIndex) {
    await saveSnapshot(manifest, storeAfterIndex).catch(() =>
      issues.push('Local snapshot storage unavailable.'),
    )
    storeAfterIndex = undefined
  }
  send({ type: 'ready', catalog, manifest, issues, index }, [index.byName.buffer])
}

const acquire = () => pool.pop() ?? new Float32Array(satellites.length * 6)
function release(data: Float32Array) {
  if (pool.length < 6 && data.length === satellites.length * 6) pool.push(data)
}
// Yield to cancellation without nested timer clamping.
const tasks = new MessageChannel()
const yieldJob = () =>
  new Promise<void>((resolve) => {
    tasks.port1.onmessage = () => resolve()
    tasks.port2.postMessage(null)
  })

async function produce(job: Job) {
  const before = performance.now()
  const { start, end, reverse } = job
  const limit = SPAN + (end - start)
  const a = acquire()
  const b = acquire()
  const reuseA = edge?.t === start
  const reuseB = edge?.t === end
  if (edge && reuseA) a.set(edge.buffer)
  if (edge && reuseB) b.set(edge.buffer)
  for (let i = 0; i < satellites.length; i++) {
    if (i && (i & 4095) === 0) {
      await yieldJob()
      if (seek !== job.seek) {
        release(a)
        release(b)
        return
      }
    }
    const sat = satellites[i]
    const at = i * 6
    // One guard interval supports Hermite pairs that straddle a model limit.
    // Only the actual display instant decides visibility, in membership().
    if (!reuseA) {
      if (Math.abs(epochs[i] - start) <= limit) stateInto(sat, start, a, at)
      else a.fill(Number.NaN, at, at + 6)
    }
    if (!reuseB) {
      if (Math.abs(epochs[i] - end) <= limit) stateInto(sat, end, b, at)
      else b.fill(Number.NaN, at, at + 6)
    }
  }
  edge ??= { t: 0, buffer: acquire() }
  edge.t = reverse ? start : end
  edge.buffer.set(reverse ? a : b)
  send({ type: 'pair', catalog, seek: job.seek, start, end, a, b, ms: performance.now() - before }, [
    a.buffer,
    b.buffer,
  ])
}

async function drain() {
  if (running) return
  running = true
  try {
    while (pending) {
      const next = pending
      pending = undefined
      if (next.seek === seek) await produce(next)
    }
  } finally {
    running = false
  }
}

function fail(err: unknown) {
  send({
    type: 'error',
    catalog,
    message: err instanceof Error ? err.message : 'Catalog processing failed.',
  })
}
port.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  switch (data.type) {
    case 'load':
      catalog = data.catalog
      index(data.source).catch(fail)
      break
    case 'release':
      release(data.data)
      break
    case 'cancel':
      seek = data.seek
      pending = undefined
      break
    case 'advance':
      if (data.catalog !== catalog || data.seek < seek) return
      seek = data.seek
      pending = data
      drain().catch(fail)
      break
  }
}

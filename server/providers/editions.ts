import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { provisional } from '../../src/catalog/origins'
import { validateSnapshot } from '../../src/catalog/snapshot'
import { replayInstant, samePiece } from '../../src/editions'
import type { Change, ChangeSet, Edition, EditionHistory, EditionMatch } from '../../src/editions'
import type { CatalogListing, Manifest } from '../../src/shared'
import { DiskCache, retryBusy } from './cache'

type Track = Omit<EditionMatch, 'snapshot'>
type Saved = {
  edition: Edition
  tracks: Map<string, Track>
  directory: Map<string, Pick<CatalogListing, 'id' | 'designator' | 'category' | 'state'>>
}

// DiskCache.read verifies the exact retained manifest, byte count and digest.
// Validate the decoded records too, then release the bytes and orbital data.
function project(bytes: Uint8Array, expected: Manifest): Saved {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const { manifest, records, directory } = validateSnapshot(JSON.parse(text))
  if (JSON.stringify(manifest) !== JSON.stringify(expected)) throw Error('Unexpected edition manifest')
  const { id, generated, valid } = manifest
  if (!replayInstant(generated)) throw Error('Edition time out of range')
  const tracks = new Map<string, Track>()
  for (const record of records) {
    const { id, name, designator, category, epoch } = record
    if (!replayInstant(epoch)) throw Error('Edition epoch out of range')
    tracks.set(id, { id, name, designator, category, epoch, provisional: provisional(record) })
  }
  const states: Saved['directory'] = new Map()
  for (const { id, designator, category, state } of directory ?? [])
    states.set(id, { id, designator, category, state })
  return { edition: { id, generated, valid }, tracks, directory: states }
}

// A difference describes published GP membership. A missing ID alone says
// nothing about launch, decay or whether a provisional ID was reassigned.
function changes(withGP: Saved, withoutGP: Saved): ChangeSet {
  const rows: Change[] = []
  let total = 0
  for (const [id, track] of withGP.tracks) {
    if (withoutGP.tracks.has(id)) continue
    total++
    if (rows.length < 12) {
      const row = withoutGP.directory.get(id)
      const state = !row ? 'absent' : samePiece(track, row) ? row.state : 'unconfirmed'
      rows.push({ ...track, state })
    }
  }
  return { total, rows }
}

function compareEpochs(to: Saved, from: Saved) {
  const totals = { newer: 0, older: 0, same: 0, excluded: 0 }
  const subsecond = { newer: 0, older: 0 }
  for (const [id, next] of to.tracks) {
    const prior = from.tracks.get(id)
    if (!prior) continue
    if (!samePiece(next, prior)) totals.excluded++
    else if (next.epoch === prior.epoch) totals.same++
    else {
      // Reissued GP sets can differ by a fraction of a millisecond. Preserve
      // the exact comparison and identify small shifts within each count.
      const delta = next.epoch - prior.epoch
      const direction = delta > 0 ? 'newer' : 'older'
      totals[direction]++
      if (Math.abs(delta) < 1000) subsecond[direction]++
    }
  }
  return subsecond.newer || subsecond.older ? { epochs: totals, subsecond } : { epochs: totals }
}

// Keep the object lookup local to each file. Two integer arrays and one
// string avoid cloning 100,000 nested objects onto the HTTP event loop.
// Offsets use JS string units, including when names contain Unicode.
function pack(tracks: Map<string, Track>) {
  const ids = new Uint32Array(tracks.size)
  const offsets = new Uint32Array(tracks.size + 1)
  let i = 0
  let text = ''
  for (const row of tracks.values()) {
    ids[i] = Number(row.id)
    text += JSON.stringify(row)
    offsets[++i] = text.length
  }
  return { ids, offsets, text }
}

function lookup({ ids, offsets, text }: ReturnType<typeof pack>, id: string): Track | undefined {
  const i = ids.indexOf(Number(id))
  if (i < 0) return
  const track: Track = JSON.parse(text.slice(offsets[i], offsets[i + 1]))
  return track.id === id ? track : undefined
}

function summarize(saved: Saved[]) {
  const [to, from] = saved
  const history: EditionHistory = {
    editions: saved.map((s) => s.edition),
    comparison:
      from && to
        ? {
            from: from.edition.id,
            to: to.edition.id,
            added: changes(to, from),
            removed: changes(from, to),
            ...compareEpochs(to, from),
          }
        : null,
  }
  return { history, tracks: saved.map((s) => pack(s.tracks)) }
}

type Index = ReturnType<typeof summarize>

// Skip a single unavailable file. A bad ledger or an unexpected exception
// must still fail the request, never reset the publication history.
function unavailable(error: unknown) {
  const code = (error as NodeJS.ErrnoException)?.code
  if (
    ['ENOENT', 'EBUSY', 'EPERM', 'EACCES', 'EIO', 'EISDIR', 'ESTALE', 'ETIMEDOUT'].includes(code ?? '')
  )
    return null
  throw error
}

export async function indexEditions(source: DiskCache | string, files: Manifest[]): Promise<Index> {
  const cache = typeof source === 'string' ? new DiskCache(source) : source
  const saved: Saved[] = []
  for (const manifest of files) {
    const bytes = await cache.read(manifest.id).catch(unavailable)
    if (!bytes) continue
    try {
      saved.push(project(bytes, manifest))
    } catch {
      // Other intact editions remain usable if a record fails validation.
    }
  }
  return summarize(saved)
}

// Parsing three large offline files on the HTTP thread can stall manifest
// requests. Only transfer identities and the summary back to that thread.
async function scanFiles(cache: DiskCache, dir: string, files: Manifest[]): Promise<Index> {
  if (files.reduce((sum, m) => sum + m.bytes, 0) < 1024 * 1024) return indexEditions(cache, files)
  const worker = new Worker(new URL('./edition-worker.mjs', import.meta.url), {
    workerData: { dir, files },
    execArgv: [],
  })
  return new Promise<Index>((resolve, reject) => {
    // A blocked cloud-synced file should not trap every subsequent lookup.
    const timer = setTimeout(() => {
      reject(Error('Edition reader timed out'))
      void worker.terminate()
    }, 22_000).unref()
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(Error('Edition reader stopped before returning a result'))
    })
  })
}

// No scan on startup or manifest polls. Concurrent lookups share a scan and
// keep only the three compact identity maps briefly, never the source files.
export function editionReader(cache: DiskCache, dir: string) {
  let active: Promise<Index> | undefined
  let savedIndex: { key: string; index: Index; expiry: NodeJS.Timeout } | undefined

  async function retained() {
    const { published } = await cache.load()
    const files: { manifest: Manifest; stamp: string }[] = []
    for (const manifest of published) {
      if (files.some((file) => file.manifest.id === manifest.id)) continue
      const info = await retryBusy(() => stat(join(dir, `${manifest.id}.json`), { bigint: true })).catch(
        unavailable,
      )
      if (!info?.isFile() || info.size !== BigInt(manifest.bytes)) continue
      const stamp = `${info.dev}:${info.ino}:${info.mtimeNs}:${info.ctimeNs}`
      files.push({ manifest, stamp })
    }
    files.sort((a, b) => b.manifest.generated - a.manifest.generated)
    return { files, key: JSON.stringify(files) }
  }

  async function scan(): Promise<Index> {
    // A writer may have atomically published a new edition during a read.
    // Retry one local scan instead of reporting a comparison across sets.
    let current = await retained()
    for (let attempt = 0; attempt < 2; attempt++) {
      if (savedIndex?.key === current.key) return savedIndex.index
      const index = await scanFiles(
        cache,
        dir,
        current.files.map((f) => f.manifest),
      )
      const after = await retained()
      if (current.key === after.key) {
        if (index.history.editions.length !== current.files.length) return index
        clearTimeout(savedIndex?.expiry)
        const expiry = setTimeout(() => {
          savedIndex = undefined
        }, 120_000).unref()
        savedIndex = { key: current.key, index, expiry }
        return index
      }
      current = after
    }
    throw Error('Saved editions changed during the read')
  }

  return async (object?: string): Promise<EditionHistory> => {
    active ??= scan().finally(() => {
      active = undefined
    })
    const { history, tracks } = await active
    if (object === undefined) return history
    const matches: EditionMatch[] = []
    for (const [i, rows] of tracks.entries()) {
      const row = lookup(rows, object)
      if (row) matches.push({ snapshot: history.editions[i].id, ...row })
    }
    return { ...history, matches }
  }
}

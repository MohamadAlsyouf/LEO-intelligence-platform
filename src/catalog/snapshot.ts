import { categories, type GPRecord, type Manifest, type Snapshot } from '../shared'
import { epochMs, MAX_RECORDS, normalizeOmm, ownerCode } from './gp'

export const PUBLIC_ID = /^ct-[0-9a-f]{32}$/
export const PUBLIC_PREFIX = '{"manifest":{"id":"ct-'
export const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024

function label(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    !!value.trim() &&
    value.length <= max &&
    !/[\p{Cc}\p{Bidi_Control}]/u.test(value)
  )
}

function instant(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15
}

function count(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function validateManifest(value: unknown): Manifest {
  const m = value as Partial<Manifest> | null
  if (
    m?.version !== 1 ||
    !label(m.id, 96) ||
    !/^[a-zA-Z0-9_-]+$/.test(m.id) ||
    !m.kind ||
    !['public', 'demo', 'historical', 'import', 'benchmark'].includes(m.kind) ||
    (m.kind === 'public' && (!PUBLIC_ID.test(m.id) || !m.bytes)) ||
    !label(m.source, 128) ||
    !label(m.coverage, 256) ||
    !instant(m.fetched) ||
    !instant(m.generated) ||
    (m.gpUpdated !== undefined && !instant(m.gpUpdated)) ||
    (m.metadataUpdated !== undefined && !instant(m.metadataUpdated)) ||
    (m.metadataTime !== undefined && !instant(m.metadataTime)) ||
    !Array.isArray(m.epochs) ||
    m.epochs.length !== 2 ||
    !instant(m.epochs[0]) ||
    !instant(m.epochs[1]) ||
    m.epochs[0] > m.epochs[1] ||
    !count(m.valid, 1, MAX_RECORDS) ||
    !count(m.rejected, 0, MAX_RECORDS) ||
    !count(m.bytes, 0, MAX_SNAPSHOT_BYTES) ||
    typeof m.retain !== 'boolean'
  ) {
    throw new Error('Invalid snapshot manifest')
  }
  return m as Manifest
}

function validateRecord(value: unknown): GPRecord {
  const row = value as Partial<GPRecord> | null
  if (!row || typeof row.omm !== 'object' || !row.omm) throw new Error('Invalid snapshot record')
  const raw = row.omm as unknown as Record<string, unknown>
  const omm = normalizeOmm(raw, false)
  if (
    !row.id ||
    row.id !== omm.NORAD_CAT_ID ||
    row.name !== (omm.OBJECT_NAME || `NORAD ${row.id}`) ||
    row.designator !== (omm.OBJECT_ID || null) ||
    row.epoch !== epochMs(omm.EPOCH) ||
    !row.category ||
    !categories.includes(row.category) ||
    row.owner !== ownerCode(row.owner) ||
    !Array.isArray(row.groups) ||
    row.groups.length === 0 ||
    row.groups.length > 64 ||
    !row.groups.every((group) => label(group, 64))
  ) {
    throw new Error('Inconsistent snapshot record')
  }
  return {
    id: row.id,
    name: row.name,
    designator: row.designator,
    category: row.category,
    epoch: row.epoch,
    owner: row.owner,
    groups: row.groups,
    omm,
  }
}

export function validateSnapshot(value: unknown): Snapshot {
  const snapshot = value as Partial<Snapshot> | null
  const manifest = validateManifest(snapshot?.manifest)
  if (!Array.isArray(snapshot?.records) || snapshot.records.length !== manifest.valid) {
    throw new Error('Unexpected snapshot length')
  }
  const seen = new Set<string>()
  let earliest = Number.POSITIVE_INFINITY
  let latest = Number.NEGATIVE_INFINITY
  const records = snapshot.records.map((input) => {
    const record = validateRecord(input)
    if (seen.has(record.id)) throw new Error('Duplicate snapshot identity')
    seen.add(record.id)
    earliest = Math.min(earliest, record.epoch)
    latest = Math.max(latest, record.epoch)
    return record
  })
  if (manifest.epochs[0] !== earliest || manifest.epochs[1] !== latest) {
    throw new Error('Inconsistent epoch span')
  }
  return { manifest, records }
}

// The public ID commits to the exact UTF-8 bytes after the ID, including
// manifest fields and the record array. Only the fixed prefix and ID are
// excluded to avoid a self-referential digest.
export async function validatePublicBytes(data: Uint8Array, expectedId: string): Promise<Snapshot> {
  const start = PUBLIC_PREFIX.length + 32
  const decoder = new TextDecoder('utf-8', { fatal: true })
  if (
    !PUBLIC_ID.test(expectedId) ||
    data.length > MAX_SNAPSHOT_BYTES ||
    decoder.decode(data.subarray(0, start)) !== PUBLIC_PREFIX + expectedId.slice(3)
  ) {
    throw new Error('Unexpected public snapshot ID or size')
  }
  if (!globalThis.crypto?.subtle) throw new Error('Snapshot verification needs localhost or HTTPS')
  const body =
    data.buffer instanceof ArrayBuffer
      ? new Uint8Array(data.buffer, data.byteOffset + start, data.byteLength - start)
      : new Uint8Array(data.subarray(start))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', body))
  const id = `ct-${Array.from(hash.subarray(0, 16), (n) => n.toString(16).padStart(2, '0')).join('')}`
  if (id !== expectedId) throw new Error('Snapshot content check failed')
  const result = validateSnapshot(JSON.parse(decoder.decode(data)))
  const { manifest } = result
  if (manifest.kind !== 'public' || manifest.id !== expectedId || manifest.bytes !== data.byteLength) {
    throw new Error('Invalid public snapshot manifest')
  }
  return result
}

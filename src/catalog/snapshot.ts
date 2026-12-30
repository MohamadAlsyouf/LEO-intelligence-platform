import {
  categories,
  type CatalogListing,
  type CatalogIdentity,
  type GPRecord,
  type Manifest,
  type PublicCoverage,
  type Snapshot,
} from '../shared'
import { operationCode } from './operations'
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

function coverage(c: PublicCoverage) {
  if (
    !c ||
    (c.gcatEdition !== undefined &&
      (!c.satcatRows ||
        !label(c.gcatEdition, 10) ||
        !/^\d{4}-\d\d-\d\d$/.test(c.gcatEdition) ||
        !Number.isFinite(Date.parse(c.gcatEdition)) ||
        !new Date(c.gcatEdition).toISOString().startsWith(c.gcatEdition))) ||
    (c.gpFetched !== undefined && !instant(c.gpFetched)) ||
    !count(c.satcatRows, 0, MAX_RECORDS) ||
    !count(c.merged, 0, 8 * MAX_RECORDS) ||
    !count(c.retired, 0, MAX_RECORDS) ||
    !count(c.unplaced, 0, MAX_RECORDS) ||
    !count(c.decayed, 0, MAX_RECORDS) ||
    !count(c.other, 0, MAX_RECORDS) ||
    c.unplaced + c.decayed + c.other > c.satcatRows
  )
    return false
  const f = c.satTrack
  return (
    f === undefined ||
    Boolean(
      f &&
        instant(f.published) &&
        instant(f.fetched) &&
        count(f.rows, 1, MAX_RECORDS) &&
        label(f.run, 32) &&
        /^\d{4}-\d\d-\d\dT\d{4}Z$/.test(f.run),
    )
  )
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
    (m.catalog !== undefined && (m.kind !== 'public' || !coverage(m.catalog))) ||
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
    (row.alternateName !== undefined &&
      (!label(row.alternateName, 160) || !row.designator || row.name === row.alternateName)) ||
    row.name !== (omm.OBJECT_NAME || `NORAD ${row.id}`) ||
    row.designator !== (omm.OBJECT_ID || null) ||
    row.epoch !== epochMs(omm.EPOCH) ||
    !row.category ||
    !categories.includes(row.category) ||
    row.owner !== ownerCode(row.owner) ||
    (row.ops !== undefined &&
      (row.category !== 'Payload' || !row.ops || operationCode(row.ops) !== row.ops)) ||
    (row.elementSource !== undefined &&
      !['celestrak', 'spacetrack', 'supgp'].includes(row.elementSource)) ||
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
    ...(row.evidence !== undefined && { evidence: row.evidence }),
    ...(row.alternateName && { alternateName: row.alternateName }),
    ...(row.ops && { ops: row.ops }),
    ...(row.elementSource && { elementSource: row.elementSource }),
    groups: row.groups,
    omm,
  }
}

function listing(value: CatalogListing, seen: Set<string>): CatalogListing {
  if (
    !value ||
    typeof value !== 'object' ||
    'epoch' in value ||
    'groups' in value ||
    'elementSource' in value ||
    'alternateName' in value ||
    'omm' in value ||
    typeof value.id !== 'string' ||
    !/^[1-9]\d{0,8}$/.test(value.id) ||
    seen.has(value.id) ||
    !label(value.name, 160) ||
    (value.designator !== null && !label(value.designator, 40)) ||
    !categories.includes(value.category) ||
    value.owner !== ownerCode(value.owner) ||
    (value.ops !== undefined &&
      (value.category !== 'Payload' || !value.ops || operationCode(value.ops) !== value.ops)) ||
    !['unplaced', 'decayed', 'other'].includes(value.state) ||
    (value.dataStatus !== undefined && !['NEA', 'NIE', 'NCE'].includes(value.dataStatus)) ||
    [value.launch, value.decay, value.center, value.orbitType].some(
      (v) => v !== undefined && !label(v, 36),
    ) ||
    (value.state === 'unplaced' &&
      (value.decay || value.ops === 'D' || value.center !== 'EA' || value.orbitType !== 'ORB'))
  ) {
    throw Error('Invalid catalog listing')
  }
  seen.add(value.id)
  return value
}

// Cross-check every asserted GCAT parent against the exact parent record
// carried by this edition. Retired parents can be in the metadata directory.
function checkEvidence(row: CatalogIdentity, index: Map<string, CatalogIdentity> | undefined) {
  const proof = row.evidence
  if (proof === undefined) return
  if (!index || !proof || typeof proof !== 'object' || Array.isArray(proof))
    throw Error('Invalid catalog evidence')
  if (proof.kind === 'uncertain' && row.category === 'Debris' && Object.keys(proof).length === 1) return
  if (
    !row.designator ||
    !/^\d{4}-\d{3}[A-Z]{1,3}$/.test(row.designator) ||
    !('name' in proof) ||
    !label(proof.name, 160)
  )
    throw Error('Invalid catalog evidence')
  if (proof.kind === 'vehicle' && row.category === 'Rocket body' && Object.keys(proof).length === 2)
    return
  if (proof.kind === 'stage' || proof.kind === 'spacecraft') {
    const parent = index.get(proof.id)
    if (
      row.category === 'Debris' &&
      Object.keys(proof).length === 4 &&
      parent &&
      row.id !== parent.id &&
      row.owner &&
      row.owner === parent.owner &&
      parent.category === (proof.kind === 'stage' ? 'Rocket body' : 'Payload') &&
      parent.designator === proof.designator &&
      parent.designator !== row.designator &&
      parent.designator &&
      /^\d{4}-\d{3}[A-Z]{1,3}$/.test(parent.designator) &&
      parent.designator.slice(0, 8) === row.designator.slice(0, 8)
    )
      return
  }
  throw Error('Inconsistent catalog evidence')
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
    if (manifest.catalog?.satcatRows && record.ops === 'D') throw Error('Decayed object in orbit set')
    if (seen.has(record.id)) throw new Error('Duplicate snapshot identity')
    seen.add(record.id)
    earliest = Math.min(earliest, record.epoch)
    latest = Math.max(latest, record.epoch)
    return record
  })
  if (manifest.epochs[0] !== earliest || manifest.epochs[1] !== latest) {
    throw new Error('Inconsistent epoch span')
  }
  if (!manifest.catalog?.gcatEdition && records.some((row) => row.evidence !== undefined))
    throw Error('Unexpected catalog evidence')
  if (snapshot.directory !== undefined || manifest.catalog) {
    const c = manifest.catalog
    if (
      !c ||
      !Array.isArray(snapshot.directory) ||
      snapshot.directory.length !== c.unplaced + c.decayed + c.other ||
      c.satcatRows > snapshot.directory.length + records.length
    )
      throw Error('Inconsistent catalog coverage')
    const totals = { unplaced: 0, decayed: 0, other: 0 }
    for (const row of snapshot.directory) totals[listing(row, seen).state]++
    if (totals.decayed !== c.decayed || totals.other !== c.other || totals.unplaced !== c.unplaced)
      throw Error('Inconsistent catalog listing counts')
    const index = c.gcatEdition ? new Map<string, CatalogIdentity>() : undefined
    if (index) {
      for (const entry of records) index.set(entry.id, entry)
      for (const row of snapshot.directory) index.set(row.id, row)
      for (const row of records) checkEvidence(row, index)
    }
    for (const row of snapshot.directory) checkEvidence(row, index)
    return { manifest, records, directory: snapshot.directory }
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

import { createHash } from 'node:crypto'
import { csvObjects } from '../../src/catalog/csv'
import { categoryOf, epochMs, insertGP, norad, ownerCode, parseGP } from '../../src/catalog/gp'
import { PUBLIC_PREFIX, validatePublicBytes } from '../../src/catalog/snapshot'
import type { Category, GPRecord, Manifest } from '../../src/shared'
import { ProviderError } from './contracts'

export const publicGroups = [
  'active',
  'iridium-33-debris',
  'cosmos-2251-debris',
  'fengyun-1c-debris',
] as const
export type Group = (typeof publicGroups)[number]
export type Family = 'gp' | 'satcat'
export type Dataset = `${Family}-${Group}`
export type RequestKey = Dataset | Family

export function digest(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex')
}

// Fixed allowlist. Never concatenate visitor input into a provider URL.
const gp = 'https://celestrak.org/NORAD/elements/'
const satcat = 'https://celestrak.org/satcat/'
export const endpoints: Record<RequestKey, string> = {
  gp: `${gp}jsonDir.php`,
  satcat: `${satcat}jsonDir.php`,
  'gp-active': `${gp}gp.php?GROUP=active&FORMAT=CSV`,
  'gp-iridium-33-debris': `${gp}gp.php?GROUP=iridium-33-debris&FORMAT=CSV`,
  'gp-cosmos-2251-debris': `${gp}gp.php?GROUP=cosmos-2251-debris&FORMAT=CSV`,
  'gp-fengyun-1c-debris': `${gp}gp.php?GROUP=fengyun-1c-debris&FORMAT=CSV`,
  'satcat-active': `${satcat}records.php?GROUP=active&FORMAT=CSV`,
  'satcat-iridium-33-debris': `${satcat}records.php?GROUP=iridium-33-debris&FORMAT=CSV`,
  'satcat-cosmos-2251-debris': `${satcat}records.php?GROUP=cosmos-2251-debris&FORMAT=CSV`,
  'satcat-fengyun-1c-debris': `${satcat}records.php?GROUP=fengyun-1c-debris&FORMAT=CSV`,
}

function coverage(groups: Group[]) {
  const fragments = groups
    .filter((group) => group !== 'active')
    .map((group) =>
      group
        .replace(/-debris$/, '')
        .replace('-', ' ')
        .toUpperCase(),
    )
  const last = fragments.pop()
  const debris = last && `${fragments.length ? `${fragments.join(', ')} & ` : ''}${last} debris`
  return [groups.includes('active') && 'Active', debris].filter(Boolean).join(' + ')
}

export interface DirectoryVersion {
  marker: string
  updated: number
}

// The real directories identify gp-data.csv (a placeholder) and satcat.csv.
// Do not let annex changes or an unrelated response timestamp trigger a job.
export function updateMarker(text: string, family: Family): DirectoryVersion {
  const rows: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
  const expected = family === 'gp' ? 'gp-data.csv' : 'satcat.csv'
  const files = Array.isArray(rows) ? rows.filter((row) => row?.FILE_NAME === expected) : []
  const stamp = files[0]?.FILE_MTIME
  if (
    files.length !== 1 ||
    typeof stamp !== 'string' ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/.test(stamp)
  ) {
    throw new ProviderError('invalid', 'Unrecognized update directory. Inspect the saved JSON.')
  }
  const updated = epochMs(stamp.slice(0, 19).replace(' ', 'T'))
  return { marker: digest(stamp), updated }
}

interface Metadata {
  owner: string | null
  category: Category
}

// Persist only fixed categories and counts. A provider exception, field value
// or object identity must never become a diagnostic sent to a browser.
const reasonLabels = {
  duplicate: 'duplicate NORAD ID',
  identity: 'invalid NORAD ID',
  epoch: 'invalid epoch',
  model: 'unsupported model',
  tle: 'invalid TLE',
  elements: 'invalid elements',
  other: 'other invalid rows',
}
type Reason = keyof typeof reasonLabels
export type RejectionCounts = Partial<Record<Reason, number>>

function reasonFor(message: string): Reason {
  if (message === 'Duplicate NORAD ID') return 'duplicate'
  if (message === 'Invalid NORAD_CAT_ID') return 'identity'
  if (message.includes('UTC')) return 'epoch'
  if (message.startsWith('Unsupported ') || message.includes('EPHEMERIS_TYPE')) return 'model'
  if (message.includes('TLE')) return 'tle'
  if (message.startsWith('Invalid or missing ') || message === 'Invalid bound orbit') return 'elements'
  return 'other'
}

export function rejectionNote(rejected: number, counts: RejectionCounts | undefined, limit: number) {
  if (!rejected) return ''
  const parts: { count: number; text: string }[] = []
  let total = 0
  for (const key of Object.keys(reasonLabels) as Reason[]) {
    const n = counts?.[key]
    if (!n || !Number.isSafeInteger(n) || n < 0 || n > rejected) continue
    total += n
    parts.push({ count: n, text: `${n} × ${reasonLabels[key]}` })
  }
  // Pre-diagnostic publications have only an aggregate count in the manifest.
  const first = ` Rejected ${rejected} GP row${rejected === 1 ? '' : 's'}`
  if (total === rejected) {
    // Preserve space for action and cooldown details on paused jobs.
    parts.sort((a, b) => b.count - a.count)
    let omitted = 0
    while (parts.length) {
      const detail = parts.map((part) => part.text).join(', ')
      const note = `${first} (${detail}${omitted ? `, ${omitted} more` : ''}).`
      if (note.length <= limit) return note
      omitted += parts.pop()?.count ?? 0
    }
  } else {
    const legacy = `${first} (breakdown unavailable).`
    if (legacy.length <= limit) return legacy
  }
  return first.length < limit ? `${first}.` : ''
}

function parseMetadata(csv: string): Map<string, Metadata> {
  const entries = new Map<string, Metadata>()
  for (const row of csvObjects(csv)) {
    if (!row || !('OWNER' in row) || !('OBJECT_TYPE' in row)) {
      throw new ProviderError('invalid', 'Missing SATCAT fields')
    }
    const id = norad(row.NORAD_CAT_ID)
    entries.set(id, { owner: ownerCode(row.OWNER), category: categoryOf(row.OBJECT_TYPE) })
  }
  return entries
}

export class StagedCatalog {
  private records = new Map<string, GPRecord>()
  private joined = new Set<string>()
  private fetched = Number.POSITIVE_INFINITY
  private metadataTime = Number.POSITIVE_INFINITY
  private gpUpdated = Number.POSITIVE_INFINITY
  private metadataUpdated = Number.POSITIVE_INFINITY
  private groups: Group[] = []
  private enriched: Group[] = []
  private rejected = 0
  readonly rejections: RejectionCounts = {}
  private sources: string[] = []

  private reject(reason: Reason, count = 1) {
    this.rejections[reason] = (this.rejections[reason] ?? 0) + count
    this.rejected += count
  }

  add(
    family: Family,
    group: Group,
    csv: string,
    fetched: number,
    minimum: number,
    updated?: number,
  ): number {
    // A short final line may indicate an interrupted stream even when the
    // server did not supply Content-Length. Fail closed for public ingestion.
    if (family === 'gp') {
      const parsed = parseGP(csv, group)
      if (
        parsed.records.length < minimum ||
        parsed.reasons['Invalid GP row'] ||
        (parsed.rejected > 0 && !csv.endsWith('\n')) ||
        parsed.rejected > Math.max(3, parsed.records.length * 0.01)
      ) {
        throw new ProviderError('invalid', 'GP data empty, incomplete or unexpectedly reduced')
      }
      this.fetched = Math.min(this.fetched, fetched)
      if (updated !== undefined) this.gpUpdated = Math.min(this.gpUpdated, updated)
      this.groups.push(group)
      for (const [message, count] of Object.entries(parsed.reasons)) {
        this.reject(reasonFor(message), count)
      }
      for (const record of parsed.records) {
        if (!insertGP(this.records, record)) this.reject('duplicate')
      }
      this.sources.push(group, String(fetched))
      return parsed.records.length
    }
    const metadata = parseMetadata(csv)
    if (metadata.size < minimum || !metadata.size)
      throw new ProviderError('invalid', 'Incomplete SATCAT data')
    // SATCAT also contains historical records. Check the intersection with
    // this GP group and give repeated IDs the first known value per field.
    let matches = 0
    for (const [id, details] of metadata) {
      const item = this.records.get(id)
      if (!item?.groups.includes(group)) continue
      matches++
      if (!this.joined.has(id) || !item.owner) item.owner = details.owner
      if (!this.joined.has(id) || item.category === 'Unknown') item.category = details.category
      this.joined.add(id)
    }
    if (!matches) throw new ProviderError('invalid', 'No SATCAT records match the GP group')
    this.metadataTime = Math.min(this.metadataTime, fetched)
    if (updated !== undefined) this.metadataUpdated = Math.min(this.metadataUpdated, updated)
    this.enriched.push(group)
    this.sources.push(`metadata-${group}`, String(fetched))
    return metadata.size
  }

  signature(): string {
    return digest(this.sources.join('|'))
  }

  async encode(generated: number): Promise<{ bytes: Buffer; manifest: Manifest }> {
    const records = [...this.records.values()]
    const manifest: Manifest = {
      id: `ct-${'0'.repeat(32)}`,
      version: 1,
      kind: 'public',
      source: Number.isFinite(this.metadataTime) ? 'CelesTrak GP + SATCAT' : 'CelesTrak GP',
      coverage: coverage(this.groups),
      fetched: this.fetched,
      generated,
      epochs: [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
      valid: records.length,
      rejected: this.rejected,
      bytes: 0,
      retain: true,
    }
    if (Number.isFinite(this.metadataTime)) manifest.metadataTime = this.metadataTime
    if (Number.isFinite(this.gpUpdated)) manifest.gpUpdated = this.gpUpdated
    if (Number.isFinite(this.metadataUpdated)) manifest.metadataUpdated = this.metadataUpdated
    if (this.enriched.length && this.enriched.length < this.groups.length) {
      manifest.coverage += ` · SATCAT on ${coverage(this.enriched)} only`
    }
    for (const row of records) {
      manifest.epochs[0] = Math.min(manifest.epochs[0], row.epoch)
      manifest.epochs[1] = Math.max(manifest.epochs[1], row.epoch)
    }
    const body = `${JSON.stringify(records)}}`
    const bodySize = Buffer.byteLength(body)
    // The byte count includes the size of its own decimal representation.
    let prefix = ''
    for (;;) {
      prefix = `{"manifest":${JSON.stringify(manifest)},"records":`
      const size = Buffer.byteLength(prefix) + bodySize
      if (manifest.bytes === size) break
      manifest.bytes = size
    }
    const bytes = Buffer.from(prefix + body)
    const offset = PUBLIC_PREFIX.length
    const hash = digest(bytes.subarray(offset + 32)).slice(0, 32)
    bytes.write(hash, offset)
    manifest.id = `ct-${hash}`
    await validatePublicBytes(bytes, manifest.id)
    return { bytes, manifest }
  }
}

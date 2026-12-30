import { createHash } from 'node:crypto'
import { csvObjects } from '../../src/catalog/csv'
import { categoryOf, epochMs, insertGP, norad, ownerCode, parseGP } from '../../src/catalog/gp'
import { PUBLIC_PREFIX, validatePublicBytes } from '../../src/catalog/snapshot'
import type { CatalogListing, Category, GPRecord, Manifest, PublicCoverage } from '../../src/shared'
import { operationCode, type OperationCode } from '../../src/catalog/operations'
import { attachDirectory, type BulkCatalog } from './expanded'
import { ProviderError } from './contracts'

export const publicGroups = [
  'active',
  'iridium-33-debris',
  'cosmos-2251-debris',
  'fengyun-1c-debris',
] as const
export type Group = (typeof publicGroups)[number]
// The NAME queries intentionally overlap. The extra families include
// coolant droplets, Westford needles and older payloads outside Active.
// Membership in a query is never itself evidence of type or activity.
export const broadGroups = [
  'active',
  'analyst',
  'rocket-bodies',
  'debris',
  'cosmos',
  'westford',
  'vela',
] as const
const groupNames: Record<(typeof broadGroups)[number], string> = {
  active: 'Active',
  analyst: 'Analyst',
  'rocket-bodies': 'R/B',
  debris: 'DEB',
  cosmos: 'Cosmos',
  westford: 'Westford',
  vela: 'Vela',
}
export type GPGroup = Group | (typeof broadGroups)[number]
export type Family = 'gp' | 'satcat'
export type Dataset = `gp-${GPGroup}` | `satcat-${Group | 'full'}`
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
  'gp-analyst': `${gp}gp.php?GROUP=analyst&FORMAT=CSV`,
  'gp-rocket-bodies': `${gp}gp.php?NAME=R%2FB&FORMAT=CSV`,
  'gp-debris': `${gp}gp.php?NAME=DEB&FORMAT=CSV`,
  'gp-cosmos': `${gp}gp.php?NAME=COSMOS&FORMAT=CSV`,
  'gp-westford': `${gp}gp.php?NAME=WESTFORD&FORMAT=CSV`,
  'gp-vela': `${gp}gp.php?NAME=VELA&FORMAT=CSV`,
  'satcat-full': 'https://celestrak.org/pub/satcat.csv',
  'gp-iridium-33-debris': `${gp}gp.php?GROUP=iridium-33-debris&FORMAT=CSV`,
  'gp-cosmos-2251-debris': `${gp}gp.php?GROUP=cosmos-2251-debris&FORMAT=CSV`,
  'gp-fengyun-1c-debris': `${gp}gp.php?GROUP=fengyun-1c-debris&FORMAT=CSV`,
  'satcat-active': `${satcat}records.php?GROUP=active&FORMAT=CSV`,
  'satcat-iridium-33-debris': `${satcat}records.php?GROUP=iridium-33-debris&FORMAT=CSV`,
  'satcat-cosmos-2251-debris': `${satcat}records.php?GROUP=cosmos-2251-debris&FORMAT=CSV`,
  'satcat-fengyun-1c-debris': `${satcat}records.php?GROUP=fengyun-1c-debris&FORMAT=CSV`,
}

function coverage(groups: GPGroup[]) {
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
  ops: OperationCode | null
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
    entries.set(id, {
      owner: ownerCode(row.OWNER),
      category: categoryOf(row.OBJECT_TYPE),
      ops: operationCode(row.OPS_STATUS_CODE),
    })
  }
  return entries
}

export class StagedCatalog {
  private records = new Map<string, GPRecord>()
  private joined = new Set<string>()
  private fetched = Number.POSITIVE_INFINITY
  private metadataTime = Number.POSITIVE_INFINITY
  private gpFetched = Number.POSITIVE_INFINITY
  private gpUpdated = Number.POSITIVE_INFINITY
  private metadataUpdated = Number.POSITIVE_INFINITY
  private groups: GPGroup[] = []
  private enriched: GPGroup[] = []
  private directory?: CatalogListing[]
  private merged = 0
  private catalog?: PublicCoverage
  private bulkSource?: PublicCoverage['satTrack']
  private rejected = 0
  readonly rejections: RejectionCounts = {}
  private sources: string[] = []

  constructor(private readonly broad = false) {}

  private reject(reason: Reason, count = 1) {
    this.rejections[reason] = (this.rejections[reason] ?? 0) + count
    this.rejected += count
  }

  add(
    family: Family,
    group: GPGroup,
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
      this.gpFetched = Math.min(this.gpFetched, fetched)
      this.fetched = Math.min(this.fetched, fetched)
      if (updated !== undefined) this.gpUpdated = Math.min(this.gpUpdated, updated)
      this.groups.push(group)
      for (const [message, count] of Object.entries(parsed.reasons)) {
        this.reject(reasonFor(message), count)
      }
      for (const record of parsed.records) {
        if (this.broad) record.elementSource = 'celestrak'
        if (!insertGP(this.records, record)) {
          if (this.broad) this.merged++
          else this.reject('duplicate')
        }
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
      if (item.category === 'Payload' && details.ops && !item.ops) item.ops = details.ops
      this.joined.add(id)
    }
    if (!matches) throw new ProviderError('invalid', 'No SATCAT records match the GP group')
    this.metadataTime = Math.min(this.metadataTime, fetched)
    if (updated !== undefined) this.metadataUpdated = Math.min(this.metadataUpdated, updated)
    this.enriched.push(group)
    this.sources.push(`metadata-${group}`, String(fetched))
    return metadata.size
  }

  mergeBulk(data: BulkCatalog, fetched: number) {
    this.fetched = Math.min(this.fetched, fetched)
    this.bulkSource = { published: data.published, fetched, run: data.run, rows: data.rows }
    this.sources.push('sattrack', data.run, String(fetched))
    for (const record of data.records) {
      const prior = this.records.get(record.id)
      if (!insertGP(this.records, record)) {
        this.merged++
        // Keep the type from GP even when newer CelesTrak elements omit it.
        const winner = this.records.get(record.id)
        if (!prior || !winner) throw Error('GP merge lost its identity')
        if (winner.category === 'Unknown')
          winner.category = prior.category !== 'Unknown' ? prior.category : record.category
        // A newer GP can still come with a less familiar name. Keep a
        // second searchable label only when both object identifiers agree.
        const alternate = winner.name === record.name ? prior.name : record.name
        if (
          winner.designator &&
          prior.designator === record.designator &&
          alternate !== winner.designator &&
          alternate !== winner.name &&
          !/^(?:OBJECT [A-Z]+|NORAD \d+|UNKNOWN)$/i.test(alternate)
        ) {
          winner.alternateName = alternate
        }
      }
    }
    for (const reason of data.rejected) this.reject(reasonFor(reason))
  }

  fullCatalog(csv: string, fetched: number, minimum: number, updated?: number) {
    const { catalog, directory } = attachDirectory(csv, this.records, minimum)
    this.directory = directory
    this.catalog = {
      ...catalog,
      merged: this.merged,
      ...(this.bulkSource && { satTrack: this.bulkSource }),
    }
    this.metadataTime = fetched
    this.metadataUpdated = updated ?? Infinity
    this.sources.push('full-v4', catalog.gcatEdition ?? '', String(fetched))
    return catalog.satcatRows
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
    if (this.broad) {
      manifest.source = this.bulkSource
        ? this.groups.length
          ? 'CelesTrak + SatTrack'
          : 'SatTrack'
        : 'CelesTrak GP'
      const included = this.groups.map((g) =>
        g in groupNames ? groupNames[g as keyof typeof groupNames] : g,
      )
      manifest.coverage = [
        this.bulkSource && 'Space-Track GP',
        included.length && `CelesTrak ${included.join(', ')}`,
      ]
        .filter(Boolean)
        .join(' + ')
      if (this.catalog) {
        manifest.catalog = this.catalog
        manifest.coverage += this.catalog.gcatEdition ? ' · SATCAT + GCAT' : ' · SATCAT'
      } else if (this.bulkSource) {
        manifest.catalog = {
          satTrack: this.bulkSource,
          satcatRows: 0,
          retired: 0,
          merged: this.merged,
          unplaced: 0,
          decayed: 0,
          other: 0,
        }
        this.directory = []
      }
    }
    if (manifest.catalog && Number.isFinite(this.gpFetched)) manifest.catalog.gpFetched = this.gpFetched
    if (this.broad && this.enriched.length && !this.catalog) {
      manifest.coverage += ' · partial SATCAT'
    } else if (this.enriched.length && this.enriched.length < this.groups.length) {
      manifest.coverage += ` · SATCAT on ${coverage(this.enriched)} only`
    }
    for (const row of records) {
      manifest.epochs[0] = Math.min(manifest.epochs[0], row.epoch)
      manifest.epochs[1] = Math.max(manifest.epochs[1], row.epoch)
    }
    const extra = this.directory ? `,"directory":${JSON.stringify(this.directory)}` : ''
    const body = `${JSON.stringify(records)}${extra}}`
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

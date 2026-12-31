import type { Category, GPRecord, Omm } from '../shared'
import { CsvReader } from './csv'
import { validateTLE } from './tle'
import { operationCode } from './operations'

export const MAX_IMPORT_BYTES = 32 * 1024 * 1024
export const MAX_RECORDS = 125_000

export interface ParsedGP {
  records: GPRecord[]
  rejected: number
  reasons: Record<string, number>
}

type Fields = Record<string, unknown>
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/
const utc = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|\+00:00)?$/
const celesTrakDefaults = {
  CENTER_NAME: 'EARTH',
  REF_FRAME: 'TEME',
  TIME_SYSTEM: 'UTC',
  MEAN_ELEMENT_THEORY: 'SGP4',
} as const
const frameKeys = Object.keys(celesTrakDefaults) as (keyof typeof celesTrakDefaults)[]

export function epochMs(value: string): number {
  const match = utc.exec(value)
  if (!match) throw new Error('Expected a UTC epoch')
  const instant = Date.parse(`${match[1]}Z`)
  if (!Number.isFinite(instant) || new Date(instant).toISOString().slice(0, 19) !== match[1]) {
    throw new Error('Invalid UTC date')
  }
  // Date.parse alone would truncate provider microseconds to whole milliseconds.
  return instant + Number((match[2] ?? '').padEnd(9, '0')) / 1e6
}

export function norad(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
  if (!/^\d{1,9}$/.test(raw) || Number(raw) === 0) throw new Error('Invalid NORAD_CAT_ID')
  return String(Number(raw))
}

function field(row: Fields, key: string, low: number, high: number, integer = false): number {
  const raw = row[key]
  const value = typeof raw === 'string' ? raw.trim() : raw
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.length <= 64 && decimal.test(value)
        ? Number(value)
        : Number.NaN
  if (!Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n))) {
    throw new Error(`Invalid or missing ${key}`)
  }
  return n
}

export function cleanLabel(value: unknown, limit: number): string {
  if (value == null) return ''
  if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid text field')
  const clean = value.replace(/[\r\n\t]+/g, ' ').trim()
  if (/\p{Cc}|\p{Bidi_Control}/u.test(clean)) throw new Error('Control character in field')
  return clean
}

export function ownerCode(value: unknown): string | null {
  const code = cleanLabel(value, 24).toUpperCase()
  return /^(?:UNK|UNKNOWN|TBD|NONE|N\/A|\?|-)$/i.test(code) || !code ? null : code
}

export function categoryOf(value: unknown): Category {
  const code = cleanLabel(value, 32).toUpperCase()
  if (code === 'PAY' || code === 'PAYLOAD') return 'Payload'
  if (code === 'R/B' || code === 'ROCKET BODY') return 'Rocket body'
  if (code === 'DEB' || code === 'DEBRIS') return 'Debris'
  // The Active and debris groups both contain exceptions. Group membership
  // alone cannot stand in for a catalog type.
  return 'Unknown'
}

export function normalizeOmm(row: Fields, compact: boolean): Omm {
  // The public GP short form omits four fixed values. Other OMM sources
  // (notably those identifying an originator) must declare them explicitly.
  const allowDefaults =
    compact && !('ORIGINATOR' in row || 'CCSDS_OMM_VERS' in row || 'CREATION_DATE' in row)
  for (const key of frameKeys) {
    if (allowDefaults && !(key in row)) continue
    if (row[key] !== celesTrakDefaults[key]) throw new Error(`Unsupported ${key}`)
  }
  const id = norad(row.NORAD_CAT_ID)
  if ('TLE_LINE1' in row || 'TLE_LINE2' in row) {
    const { TLE_LINE1: line1, TLE_LINE2: line2 } = row
    if (typeof line1 !== 'string' || typeof line2 !== 'string') throw new Error('Incomplete TLE')
    validateTLE(line1, line2)
    if (norad(line1.slice(2, 7)) !== id) throw new Error('Mismatched OMM and TLE identities')
  }
  const classification = cleanLabel(row.CLASSIFICATION_TYPE, 1)
  if (!/^[UCS]$/.test(classification)) throw new Error('Invalid CLASSIFICATION_TYPE')
  // Materialize the complete shape at once on both the GP and snapshot paths.
  const omm: Omm = {
    CENTER_NAME: celesTrakDefaults.CENTER_NAME,
    REF_FRAME: celesTrakDefaults.REF_FRAME,
    TIME_SYSTEM: celesTrakDefaults.TIME_SYSTEM,
    MEAN_ELEMENT_THEORY: celesTrakDefaults.MEAN_ELEMENT_THEORY,
    OBJECT_NAME: cleanLabel(row.OBJECT_NAME, 160),
    OBJECT_ID: cleanLabel(row.OBJECT_ID, 40),
    NORAD_CAT_ID: id,
    EPOCH: cleanLabel(row.EPOCH, 36).replace(/\+00:00$/, 'Z'),
    INCLINATION: field(row, 'INCLINATION', 0, 180),
    RA_OF_ASC_NODE: field(row, 'RA_OF_ASC_NODE', 0, 360),
    ECCENTRICITY: field(row, 'ECCENTRICITY', 0, 1),
    ARG_OF_PERICENTER: field(row, 'ARG_OF_PERICENTER', 0, 360),
    MEAN_ANOMALY: field(row, 'MEAN_ANOMALY', 0, 360),
    MEAN_MOTION: field(row, 'MEAN_MOTION', 0.001, 17.5),
    MEAN_MOTION_DOT: field(row, 'MEAN_MOTION_DOT', -100, 100),
    MEAN_MOTION_DDOT: field(row, 'MEAN_MOTION_DDOT', -100, 100),
    BSTAR: field(row, 'BSTAR', -100, 100),
    EPHEMERIS_TYPE: field(row, 'EPHEMERIS_TYPE', 0, 0),
    CLASSIFICATION_TYPE: classification,
    ELEMENT_SET_NO: field(row, 'ELEMENT_SET_NO', 0, 999_999_999, true),
    REV_AT_EPOCH: field(row, 'REV_AT_EPOCH', 0, 999_999_999, true),
  }
  if (omm.ECCENTRICITY >= 1) throw new Error('Invalid bound orbit')
  return omm
}

export function gpRecord(value: unknown, group: string): GPRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid GP row')
  const row = value as Fields
  const omm = normalizeOmm(row, true)
  const category = categoryOf(row.OBJECT_TYPE)
  const ops = category === 'Payload' && operationCode(row.OPS_STATUS_CODE)
  return {
    id: omm.NORAD_CAT_ID,
    name: omm.OBJECT_NAME || `NORAD ${omm.NORAD_CAT_ID}`,
    designator: omm.OBJECT_ID || null,
    category,
    ...(ops ? { ops } : {}),
    epoch: epochMs(omm.EPOCH),
    owner: ownerCode(row.OWNER),
    groups: [group],
    omm,
  }
}

// Preserve the input order of first appearances. Latest epoch wins. In a tie
// the first source wins, which is deterministic for our ordered group list.
export function insertGP(index: Map<string, GPRecord>, record: GPRecord): boolean {
  const previous = index.get(record.id)
  if (!previous) {
    index.set(record.id, record)
    return true
  }
  const winner = record.epoch > previous.epoch ? record : previous
  const groups = [...new Set([...previous.groups, ...record.groups])]
  index.set(record.id, { ...winner, groups })
  return false
}

function jsonRows(input: string): unknown[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch {
    throw new Error('Invalid GP JSON')
  }
  if (Array.isArray(parsed) && parsed.length > MAX_RECORDS)
    throw new Error('GP file exceeds 125,000 rows')
  return Array.isArray(parsed) ? parsed : [parsed]
}

// Both local files and server downloads use the same validation, rejection
// counts and newest-epoch rule, including duplicates in different blocks.
class GPReader {
  private index = new Map<string, GPRecord>()
  private reasons: Record<string, number> = {}
  private count = 0
  private csv?: CsvReader
  private json?: string

  constructor(private group: string) {
    if (!cleanLabel(group, 64)) throw new Error('Missing group')
  }

  read(text: string, final: boolean) {
    if (!this.csv && this.json === undefined) {
      text = text.trimStart()
      if (!text) {
        if (final) throw new Error('Empty GP file')
        return
      }
      if (text.startsWith('[') || text.startsWith('{')) this.json = ''
      else this.csv = new CsvReader({ reuseRow: true })
    }
    let items: Iterable<unknown>
    if (this.csv) {
      items = this.csv.read(text, final)
    } else {
      this.json = (this.json ?? '') + text
      if (!final) return
      items = jsonRows(this.json)
    }
    const { index, group, reasons } = this
    for (const item of items) {
      if (++this.count > MAX_RECORDS) throw new Error('GP file exceeds 125,000 rows')
      try {
        if (!insertGP(index, gpRecord(item, group))) {
          reasons['Duplicate NORAD ID'] = (reasons['Duplicate NORAD ID'] ?? 0) + 1
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Invalid GP row'
        reasons[reason] = (reasons[reason] ?? 0) + 1
      }
    }
  }

  finish(): ParsedGP {
    if (!this.count) throw new Error('No GP rows')
    return {
      records: Array.from(this.index.values()),
      rejected: this.count - this.index.size,
      reasons: this.reasons,
    }
  }
}

export function parseGP(text: string, group: string): ParsedGP {
  // One UTF-16 code unit takes at most three UTF-8 bytes, including replacements.
  if (
    text.length > MAX_IMPORT_BYTES ||
    (text.length * 3 > MAX_IMPORT_BYTES && new TextEncoder().encode(text).length > MAX_IMPORT_BYTES)
  ) {
    throw new Error('GP file exceeds 32 MiB')
  }
  const reader = new GPReader(group)
  reader.read(text, true)
  return reader.finish()
}

/** Decode complete CSV records while bytes arrive. No partial catalog is published. */
export async function parseGPStream(stream: ReadableStream<Uint8Array>, group: string) {
  const gp = new GPReader(group)
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      bytes += value?.byteLength ?? 0
      if (bytes > MAX_IMPORT_BYTES) throw new Error('GP file exceeds 32 MiB')
      gp.read(decoder.decode(value, { stream: !done }), done)
      if (done) return { ...gp.finish(), bytes }
    }
  } catch (error) {
    // Reporting a malformed file cannot depend on a remote producer closing.
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

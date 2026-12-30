import {
  categoryOf,
  cleanLabel,
  epochMs,
  gpRecord,
  MAX_RECORDS,
  norad,
  ownerCode,
} from '../../src/catalog/gp'
import { operationCode } from '../../src/catalog/operations'
import { csvObjects } from '../../src/catalog/csv'
import type { CatalogListing, GPRecord, PublicCoverage } from '../../src/shared'
import { ProviderError } from './contracts'
import { fragmentEvidence, gcatEdition } from './fragmentEvidence'

// SatTrack's public "objects" export contains several different kinds of data.
// Only map the documented mean elements and object identity. In particular,
// inferred activity and operator nationality are not SATCAT status or OWNER.
const elements = [
  'EPOCH',
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'BSTAR',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
  'REV_AT_EPOCH',
  'ELEMENT_SET_NO',
  'EPHEMERIS_TYPE',
  'CLASSIFICATION_TYPE',
] as const

export interface BulkCatalog {
  published: number
  run: string
  rows: number
  records: GPRecord[]
  rejected: string[]
}

function spaceRecord(row: Record<string, unknown>) {
  if (!row || typeof row !== 'object') throw Error('Invalid GP row')
  const supplemental = typeof row.element_source === 'string' && /supgp/i.test(row.element_source)
  if (row.classification_type !== 'U' && !(supplemental && row.classification_type === 'C')) {
    throw Error('Unsupported element source')
  }
  const fields: Record<string, unknown> = {
    NORAD_CAT_ID: row.satcat_id,
    OBJECT_ID: row.object_id === 'UNKNOWN' ? '' : row.object_id,
    OBJECT_NAME: row.object_name,
    OBJECT_TYPE: row.object_type_source === 'gcat' ? undefined : row.object_type,
    CENTER_NAME: row.center_name ?? 'EARTH',
    REF_FRAME: row.ref_frame ?? 'TEME',
    TIME_SYSTEM: row.time_system ?? 'UTC',
    MEAN_ELEMENT_THEORY: row.mean_element_theory ?? 'SGP4',
  }
  for (const key of elements) fields[key] = row[key.toLowerCase()]
  const record = gpRecord(fields, supplemental ? 'CelesTrak SupGP' : 'Space-Track')
  record.elementSource = supplemental ? 'supgp' : 'spacetrack'
  return record
}

export function parseBulk(bytes: Uint8Array, minimum: number): BulkCatalog {
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  const run =
    typeof data?.run_id === 'string' && /^run_(\d{4}-\d\d-\d\dT\d{4})(?:\d{2})?Z$/.exec(data.run_id)
  if (
    !run ||
    data.dataset !== 'objects' ||
    data.key !== 'satcat_id' ||
    !Array.isArray(data.records) ||
    data.count !== data.records.length ||
    data.count < minimum ||
    data.count > MAX_RECORDS
  ) {
    throw new ProviderError('invalid', 'Unexpected SatTrack export')
  }
  const published = Math.trunc(epochMs(data.generated_at))
  const records: GPRecord[] = []
  const rejected: string[] = []
  const seen = new Set<string>()
  for (const row of data.records) {
    try {
      const item = spaceRecord(row)
      if (seen.has(item.id)) throw Error('Duplicate NORAD ID')
      seen.add(item.id)
      records.push(item)
    } catch (error) {
      rejected.push(error instanceof Error ? error.message : 'Invalid GP row')
    }
  }
  if (records.length < minimum || rejected.length > Math.max(2, data.count * 0.01))
    throw new ProviderError('invalid', 'SatTrack validation failed')
  return { published, run: `${run[1]}Z`, rows: data.count, records, rejected }
}

function listing(row: Record<string, string>): CatalogListing {
  for (const key of [
    'OBJECT_NAME',
    'OBJECT_ID',
    'OBJECT_TYPE',
    'OPS_STATUS_CODE',
    'OWNER',
    'ORBIT_CENTER',
    'ORBIT_TYPE',
    'LAUNCH_DATE',
    'DECAY_DATE',
  ]) {
    if (!(key in row)) throw new ProviderError('invalid', 'Incomplete SATCAT header')
  }
  const id = norad(row.NORAD_CAT_ID)
  const category = categoryOf(row.OBJECT_TYPE)
  const status = operationCode(row.OPS_STATUS_CODE)
  const ops = category === 'Payload' && status
  const center = cleanLabel(row.ORBIT_CENTER, 12)
  const orbitType = cleanLabel(row.ORBIT_TYPE, 8)
  const launch = cleanLabel(row.LAUNCH_DATE, 36)
  const decay = cleanLabel(row.DECAY_DATE, 36)
  const dataStatus = row.DATA_STATUS_CODE
  // A lunar impact or Mars landing is a past mission event, never an
  // atmospheric reentry at Earth. Docked objects have no separate path.
  const state =
    center !== 'EA' || orbitType === 'DOC'
      ? 'other'
      : decay || status === 'D' || orbitType === 'IMP' || orbitType === 'LAN'
        ? 'decayed'
        : orbitType === 'ORB'
          ? 'unplaced'
          : 'other'
  return {
    id,
    name: cleanLabel(row.OBJECT_NAME, 160) || `NORAD ${id}`,
    designator: cleanLabel(row.OBJECT_ID, 40) || null,
    category,
    owner: ownerCode(row.OWNER),
    state,
    ...(ops && { ops }),
    ...(launch && { launch }),
    ...(decay && { decay }),
    ...(center && { center }),
    ...(orbitType && { orbitType }),
    ...((dataStatus === 'NEA' || dataStatus === 'NIE' || dataStatus === 'NCE') && { dataStatus }),
  }
}

// Join once by numeric catalog identity. No estimates from the SATCAT period,
// no synthetic positions, and no plotting a decayed object from an older GP.
export function attachDirectory(csv: string, records: Map<string, GPRecord>, minimum: number) {
  const seen = new Set<string>()
  const catalog: PublicCoverage = {
    satcatRows: 0,
    unplaced: 0,
    decayed: 0,
    other: 0,
    merged: 0,
    retired: 0,
  }
  const directory: CatalogListing[] = []
  const updates: [GPRecord, CatalogListing][] = []
  const remove: string[] = []
  for (const row of csvObjects(csv)) {
    if (!row) throw new ProviderError('invalid', 'Malformed SATCAT row')
    const entry = listing(row)
    if (seen.has(entry.id) || seen.size >= MAX_RECORDS)
      throw new ProviderError('invalid', 'Invalid SATCAT identities')
    seen.add(entry.id)
    const gp = records.get(entry.id)
    if (gp && entry.state === 'unplaced') {
      updates.push([gp, entry])
    } else {
      if (gp) remove.push(gp.id)
      catalog[entry.state]++
      directory.push(entry)
    }
  }
  // Validate the entire join before mutating the staged GP set.
  if (
    seen.size < minimum ||
    !updates.length ||
    updates.length + remove.length < records.size * 0.8 ||
    remove.length > Math.max(2, records.size * 0.05)
  )
    throw new ProviderError('invalid', 'Insufficient SATCAT coverage')
  // Keep the two independent identity checks separate. GCAT must first
  // match the full SATCAT piece. A tracked child and any tracked parent
  // must then agree with the winning GP's international designator.
  const evidence = fragmentEvidence([...directory, ...updates.map(([, entry]) => entry)])
  const conflicting = new Set(
    updates
      .filter(([gp, entry]) => !gp.designator || gp.designator !== entry.designator)
      .map(([gp]) => gp.id),
  )
  if (evidence.size) catalog.gcatEdition = gcatEdition
  for (const [id, item] of evidence) {
    if (conflicting.has(id) || ('id' in item && conflicting.has(item.id))) evidence.delete(id)
  }
  for (const row of directory) {
    const proof = evidence.get(row.id)
    if (proof) row.evidence = proof
  }
  for (const [gp, entry] of updates) {
    const proof = evidence.get(entry.id)
    if (proof) gp.evidence = proof
    // GP and SATCAT can publish different names for the same object.
    // Retain both for lookup. Prefer a specific catalog name over a
    // placeholder and use SATCAT for stage variants. The name is the only
    // OMM label adjusted here. All mean elements stay with the winning epoch.
    if (
      gp.designator &&
      gp.designator === entry.designator &&
      gp.name !== entry.name &&
      entry.name !== `NORAD ${entry.id}`
    ) {
      const generic = (name: string) =>
        name === gp.designator || /^(?:OBJECT [A-Z]+|NORAD \d+|UNKNOWN)$/i.test(name)
      if (!generic(entry.name) && (generic(gp.name) || entry.category === 'Rocket body')) {
        gp.alternateName = gp.name
        gp.name = entry.name
        gp.omm.OBJECT_NAME = entry.name
      } else gp.alternateName = entry.name
    }
    gp.owner = entry.owner
    gp.category = entry.category
    if (entry.ops) gp.ops = entry.ops
    else delete gp.ops
  }
  for (const id of remove) records.delete(id)
  catalog.satcatRows = seen.size
  catalog.retired = remove.length
  return { catalog, directory }
}

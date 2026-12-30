import reference from './mission-ends.json'
import type { CatalogListing, GPRecord, Manifest } from '../shared'
import { provisional } from './origins'

export const historySource = {
  edition: reference.edition,
  url: reference.source,
  license: reference.license,
}
const histories = new Map(
  reference.rows.map(([id, piece, regular, end]) => [id, { piece, regular, end }]),
)
type RecordIdentity = GPRecord | CatalogListing

/** Dated, documentary evidence only. Never change SATCAT, live elements or activity counts. */
export function missionHistory(row: RecordIdentity, manifest?: Manifest | null) {
  if (
    !manifest?.catalog?.satcatRows ||
    manifest.kind !== 'public' ||
    row.category !== 'Payload' ||
    !row.designator ||
    (row.ops !== undefined && row.ops !== '-')
  )
    return
  if ('state' in row ? row.state !== 'unplaced' : row.groups.includes('active') || provisional(row))
    return
  const match = histories.get(row.id)
  if (!match || match.piece !== row.designator || Date.parse(match.end) > manifest.generated) return
  return match
}

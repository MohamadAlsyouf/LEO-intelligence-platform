import { readFileSync } from 'node:fs'
import type { CatalogEvidence, CatalogListing } from '../../src/shared'

// Adapted from GCAT by Jonathan McDowell, CC BY. The offline builder records
// both source hashes. The server loads this reference once and shares only
// individual matching fields with the browser.
type Family = [id: number, piece: string, name: string, children?: string]
type Reference = {
  version: number
  edition: string
  stages: Family[]
  spacecraft: Family[]
  warnings: [launch: string, children: string][]
}
const ref: Reference = JSON.parse(readFileSync(new URL('./gcat-evidence.json', import.meta.url), 'utf8'))
if (ref.version !== 1 || !/^\d{4}-\d\d-\d\d$/.test(ref.edition))
  throw Error('Unsupported GCAT reference')
export const gcatEdition = ref.edition

// Keep actual identifiers as strings. Each child token in the local reference
// stores the decimal number and the exact one-to-three letter piece suffix.
function pieces(launch: string, children?: string) {
  if (!children) return []
  return children.split(' ').map((token) => {
    const match = /^([1-9]\d{0,8})([A-Z]{1,3})$/.exec(token)
    if (!match) throw Error('Invalid GCAT child reference')
    return { id: match[1], piece: launch + match[2] }
  })
}
const warnings = ref.warnings.flatMap(([launch, children]) => pieces(launch, children))
const groups = (rows: Family[], category: 'Payload' | 'Rocket body') =>
  rows.map(([id, piece, name, children]) => ({
    id: String(id),
    piece,
    name,
    category,
    children: pieces(piece.slice(0, 8), children),
  }))
const families = [...groups(ref.stages, 'Rocket body'), ...groups(ref.spacecraft, 'Payload')]

// Keep model numbers intact. Only these attested alternative forms are
// equivalent. In particular, Kosmos-1695 is not an alias for Cosmos 1691.
function canonical(name: string) {
  return name
    .toUpperCase()
    .trim()
    .replace(/^KOSMOS[ -]/, 'COSMOS ')
    .replace(/^COSMOS 2499 \(RS47\)$/, 'COSMOS 2499')
    .replace(/^COSMOS 2491 \(RS46\)$/, 'COSMOS 2491')
    .replace(/^INTELSAT 33E \(IS-33E\)$/, 'INTELSAT 33E')
    .replace(/^(?:INTELSAT )?IS-33E$/, 'INTELSAT 33E')
    .replace(/-/g, ' ')
}
function payloadLabel(name: string) {
  return name
    .replace(/^(?:C|K)OSMOS[ -](\d+)(?: \(RS\d+\))?$/i, 'Cosmos $1')
    .replace(/^INTELSAT 33E(?: \(IS-33E\))?$/i, 'Intelsat 33E')
}

function eligible(row: CatalogListing, piece: string) {
  return (
    row.designator === piece &&
    (!row.center || row.center === 'EA') &&
    row.owner?.trim() &&
    row.name.trim() &&
    !/^(?:UNK|UNKNOWN|NONE|TBD|N\/A|[?-])$/i.test(row.owner) &&
    !/[?*]/.test(row.name) &&
    !/^(?:UNKNOWN|OBJECT [A-Z]+|NORAD \d+|-)$/i.test(row.name)
  )
}

/** Match only validated SATCAT metadata, including historical parents.
 * Never infer a stage by looking for another object from the same launch,
 * and never copy the parent's owner, mission or status to the fragment.
 */
export function fragmentEvidence(rows: readonly CatalogListing[]): Map<string, CatalogEvidence> {
  const result = new Map<string, CatalogEvidence>()
  const index = new Map<string, CatalogListing | null>()
  for (const row of rows) index.set(row.id, index.has(row.id) ? null : row)

  for (const { id, piece } of warnings) {
    const row = index.get(id)
    // An explicit caveat survives even when no credible parent can be named.
    if (row?.category === 'Debris' && row.designator === piece && (!row.center || row.center === 'EA'))
      result.set(id, { kind: 'uncertain' })
  }
  for (const family of families) {
    const parent = index.get(family.id)
    if (!parent || parent.category !== family.category || !eligible(parent, family.piece)) continue
    const stage = family.category === 'Rocket body'
    if (stage) {
      // Both catalogs explicitly encode Long March variants. A swapped
      // letter can identify a different model despite a matching ID.
      const model = /^CZ-\d+[A-Z]*\b/.exec(family.name)?.[0]
      if (model && !parent.name.toUpperCase().startsWith(`${model} R/B`)) continue
      result.set(parent.id, { kind: 'vehicle', name: family.name })
    }
    if (!family.children.length) continue
    const expected = canonical(stage ? parent.name.replace(/ R\/B(?:\([12]\))?$/i, '') : parent.name)
    if (stage && !/ R\/B(?:\([12]\))?$/i.test(parent.name)) continue
    const source = canonical(family.name)

    for (const { id, piece } of family.children) {
      const row = index.get(id)
      if (
        row?.category !== 'Debris' ||
        !eligible(row, piece) ||
        row.owner !== parent.owner ||
        row.id === parent.id ||
        piece === family.piece ||
        result.has(id) ||
        !/ DEB$/i.test(row.name) ||
        canonical(row.name.slice(0, -4)) !== expected
      )
        continue
      if (!stage && source !== expected) {
        // A different model number is a real disagreement. A different
        // naming scheme (e.g. Meteor-2 vs Meteor 2-17) proves nothing here.
        if (/^COSMOS \d+$/.test(source) && /^COSMOS \d+$/.test(expected))
          result.set(id, { kind: 'uncertain' })
        continue
      }
      result.set(id, {
        kind: stage ? 'stage' : 'spacecraft',
        id: parent.id,
        designator: family.piece,
        name: stage ? family.name : payloadLabel(parent.name),
      })
    }
  }
  return result
}

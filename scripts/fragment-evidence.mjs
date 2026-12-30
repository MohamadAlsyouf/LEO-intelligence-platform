// Rebuild with node scripts/fragment-evidence.mjs .cache/gcat-ref [--check].
// Only these two GCAT tables are inputs. No operator catalog or GP data.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [folder, option, ...extra] = process.argv.slice(2)
assert(
  folder && (!option || option === '--check') && !extra.length,
  'Usage: node scripts/fragment-evidence.mjs DIRECTORY [--check]',
)
const target = new URL('../server/providers/gcat-evidence.json', import.meta.url)
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const hashes = {}
const rows = new Map()
const seen = new Set()
let edition

// Keep the original fixed-width Type. In particular the identification flag
// is byte 9. Trimming or splitting this field changes the meaning of the flags.
const header = '#JCAT\tSatcat\tLaunch_Tag\tPiece\tType\tName\tPLName\tLDate\tParent\tSDate\tPrimary\t'
for (const file of ['satcat.tsv', 'satcat100k.tsv']) {
  const bytes = await readFile(join(folder, file))
  hashes[file] = createHash('sha256').update(bytes).digest('hex')
  const [columns, updated, ...lines] = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .split(/\r?\n/)
  assert(columns.startsWith(header), `Invalid GCAT columns in ${file}`)
  const date = /^# Updated (\d{4}) ([A-Z][a-z]{2}) +(\d{1,2}) \d{4}:\d{2}$/.exec(updated)
  assert(date && months.includes(date[2]), `Missing GCAT date in ${file}`)
  const day = [
    date[1],
    String(months.indexOf(date[2]) + 1).padStart(2, '0'),
    date[3].padStart(2, '0'),
  ].join('-')
  assert(
    new Date(day).toISOString().startsWith(day) && (!edition || edition === day),
    'Supply both tables from the same dated release',
  )
  edition = day
  for (const line of lines) {
    if (!line.trim()) continue
    const cells = line.split('\t', 11)
    assert(cells.length === 11, 'Incomplete GCAT row')
    const [key, satcat, launch, piece, , name, alt, , parent, , primary] = cells.map((s) => s.trim())
    assert(/^S\d{5,9}$/.test(key) && !seen.has(key), `Invalid or duplicate GCAT key ${key}`)
    seen.add(key)
    // Keep a precise piece even when its launch tag disagrees. We need the
    // exact ID and piece to flag that conflict, never to invent a parent.
    const id = Number(satcat)
    if (
      !/^\d+$/.test(satcat) ||
      !id ||
      key !== `S${String(id).padStart(5, '0')}` ||
      primary !== 'Earth' ||
      !/^\d{4}-\d{3}[A-Z]{1,3}$/.test(piece)
    )
      continue
    const type = cells[4]
    assert(type.length >= 9, 'GCAT type is not fixed width')
    const dubious =
      piece.slice(0, 8) !== launch ||
      /[?mUDXs]/.test(type[8]) ||
      /\[UNID/i.test(alt) ||
      /[?*]/.test(name + parent) ||
      /^(?:Unk(?:nown)?|Object)(?:\s|$)/i.test(name)
    const clear =
      !dubious &&
      !/[?*]/.test(alt) &&
      type[8] === ' ' &&
      name &&
      name !== '-' &&
      name.length <= 90 &&
      !/[\p{Cc}\p{Bidi_Control}]/u.test(name)
    rows.set(key, { id, piece, launch, type, name, parent, dubious, clear })
  }
}

const stages = []
const spacecraft = []
const children = new Map()
const uncertain = new Map()
function add(group, key, row) {
  const list = group.get(key) ?? []
  list.push(String(row.id) + row.piece.slice(8))
  group.set(key, list)
}

// Only literal S-to-S links to a distinct piece on the same launch qualify.
// Port or wildcard references, components and uncertain names never create a
// positive link. GCAT also uses Parent for events unrelated to breakups.
function stage(row) {
  return row.clear && /^R[1-5]/.test(row.type)
}
function payload(row) {
  return row.clear && row.type.startsWith('P ')
}
for (const row of rows.values()) {
  const category = row.type[0]
  if (category !== 'D' && category !== 'C') continue
  const origin = rows.get(row.parent)
  if (row.dubious || origin?.dubious || (category === 'C' && origin?.type[0] === 'R')) {
    add(uncertain, row.piece.slice(0, 8), row)
    continue
  }
  if (
    category !== 'D' ||
    !row.clear ||
    !origin ||
    row.launch !== origin.launch ||
    row.piece === origin.piece ||
    !/^deb /i.test(row.name)
  )
    continue
  // NOAA-14 / NOAA 14 and PSLV-C3 PS4 / PSLV-C3-PS4 use different
  // separators. Never remove a token, serial or version number.
  const stem = row.name.slice(4).toUpperCase().replaceAll('-', ' ')
  const label = origin.name.toUpperCase().replaceAll('-', ' ')
  if (stage(origin)) {
    if (stem !== label && `${stem} STAGE ${origin.type[1]}` !== label) continue
  } else if (payload(origin)) {
    if (stem !== label && !(stem === 'IS 33E' && label === 'INTELSAT IS 33E')) continue
  } else continue
  add(children, origin.id, row)
}
for (const row of rows.values()) {
  const linked = children.get(row.id)?.join(' ')
  const fields = [row.id, row.piece, row.name]
  if (stage(row)) stages.push(linked ? [...fields, linked] : fields)
  else if (linked && payload(row)) spacecraft.push([...fields, linked])
}
const warnings = [...uncertain].map(([launch, ids]) => [launch, ids.join(' ')])
assert(
  rows.size > 50000 && stages.length > 4000 && spacecraft.length > 50 && warnings.length > 50,
  'Incomplete GCAT input or unsupported schema',
)
const metadata = {
  version: 1,
  attribution:
    'Adapted from the General Catalog of Artificial Space Objects. © Jonathan McDowell, 2020–' +
    edition.slice(0, 4) +
    '.',
  source: 'https://planet4589.org/space/gcat/',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  edition,
  sha256: hashes,
  fields: ['satcat', 'piece', 'name', 'optional children as satcat plus piece suffix'],
  warningFields: ['launch', 'uncertain identities or stage components as satcat plus piece suffix'],
}
// One tuple per line keeps edits reviewable. Share a launch prefix and parent
// identity across a whole debris cloud, retaining the exact piece suffix.
const table = (values) => `[\n    ${values.map((v) => JSON.stringify(v)).join(',\n    ')}\n  ]`
const content =
  JSON.stringify(metadata, null, 2).slice(0, -2) +
  ',\n  "stages": ' +
  table(stages) +
  ',\n  "spacecraft": ' +
  table(spacecraft) +
  ',\n  "warnings": ' +
  table(warnings) +
  '\n}\n'
if (option === '--check') {
  const existing = (await readFile(target, 'utf8')).replaceAll('\r\n', '\n')
  assert(
    existing === content,
    'GCAT evidence differs. Check the input edition, SHA-256 hashes and builder.',
  )
} else await writeFile(target, content)
console.log(
  'GCAT',
  edition,
  'stages',
  stages.length,
  'spacecraft',
  spacecraft.length,
  'links',
  [...children.values()].reduce((n, list) => n + list.length, 0),
  'warnings',
  [...uncertain.values()].reduce((n, list) => n + list.length, 0),
)

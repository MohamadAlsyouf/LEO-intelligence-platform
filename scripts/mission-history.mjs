// Offline reference builder. Download the four GCAT tables as documented in
// docs/providers.md. No connection, local GP file or private data is needed.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const folder = process.argv[2]
if (!folder) throw Error('Pass a folder containing the four public GCAT TSV files.')
const hashes = {}
let edition
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
function day(raw) {
  const match = /^(\d{4}) ([A-Z][a-z]{2}) +(\d\d?)$/.exec(raw)
  if (!match || !months.includes(match[2])) return
  const iso = [
    match[1],
    String(months.indexOf(match[2]) + 1).padStart(2, '0'),
    match[3].padStart(2, '0'),
  ].join('-')
  if (Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso)) return iso
}
async function table(prefix, head) {
  const rows = new Map()
  for (const suffix of ['', '100k']) {
    const file = `${prefix}${suffix}.tsv`
    const data = await readFile(join(folder, file))
    hashes[file] = createHash('sha256').update(data).digest('hex')
    const [header, version, ...lines] = new TextDecoder('utf-8', { fatal: true })
      .decode(data)
      .split(/\r?\n/)
    assert(header.startsWith(`${head}\t`), file)
    const date = day(version.replace(/^# Updated /, '').replace(/ \d{4}:\d{2}$/, ''))
    assert(date && (!edition || date === edition), 'Supply a single dated GCAT release')
    edition = date
    for (const line of lines) {
      if (!line.trim()) continue
      const cells = line.split('\t').map((field) => field.trim())
      const id = cells[0]
      assert(/^S\d{5,9}$/.test(id) && !rows.has(id), 'Unexpected or duplicate JCAT identity')
      rows.set(id, cells)
    }
  }
  return rows
}
const objects = await table(
  'satcat',
  '#JCAT\tSatcat\tLaunch_Tag\tPiece\tType\tName\tPLName\tLDate\tParent\tSDate\tPrimary\tDDate\tStatus',
)
const missions = await table('psatcat', '#JCAT\tPiece\tName\tLDate\tTLast\tTOp\tTDate\tTF')
const rows = []
for (const [jcat, p] of missions) {
  const o = objects.get(jcat)
  const id = Number(jcat.slice(1))
  if (
    !o ||
    !/^\d+$/.test(o[1]) ||
    Number(o[1]) !== id ||
    o[3] !== p[1] ||
    !/^\d{4}-\d{3}[A-Z]{1,3}$/.test(o[3])
  )
    continue
  // Standard, independently orbiting Earth payloads with an unambiguous
  // identity. Exclude aliases, non-standard types, attachments and TF flags.
  if (
    !/^P(?:[ -]|$)/.test(o[4]) ||
    /[^ -]/.test(o[4].slice(8, 9)) ||
    o[10] !== 'Earth' ||
    o[11] !== '-' ||
    o[12] !== 'O' ||
    p[7] !== '-'
  )
    continue
  const [launch, last, regular, end] = p.slice(3, 7).map(day)
  if (
    !launch ||
    !last ||
    !regular ||
    !end ||
    launch !== day(o[7]) ||
    launch > regular ||
    launch > last ||
    last > end ||
    regular > end ||
    end >= edition
  )
    continue
  rows.push([String(id), p[1], regular, end])
}
assert(rows.length > 500, 'Unexpected GCAT coverage')
const reference = {
  attribution:
    'Adapted from the General Catalog of Artificial Space Objects. © Jonathan McDowell, 2020–2026.',
  source: 'https://planet4589.org/space/gcat/',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  edition,
  sha256: hashes,
  fields: ['satcat', 'piece', 'regularOperationsEnded', 'endOfContact'],
  rows,
}
const content = `${JSON.stringify(reference, null, 2)}\n`
const output = new URL('../src/catalog/mission-ends.json', import.meta.url)
if (process.argv.includes('--check'))
  assert.equal(content, (await readFile(output, 'utf8')).replaceAll('\r\n', '\n'))
else await writeFile(output, content)
console.log('GCAT', edition, rows.length, 'dated Earth-orbit payload records')

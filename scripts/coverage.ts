import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { DiskCache } from '../server/providers/cache'
import { csvObjects } from '../src/catalog/csv'
import { operationOf } from '../src/catalog/operations'
import { provisional } from '../src/catalog/origins'
import { validatePublicBytes } from '../src/catalog/snapshot'

// Offline audit. Deliberately do not use the provider's membership or
// classification routines to decide which source rows ought to be present.
const { values } = parseArgs({ options: { lost: { type: 'string' }, gp: { type: 'string' } } })
const cache = new DiskCache(resolve(process.env.LEO_TO_GEO_CACHE_DIR || '.cache/catalog'))
const ledger = await cache.load()
const current = await cache.available(ledger)
const attempt = ledger.attempts['satcat-full']
assert(
  current?.catalog?.satcatRows && attempt?.hash && attempt.at === current.metadataTime,
  'An intact expanded edition and its original SATCAT file must be in the cache.',
)
const raw = await cache.read(current.id)
const satcatUTC = current.metadataUpdated
assert(raw)
const snapshot = await validatePublicBytes(raw, current.id)
assert(snapshot.directory)
const { records, directory } = snapshot
const elements = new Map(records.map((r) => [r.id, r]))
const metadata = new Map(directory.map((r) => [r.id, r]))
const missing = directory.filter((r) => r.state === 'unplaced')
const ids = new Set<string>()
let active = 0,
  inactive = 0,
  unknown = 0,
  orbiting = 0
for (const r of csvObjects((await cache.raw(attempt.hash)).toString('utf8'))) {
  assert(r)
  const id = r.NORAD_CAT_ID
  assert(!ids.has(id))
  ids.add(id)
  const entry = elements.get(id) ?? metadata.get(id)
  assert(entry, 'Missing SATCAT identity')
  const decay = Boolean(r.DECAY_DATE) || r.OPS_STATUS_CODE === 'D'
  const orbit = !decay && r.ORBIT_CENTER === 'EA' && r.ORBIT_TYPE === 'ORB'
  if (orbit) orbiting++
  // A departure date on a lunar or planetary mission is not an Earth reentry.
  const reentered =
    r.ORBIT_CENTER === 'EA' && r.ORBIT_TYPE !== 'DOC' && (decay || ['IMP', 'LAN'].includes(r.ORBIT_TYPE))
  if ('state' in entry) assert.equal(entry.state, reentered ? 'decayed' : orbit ? 'unplaced' : 'other')
  else assert(orbit, 'Historical or non-Earth identity entered the model')
  if (elements.has(id) && r.OBJECT_TYPE === 'PAY') {
    const expected = ['+', 'B', 'S', 'P', 'X'].includes(r.OPS_STATUS_CODE)
      ? 'active'
      : r.OPS_STATUS_CODE === '-'
        ? 'inactive'
        : 'unknown'
    if (expected === 'active') active++
    else if (expected === 'inactive') inactive++
    else unknown++
    assert.equal(operationOf(entry), expected)
  }
}
assert.equal(ids.size, current.catalog.satcatRows)
const additional = records.filter((r) => !ids.has(r.id))
assert.equal(ids.size + additional.length, elements.size + metadata.size)
assert.equal(elements.size + missing.length, orbiting + additional.length)
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
async function compareLost(path: string) {
  const raw = await readFile(path)
  const html = raw.toString('utf8')
  const asOf = html.match(/Current as of (\d{4} [A-Za-z]{3} \d\d? \d\d:\d\d:\d\d UTC)/)?.[1]
  const lost = new Set<string>()
  for (const tableRow of html.split(/<tr\b[^>]*>/i)) {
    const cells = tableRow.split(/<\/tr>/i)[0].split(/<td\b[^>]*>/i)
    if (cells.length < 8) continue
    const id = cells[2]
      .split(/<\/td>/i)[0]
      .replace(/<[^>]*>/g, '')
      .trim()
    assert(/^\d{1,9}$/.test(id))
    lost.add(String(Number(id)))
  }
  assert(asOf && lost.size, 'Unrecognized Lost List table')
  const other = missing.filter((r) => r.dataStatus !== 'NEA')
  return {
    asOf,
    sameReleaseTime: satcatUTC === undefined ? null : Date.parse(asOf) === satcatUTC,
    sha256: sha(raw),
    identities: lost.size,
    alsoTracked: records.filter((r) => lost.has(r.id)).length,
    historical: directory.filter((r) => r.state === 'decayed' && lost.has(r.id)).length,
    other: directory.filter((r) => r.state === 'other' && lost.has(r.id)).length,
    missingWithoutNEA: other.length,
    matched: other.filter((r) => lost.has(r.id)).length,
    unexplained: other.filter((r) => !lost.has(r.id)).length,
  }
}
async function compareGP(path: string) {
  const raw = await readFile(path)
  const seen = new Set<string>()
  let tracked = 0,
    excluded = 0
  for (const r of csvObjects(raw.toString('utf8').replace(/^[^\n]+/, (s) => s.toUpperCase()))) {
    assert(r && /^\d{1,9}$/.test(r.NORAD_CAT_ID) && r.EPOCH)
    const id = String(Number(r.NORAD_CAT_ID))
    assert(!seen.has(id))
    seen.add(id)
    if (elements.has(id)) tracked++
    else if (metadata.has(id) && metadata.get(id)?.state !== 'unplaced') excluded++
  }
  assert(seen.size)
  return {
    sha256: sha(raw),
    identities: seen.size,
    tracked,
    excludedByCatalog: excluded,
    additionalIds: seen.size - tracked - excluded,
  }
}
console.log(
  JSON.stringify(
    {
      edition: current.id,
      generated: new Date(current.generated),
      satcatUpdated: satcatUTC === undefined ? null : new Date(satcatUTC),
      satcatSHA256: attempt.hash,
      verifiedSatcat: ids.size,
      orbiting,
      unplaced: missing.length,
      noElementsAvailable: missing.filter((r) => r.dataStatus === 'NEA').length,
      additionalElementIds: additional.length,
      provisionalAmongAdditional: additional.filter(provisional).length,
      loaded: elements.size,
      searchable: elements.size + metadata.size,
      payloads: { active, inactive, unknown },
      lostList: values.lost ? await compareLost(values.lost) : undefined,
      independentGP: values.gp ? await compareGP(values.gp) : undefined,
    },
    null,
    2,
  ),
)

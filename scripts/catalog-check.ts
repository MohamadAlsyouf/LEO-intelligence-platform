import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { DiskCache } from '../server/providers/cache'
import { validatePublicBytes } from '../src/catalog'
import { historySource, missionHistory } from '../src/catalog/missionHistory'
import { provisional } from '../src/catalog/origins'
import { attribution, attributionIndex } from '../src/attribution'
import { dimensions, entityFor } from '../src/core/entities'
import { clean, membership, operationChoices } from '../src/core/filters'
import { DEMO_UTC, generated } from '../src/core/generate'
import { inSpan } from '../src/core/policy'
import { aggregate, filtersForGroup, orbitCoverage } from '../src/core/rank'
import { createOrbit, meanOrbit, sampleAt } from '../src/physics'
import { hasOrbitTag, orbitCodes, orbitTags } from '../src/physics/regimes'
import { categories, type Entry } from '../src/shared'
import { lessons, glossary, chapters } from '../src/study/lessons'

// Read-only audit. No provider, browser storage, imports or network transport.
async function readSource() {
  if (process.env.CI || process.env.LEO_TO_GEO_OFFLINE === '1' || process.argv.includes('--demo'))
    return generated()
  const cache = new DiskCache(resolve(process.env.LEO_TO_GEO_CACHE_DIR || '.cache/catalog'))
  const ledger = await cache.load()
  if (!ledger.published.length) return generated()
  const current = await cache.available(ledger)
  assert(current, 'No intact retained public snapshot')
  const bytes = await cache.read(current.id)
  assert(bytes)
  return validatePublicBytes(bytes, current.id)
}
const dataset = await readSource()
const { records, manifest } = dataset
const directory = 'directory' in dataset ? (dataset.directory ?? []) : []
const instant = manifest.kind === 'demo' ? DEMO_UTC : manifest.generated
const entries: Entry[] = [],
  heights: number[] = []
assert.equal(records.length, new Set(records.map((r) => r.id)).size)
assert.equal(records.length, manifest.valid)
for (const r of records) {
  const entry = { ...r, ...meanOrbit(r) }
  const satellite = createOrbit(r)
  entries.push(entry)
  heights.push(inSpan(r.epoch, instant) ? (sampleAt(satellite, instant)?.height ?? NaN) : NaN)
}
const links = attributionIndex(entries, manifest.kind)
const positions = Float64Array.from(heights)
const all = clean('all')
const current = membership(entries, positions, instant, all)
const coverage = Object.fromEntries(
  categories.map((c) => [c, entries.filter((e) => e.category === c).length]),
)
const count = (fn: (i: number) => boolean) => entries.reduce((sum, _, i) => sum + Number(fn(i)), 0)

const tags = entries.map((e) => orbitTags(e))
const orbits = Object.fromEntries(
  orbitCodes.map((code) => {
    const full = count((i) => tags[i].includes(code))
    const available = current.matches.filter((i) => hasOrbitTag(entries[i], code)).length
    return [code, { loaded: full, modeled: available }]
  }),
)

// A separate pass partitions each population without consulting the ranker.
// Every member must appear exactly once, including the unassigned bucket.
let checks = 0,
  handoffs = 0
const breakdown: Record<string, unknown> = {}
for (const by of dimensions) {
  const top = aggregate(entries, links, { by })
  breakdown[by] = {
    groups: top.rows.length,
    assigned: top.assigned,
    unmatched: top.other.total,
    leading: top.rows.slice(0, 5).map((g) => ({ label: g.entity?.name, total: g.total, rank: g.rank })),
  }
  for (const orbit of [undefined, ...orbitCodes]) {
    for (const category of [undefined, ...categories]) {
      for (const matches of [undefined, current.matches]) {
        const query = { by, orbit, category, matches }
        const result = aggregate(entries, links, query)
        const expected = new Map<string | null, number[]>()
        for (let i = 0; i < entries.length; i++) {
          if (
            (matches && current.mask[i] !== 2) ||
            (by === 'parent' && entries[i].category !== 'Debris') ||
            (category && entries[i].category !== category) ||
            (orbit && !tags[i].includes(orbit))
          )
            continue
          const id = entityFor(links[i], by)?.id ?? null
          let ids = expected.get(id)
          if (!ids) {
            ids = []
            expected.set(id, ids)
          }
          ids.push(i)
        }
        let tally = 0
        const sizes = [...expected.entries()]
          .filter(([key]) => key !== null)
          .map(([, ids]) => ids.length)
        for (const row of result.rows)
          assert.equal(row.rank, 1 + sizes.filter((size) => size > row.total).length)
        for (const group of [...result.rows, result.other]) {
          const id = group.entity?.id ?? null
          assert.deepEqual(group.indices, expected.get(id) ?? [])
          assert.equal(group.total, group.indices.length)
          expected.delete(id)
          tally += group.total
        }
        assert.equal(expected.size, 0)
        assert.equal(tally, result.total)
        const first = result.rows[0] ?? result.other
        if (matches && first.total) {
          const filters = filtersForGroup(query, first.entity?.id ?? null, all)
          const view = membership(
            entries,
            positions,
            instant,
            filters,
            'category',
            false,
            undefined,
            undefined,
            links,
          )
          assert.deepEqual(view.matches, first.indices)
          handoffs++
        }
        checks++
      }
    }
  }
}
// Derive the expected mission status directly from SATCAT rather than
// accepting the UI's partition as a reference for the ranking and globe.
let statusChecks = 0
const expanded =
  manifest.catalog &&
  (() => {
    const statuses = entries.map((e) =>
      e.category !== 'Payload'
        ? null
        : e.ops === '-'
          ? 'inactive'
          : e.ops && ['+', 'P', 'B', 'S', 'X'].includes(e.ops)
            ? 'active'
            : 'unknown',
    )
    const activity = Object.fromEntries(
      operationChoices.map((operation) => {
        const expected = entries.flatMap((_entry, i) => (statuses[i] === operation ? [i] : []))
        const visible = expected.filter((i) => current.mask[i] === 2)
        assert.deepEqual(membership(entries, positions, instant, { ...all, operation }).matches, visible)
        for (const by of dimensions) {
          if (by === 'parent') continue
          const result = aggregate(entries, links, { by, category: 'Payload', operation })
          const union = [...result.rows, result.other]
            .flatMap((group) => group.indices)
            .sort((a, b) => a - b)
          assert.deepEqual(union, expected)
          assert.equal(result.activity[operation], expected.length)
          statusChecks++
        }
        return [operation, { loaded: expected.length, modeled: visible.length }]
      }),
    )
    const byType = (rows: readonly { category: string }[]) =>
      Object.fromEntries(categories.map((c) => [c, rows.filter((e) => e.category === c).length]))
    const missing = directory.filter((e) => e.state === 'unplaced')
    assert.equal(missing.length, manifest.catalog?.unplaced)
    assert.equal(
      entries.length + directory.length,
      new Set([...entries, ...directory].map((e) => e.id)).size,
    )
    const outside = count((i) => !inSpan(entries[i].epoch, instant))
    const availability = Object.fromEntries(
      categories.map((category) => {
        const query = { by: 'country' as const, category }
        const sample = orbitCoverage(
          aggregate(entries, links, query),
          query,
          entries,
          directory,
          current,
        )
        assert(sample)
        const modeled = current.matches.filter((i) => entries[i].category === category).length
        const expired = count(
          (i) => entries[i].category === category && !inSpan(entries[i].epoch, instant),
        )
        assert.deepEqual(sample, {
          modeled,
          outside: expired,
          failed: coverage[category] - modeled - expired,
          unplaced: missing.filter((e) => e.category === category).length,
        })
        return [category, sample]
      }),
    )
    return {
      availability,
      publicCatalog: manifest.catalog,
      searchable: entries.length + directory.length,
      earthOrbit: entries.length + missing.length,
      withoutElements: byType(missing),
      unavailableInSATCAT: missing.filter((e) => e.dataStatus === 'NEA').length,
      provisional: entries.filter(provisional).length,
      alternateNames: count((i) => !!entries[i].alternateName),
      identifiedStages: count((i) => entries[i].category === 'Rocket body' && !!links[i].lineage),
      spacecraftParents: count((i) => links[i].fragmentParent?.kind === 'spacecraft'),
      rocketParents: count((i) => links[i].fragmentParent?.kind === 'stage'),
      spacecraftLinksGCAT: count((i) => entries[i].evidence?.kind === 'spacecraft'),
      stageLinksGCAT: count((i) => entries[i].evidence?.kind === 'stage'),
      debrisCautions: count((i) => entries[i].evidence?.kind === 'uncertain'),
      withheldDebrisLinks: count(
        (i) =>
          entries[i].evidence?.kind === 'uncertain' &&
          !links[i].fragmentParent &&
          !!attribution({ ...entries[i], evidence: undefined }, manifest.kind).fragmentParent,
      ),
      namedStagesGCAT: count((i) => entries[i].evidence?.kind === 'vehicle'),
      stageOrganizations: count((i) => entries[i].category === 'Rocket body' && !!links[i].organization),
      stageCatalogOrganizations: count(
        (i) => entries[i].category === 'Rocket body' && links[i].organizationRole === 'catalog',
      ),
      stageVehicleOrganizations: count(
        (i) => entries[i].category === 'Rocket body' && links[i].organizationRole === 'vehicle',
      ),
      missionHistory: {
        source: 'J. McDowell, GCAT',
        ...historySource,
        withContactEnd: count((i) => !!missionHistory(entries[i], manifest)),
        withoutActivityCode: count((i) => !entries[i].ops && !!missionHistory(entries[i], manifest)),
        unplaced: missing.filter((e) => missionHistory(e, manifest)).length,
        unplacedWithoutActivityCode: missing.filter((e) => !e.ops && missionHistory(e, manifest)).length,
      },
      modeledByType: byType(current.matches.map((i) => entries[i])),
      outsideModelWindow: outside,
      otherModelFailures: entries.length - outside - current.matches.length,
      payloadStatus: activity,
      statusChecks,
      orbitSources: Object.fromEntries(
        ['celestrak', 'spacetrack', 'supgp'].map((s) => [
          s,
          count((i) => entries[i].elementSource === s),
        ]),
      ),
    }
  })()
const report = {
  source: manifest.source,
  coverage: manifest.coverage,
  snapshot: manifest.id,
  modeledAt: new Date(instant).toISOString(),
  loaded: entries.length,
  modeled: current.matches.length,
  rejected: manifest.rejected,
  types: coverage,
  ...expanded,
  orbits,
  note: 'Orbit tags can overlap. Catalog associations describe evidence for each selected dimension. Model availability is evaluated at the publication time or the synthetic epoch.',
  breakdown,
  institutions: count((i) => Boolean(links[i].organization)),
  debrisWithParent: count((i) => entries[i].category === 'Debris' && Boolean(links[i].fragmentParent)),
  recordChecks: checks,
  leadingGroupChecks: handoffs,
  study: { chapters: chapters.length, lessons: lessons.length, terms: glossary.length },
}
await mkdir('docs/results', { recursive: true })
const path =
  manifest.kind === 'demo'
    ? 'docs/results/catalog-demo.json'
    : manifest.catalog
      ? 'docs/results/world-catalog.json'
      : 'docs/results/catalog.json'
await writeFile(path, `${JSON.stringify(report, null, 2)}\n`)
console.log(
  path,
  manifest.source,
  entries.length,
  'loaded,',
  checks,
  'ranking partitions,',
  handoffs,
  'leading group selections matched.',
)

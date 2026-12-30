import { type Operation, operationOf } from '../catalog/operations'
import type { Attribution, Entity } from '../attribution'
import { hasOrbitTag, type OrbitCode } from '../physics/regimes'
import { categories, type Category, type Entry, type CatalogListing } from '../shared'
import { entityFor, type Dimension, type Association } from './entities'
import { clean, type Filters, type Membership } from './filters'
import { inSpan } from './policy'

export type Bucket = {
  entity: Entity | null
  counts: number[]
  indices: number[]
  rank: number
  total: number
}
export type Query = {
  by: Dimension
  category?: Category
  operation?: Operation
  orbit?: OrbitCode
  /** If provided, the exact modeled foreground at the displayed instant. */
  matches?: readonly number[]
}
export function aggregate(entries: readonly Entry[], index: readonly Attribution[], query: Query) {
  if (index.length !== entries.length) throw Error('Catalog metadata changed during aggregation')
  const groups = new Map<string, Bucket>()
  function bucket(entity: Entity | null): Bucket {
    return { entity, counts: [0, 0, 0, 0], indices: [], rank: 0, total: 0 }
  }
  const other = bucket(null)
  const counts = [0, 0, 0, 0]
  const activity = { active: 0, inactive: 0, unknown: 0 }
  const length = query.matches?.length ?? entries.length
  let total = 0
  // Count each object at most once per dimension. Keep all four type
  // columns available for comparison while ranking by a single category.
  for (let k = 0; k < length; k++) {
    const i = query.matches?.[k] ?? k
    const entry = entries[i]
    if (query.orbit && !hasOrbitTag(entry, query.orbit)) continue
    const j = categories.indexOf(entry.category)
    counts[j]++
    const op = operationOf(entry)
    if (op) activity[op]++
    if (query.by === 'parent' && entry.category !== 'Debris') continue
    const entity = entityFor(index[i], query.by)
    let group = entity ? groups.get(entity.id) : other
    if (!group) {
      group = bucket(entity)
      if (entity) groups.set(entity.id, group)
    }
    group.counts[j]++
    if (query.category && entry.category !== query.category) continue
    if (query.operation && query.operation !== op) continue
    group.indices.push(i)
    group.total++
    total++
  }
  const rows = [...groups.values()]
    .filter((g) => g.total)
    .sort(
      (a, b) =>
        b.total - a.total ||
        (a.entity?.name ?? '').localeCompare(b.entity?.name ?? '', 'en') ||
        (a.entity?.id ?? '').localeCompare(b.entity?.id ?? '', 'en'),
    )
  for (let i = 0; i < rows.length; i++)
    rows[i].rank = i > 0 && rows[i - 1].total === rows[i].total ? rows[i - 1].rank : i + 1
  return { rows, other, total, counts, activity, assigned: total - other.total }
}

// Use the same height sample and clock as the atlas. Summing complete
// ranking buckets also includes the unmatched row, even during a text search.
export function orbitCoverage(
  result: ReturnType<typeof aggregate>,
  query: Query,
  entries: readonly Entry[],
  directory: readonly CatalogListing[],
  { heights, instant }: Pick<Membership, 'heights' | 'instant'>,
) {
  if (query.matches || heights.length !== entries.length) return
  let outside = 0,
    failed = 0,
    unplaced = 0
  for (const bucket of [...result.rows, result.other]) {
    for (const i of bucket.indices) {
      if (!inSpan(entries[i].epoch, instant)) outside++
      else if (!(heights[i] > 0) || !Number.isFinite(heights[i])) failed++
    }
  }
  // A catalog-only object cannot be assigned the requested orbit tag.
  if (query.category && !query.orbit) {
    for (const row of directory) {
      if (row.state !== 'unplaced' || row.category !== query.category) continue
      if (!query.operation || operationOf(row) === query.operation) unplaced++
    }
  }
  return { modeled: result.total - outside - failed, outside, failed, unplaced }
}

export function filtersForView(query: Query, current: Filters): Filters {
  const base = query.matches ? current : clean('all')
  return {
    ...base,
    orbit: query.orbit ?? base.orbit,
    categories: query.category ? [query.category] : query.by === 'parent' ? ['Debris'] : base.categories,
    operation: query.operation ?? base.operation,
  }
}

export function filtersForGroup(query: Query, id: string | null, current: Filters): Filters {
  const base = filtersForView(query, current)
  const group: Association = { by: query.by, id }
  return {
    ...base,
    associations: [...(base.associations ?? []).filter((item) => item.by !== group.by), group],
  }
}

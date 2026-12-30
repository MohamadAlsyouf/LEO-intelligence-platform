import { type Operation, operationOf } from '../catalog/operations'
import type { Attribution, Entity } from '../attribution'
import { hasOrbitTag, type OrbitCode } from '../physics/regimes'
import { categories, type Category, type Entry } from '../shared'
import { entityFor, type Dimension, type Association } from './entities'
import { clean, type Filters } from './filters'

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

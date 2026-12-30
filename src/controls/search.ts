import type { Entry } from '../shared'

type SearchEntry = Pick<Entry, 'id' | 'name' | 'designator' | 'alternateName'>

const aliases = new Map([
  ['ISS', '25544'],
  ['ISS ZARYA', '25544'],
  ['ZARYA', '25544'],
  ['INTERNATIONAL SPACE STATION', '25544'],
  ['SPACE STATION', '25544'],
  ['HST', '20580'],
  ['HUBBLE', '20580'],
  ['HUBBLE SPACE TELESCOPE', '20580'],
  ['TIANGONG', '48274'],
  ['TIANHE', '48274'],
])

const normalize = (text: string) =>
  text
    .trim()
    .replace(/\s{2,}|[\t\n\r]/gu, ' ')
    .toUpperCase()

interface SearchRow {
  entry: SearchEntry
  index: number
  name: string
  designator: string
  alternate?: string
}

// Snapshots are immutable. Closing and reopening search must not normalize
// tens of thousands of names again. Discard this index with its source array.
const cache = new WeakMap<readonly SearchEntry[], SearchRow[]>()

export function searchIndex(entries: readonly SearchEntry[]) {
  const previous = cache.get(entries)
  if (previous) return previous
  const rows = entries.map((entry, index) => ({
    entry,
    index,
    name: normalize(entry.name),
    alternate: entry.alternateName && normalize(entry.alternateName),
    designator: entry.designator?.toUpperCase() ?? '',
  }))
  cache.set(entries, rows)
  return rows
}

interface Match {
  index: number
  context: string
}

// Bound work and allocation even for a one-character query on the stress catalog.
// Ties retain the source order within a bucket. We never call the provider here.
export function searchMatches(index: readonly SearchRow[], query: string, limit = 8): Match[] {
  const text = normalize(query)
  if (!text) return []
  const id = text.replace(/^(?:#|NORAD\s*)?(?=\d+$)/, '').replace(/^0+(?=\d+$)/, '')
  const alias = aliases.get(text)
  const buckets = Array.from({ length: 7 }, () => [] as Match[])
  for (const item of index) {
    const { entry, name, designator } = item
    let rank: number
    let context: string
    if (entry.id === id) {
      rank = 0
      context = 'NORAD ID'
    } else if (designator === text) {
      rank = 1
      context = designator
    } else if (entry.id === alias) {
      rank = 2
      context = 'Alias'
    } else if (name === text) {
      rank = 3
      context = 'Name'
    } else if (item.alternate?.includes(text)) {
      rank = item.alternate === text ? 3 : item.alternate.startsWith(text) ? 4 : 5
      context = `Also listed as ${entry.alternateName}`
    } else if (name.startsWith(text)) {
      rank = 4
      context = 'Name prefix'
    } else if (name.includes(text)) {
      rank = 5
      context = 'Name contains'
    } else if (entry.id.startsWith(id) || designator.startsWith(text)) {
      rank = 6
      context = entry.id.startsWith(id) ? 'ID prefix' : designator
    } else {
      continue
    }
    if (buckets[rank].length < limit) buckets[rank].push({ index: item.index, context })
  }
  return buckets.flat().slice(0, limit)
}

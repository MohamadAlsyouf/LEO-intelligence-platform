import { iss, stations, tiangong } from '../catalog/stations'
import type { Entry } from '../shared'

type SearchEntry = Pick<Entry, 'id' | 'name' | 'designator' | 'alternateName'> &
  Partial<Pick<Entry, 'category'>>

const stationIds = stations.map(({ id }) => id)
const aliases = new Map([
  ['SPACE STATION', stationIds],
  ['SPACE STATIONS', stationIds],
  ['ISS', [iss.id]],
  ['ISS ZARYA', [iss.id]],
  ['ZARYA', [iss.id]],
  ['INTERNATIONAL SPACE STATION', [iss.id]],
  ['CSS', [tiangong.id]],
  ['CSS TIANHE', [tiangong.id]],
  ['CHINA SPACE STATION', [tiangong.id]],
  ['CHINESE SPACE STATION', [tiangong.id]],
  ['TIANGONG', [tiangong.id]],
  ['TIANGONG SPACE STATION', [tiangong.id]],
  ['TIANHE', [tiangong.id]],
  ['天宫', [tiangong.id]],
  ['天和', [tiangong.id]],
  ['HST', ['20580']],
  ['HUBBLE', ['20580']],
  ['HUBBLE SPACE TELESCOPE', ['20580']],
])

const normalize = (text: string) =>
  text
    .trim()
    .replace(/\s{2,}|[\t\n\r]/gu, ' ')
    .toUpperCase()

export const aliasIds = (query: string) => aliases.get(normalize(query))

// Compact imports can omit the type. An explicit stage or fragment should
// only match its own name and identifiers, even if its ID is familiar.
export const matchesAlias = (entry: SearchEntry, ids: string[] | undefined) =>
  ids?.includes(entry.id) && entry.category !== 'Debris' && entry.category !== 'Rocket body'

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
    } else if (matchesAlias(entry, alias)) {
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

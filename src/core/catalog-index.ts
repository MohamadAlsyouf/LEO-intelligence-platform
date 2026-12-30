import type { Entry } from '../shared'
import { labelsFor } from './filters'

// Build once in the population worker, using exactly the accepted row order.
// Neither the histogram mask nor a change of simulation UTC changes this order.
export function catalogIndex(entries: Entry[]) {
  const names = entries.map((entry) => entry.name)
  const byName = new Uint32Array(entries.length)
  for (let i = 0; i < byName.length; i++) byName[i] = i
  byName.sort((i, j) => (names[i] < names[j] ? -1 : names[i] > names[j] ? 1 : i - j))
  return { byName, owner: labelsFor(entries, 'owner'), group: labelsFor(entries, 'group') }
}

export type CatalogIndex = ReturnType<typeof catalogIndex>

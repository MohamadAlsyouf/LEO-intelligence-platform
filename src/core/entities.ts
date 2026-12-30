import type { Attribution, Entity } from '../attribution'
import type { Category } from '../shared'

export const dimensions = ['country', 'parent', 'company', 'agency', 'organization', 'owner'] as const
export type Dimension = (typeof dimensions)[number]
export interface Association {
  by: Dimension
  id: string | null
}
export const dimensionLabels: Record<Dimension, string> = {
  country: 'Countries',
  parent: 'Parents',
  company: 'Companies',
  agency: 'Agencies',
  organization: 'Organizations',
  owner: 'Source codes',
}
export const unassigned: Record<Dimension, string> = {
  country: 'No single country',
  parent: 'Unknown parent',
  company: 'No company match',
  agency: 'No agency match',
  organization: 'No organization match',
  owner: 'No source code',
}
export function entityFor(row: Attribution, by: Dimension): Entity | null {
  if (by === 'parent') return row.fragmentParent
  if (by === 'country' || by === 'owner') return row[by]
  const org = row.organization
  return org?.kind === by || (by === 'organization' && org?.kind === 'joint') ? org : null
}
export function isAssociated(row: Attribution, wanted: Association, category?: Category) {
  // Broadening an unknown-parent filter must never admit intact payloads.
  if (wanted.by === 'parent' && category !== 'Debris' && !row.fragmentParent) return false
  return (entityFor(row, wanted.by)?.id ?? null) === wanted.id
}
export function associationName(index: readonly Attribution[], wanted: Association) {
  if (wanted.id === null) return unassigned[wanted.by]
  for (const row of index) {
    const entity = entityFor(row, wanted.by)
    if (entity?.id === wanted.id) return entity.name
  }
  return undefined
}

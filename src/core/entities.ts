import type { Attribution, Entity } from '../attribution'

export const dimensions = ['country', 'company', 'agency', 'organization', 'owner'] as const
export type Dimension = (typeof dimensions)[number]
export interface Association {
  by: Dimension
  id: string | null
}
export const dimensionLabels: Record<Dimension, string> = {
  country: 'Countries',
  company: 'Companies',
  agency: 'Agencies',
  organization: 'Organizations',
  owner: 'Source codes',
}
export const unassigned: Record<Dimension, string> = {
  country: 'No single country',
  company: 'No company match',
  agency: 'No agency match',
  organization: 'No organization match',
  owner: 'No source code',
}
export function entityFor(row: Attribution, by: Dimension): Entity | null {
  if (by === 'country' || by === 'owner') return row[by]
  const org = row.organization
  return org?.kind === by || (by === 'organization' && org?.kind === 'joint') ? org : null
}
export function isAssociated(row: Attribution, wanted: Association) {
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

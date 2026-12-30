import type { GPRecord } from '../shared'

export type ObjectIdentity = Pick<
  GPRecord,
  'id' | 'name' | 'owner' | 'category' | 'designator' | 'evidence'
>
export type OrganizationKind = 'company' | 'agency' | 'organization' | 'joint'
export interface Entity {
  readonly id: string
  readonly name: string
  readonly kind:
    | 'country'
    | 'historical'
    | 'spacecraft'
    | 'stage'
    | OrganizationKind
    | 'synthetic'
    | 'unknown'
}
export interface Organization extends Entity {
  readonly kind: OrganizationKind
}
export interface AttributionSource {
  readonly label: string
  readonly url: string
}
export interface Attribution {
  /** Single-country or explicitly historical catalog source. No inference from a brand. */
  readonly country: Entity | null
  /** All reported source codes, including multinational and non-state codes. */
  readonly owner: Entity | null
  /** One association at most. A spacecraft family does not establish its present operator. */
  readonly organization: Organization | null
  readonly organizationRole: 'mission' | 'parent' | 'vehicle' | 'catalog' | null
  /** Original spacecraft or rocket stage, keyed by its NORAD number even if its operator is unknown. */
  readonly fragmentParent: Entity | null
  readonly lineage: string | null
  readonly note: string
  readonly evidence: 'catalog' | 'family' | 'identity' | 'lineage' | 'unverified' | 'synthetic'
  readonly sources: readonly AttributionSource[]
}

export type Association = Omit<Attribution, 'country' | 'owner' | 'fragmentParent'> & {
  readonly fragmentParent?: Entity
}

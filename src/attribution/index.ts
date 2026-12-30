import type { SourceKind } from '../shared'
import { corroborated } from './catalogEvidence'
import { corroborate } from './corroborate'
import { lineage } from './lineage'
import { mission } from './missions'
import { catalogOrganization, catalogSource, sourceCodes } from './sources'
import type { Association, Attribution, Entity, ObjectIdentity } from './types'

export type {
  Attribution,
  AttributionSource,
  Entity,
  ObjectIdentity,
  Organization,
  OrganizationKind,
} from './types'

const catalogReferences = [sourceCodes]
const byAssociation = new WeakMap<Association, Map<string, Attribution>>()
const indexes = new WeakMap<readonly ObjectIdentity[], Map<SourceKind, readonly Attribution[]>>()
const imported = 'Based on unverified fields in the local import. '

function synthetic(code: string): Attribution {
  return {
    owner: code ? { id: `synthetic-${code}`, name: code, kind: 'synthetic' } : null,
    country: null,
    organization: null,
    organizationRole: null,
    fragmentParent: null,
    evidence: 'synthetic',
    lineage: null,
    note: 'This is a simulated object. Its name, source and identifiers do not establish a real affiliation.',
    sources: [],
  }
}

function simulatedIndex(entries: readonly ObjectIdentity[]) {
  // Demo and benchmark catalogs repeat a handful of labels across up to
  // 100,000 objects. Keep this map local to the catalog being indexed.
  const labels = new Map<string, Attribution>()
  return entries.map((entry) => {
    const code = entry.owner?.trim().toUpperCase() ?? ''
    let row = labels.get(code)
    if (!row) {
      row = synthetic(code)
      labels.set(code, row)
    }
    return row
  })
}

function catalogNote(owner: Entity | null, category: ObjectIdentity['category']) {
  if (!owner) return 'No catalog source is supplied. The object has no verified affiliation.'
  if (owner.kind === 'unknown') return 'The supplied code has no verified mapping in this source key.'
  if (owner.kind === 'historical') return 'This code combines historical and modern catalog records.'
  if (owner.kind === 'joint')
    return 'The catalog lists a partnership. Each joint object is counted once.'
  if (category === 'Debris')
    return 'The catalog source alone cannot establish the parent or assign fault.'
  if (category === 'Rocket body')
    return 'The catalog source alone cannot identify the vehicle manufacturer.'
  if (owner.kind === 'country')
    return 'This country is the catalog source. No organization was identified.'
  return 'The catalog names this organization. Its current ownership and operating role may differ.'
}

function associated(
  link: Association,
  owner: Entity | null,
  country: Entity | null,
  isImport: boolean,
): Attribution {
  // Match data and citations are shared across a constellation. Only the finite,
  // recognized code set reaches this cache, never arbitrary object names or IDs.
  let variants = byAssociation.get(link)
  if (!variants) {
    variants = new Map()
    byAssociation.set(link, variants)
  }
  const key = (isImport ? 'import-' : '') + (owner?.id ?? '')
  let result = variants.get(key)
  if (!result) {
    // A historical link can identify a stage or a fragment without naming
    // its operator. Preserve the object's own institutional source in that
    // case. Never copy the institution of a parent or another launch piece.
    const listed = !link.organization && owner && catalogOrganization(owner.id)
    result = {
      country,
      owner,
      organization: listed || link.organization,
      organizationRole: listed ? 'catalog' : link.organizationRole,
      fragmentParent: link.fragmentParent ?? null,
      evidence: isImport ? 'unverified' : link.evidence,
      lineage: link.lineage,
      note:
        (isImport ? imported : '') +
        link.note +
        (listed ? ' The organization comes from this object’s catalog source code alone.' : ''),
      sources: owner ? [...link.sources, sourceCodes] : link.sources,
    }
    variants.set(key, result)
  }
  return result
}

/** Interpret satellite metadata locally. Never inherit a country from a company,
 * a mission from a launch vehicle or an attribution from a catalog query group. */
export function attribution(entry: ObjectIdentity, kind: SourceKind): Attribution {
  const supplied = entry.owner?.trim().toUpperCase() ?? ''
  if (kind === 'demo' || kind === 'benchmark') return synthetic(supplied)
  const owner = catalogSource(supplied)
  const code = owner?.id ?? ''
  const country = owner?.kind === 'country' || owner?.kind === 'historical' ? owner : null
  const name = entry.name.trim().toUpperCase()
  const isImport = kind === 'import'
  if (owner?.kind === 'unknown' && entry.category === 'Payload') {
    const documented = corroborate(code, name)
    // The country is supported for this payload only. Keep a single source
    // label for all occurrences of the code, regardless of catalog order.
    if (documented) return associated(documented, owner, documented.country, isImport)
  }
  const base = mission(entry, name, code) ?? lineage(entry, name, code)
  const link = kind === 'public' ? corroborated(entry, base) : base
  if (link) return associated(link, owner, country, isImport)
  const organization = catalogOrganization(code) ?? null
  return {
    country,
    owner,
    organization,
    organizationRole: organization ? 'catalog' : null,
    fragmentParent: null,
    evidence: !owner || owner.kind === 'unknown' || isImport ? 'unverified' : 'catalog',
    lineage: null,
    note: (isImport ? imported : '') + catalogNote(owner, entry.category),
    sources: owner ? catalogReferences : [],
  }
}

/** Aligned with the immutable catalog entries, independent of time, camera and filters. */
export function attributionIndex(
  entries: readonly ObjectIdentity[],
  kind: SourceKind,
): readonly Attribution[] {
  let versions = indexes.get(entries)
  if (!versions) {
    versions = new Map()
    indexes.set(entries, versions)
  }
  let index = versions.get(kind)
  if (!index) {
    index =
      kind === 'demo' || kind === 'benchmark'
        ? simulatedIndex(entries)
        : entries.map((entry) => attribution(entry, kind))
    versions.set(kind, index)
  }
  return index
}

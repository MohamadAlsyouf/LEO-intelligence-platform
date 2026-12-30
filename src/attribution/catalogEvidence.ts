import type { Association, ObjectIdentity } from './types'

const source = {
  label: 'J. McDowell · GCAT object records',
  url: 'https://planet4589.org/space/gcat/web/cat/cols.html',
}
const common = {
  organization: null,
  organizationRole: null,
  evidence: 'lineage',
  sources: [source],
} as const
const uncertain: Association = {
  ...common,
  evidence: 'unverified',
  lineage: null,
  note: 'The catalogs leave the origin uncertain. A fragment name or a shared launch alone cannot establish the parent.',
}

// The server checks all IDs, pieces and source codes against the complete
// satellite catalog before publishing. A component or a conflicting parent
// must not become a spacecraft fragment through a looser name-only match.
export function corroborated(
  entry: ObjectIdentity,
  existing: Association | undefined,
): Association | undefined {
  const link = entry.evidence
  if (!link) return existing
  if (link.kind === 'vehicle') {
    if (entry.category !== 'Rocket body') return existing
    return (
      existing ?? {
        ...common,
        lineage: link.name,
        note: 'GCAT identifies the stage by its catalog number and launch piece. A stage identity alone does not identify its manufacturer.',
      }
    )
  }
  if (entry.category !== 'Debris') return existing
  if (link.kind === 'uncertain') return uncertain
  if (existing?.fragmentParent) {
    return existing.fragmentParent.id === link.id && existing.fragmentParent.kind === link.kind
      ? existing
      : uncertain
  }
  const stage = link.kind === 'stage'
  return {
    ...common,
    fragmentParent: { kind: link.kind, name: link.name, id: link.id },
    lineage: `${link.name} · ${link.designator}`,
    note: `GCAT links this fragment to ${stage ? 'rocket stage' : 'spacecraft'} ${link.designator} (NORAD ${link.id}). The satellite catalog confirms compatible names, launch pieces and source codes. These records do not establish the cause of the breakup.`,
  }
}

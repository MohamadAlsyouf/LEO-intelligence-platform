import type { GPRecord, Manifest } from '../shared'

export const elementSources = {
  spacetrack: 'Space-Track via SatTrack',
  supgp: 'CelesTrak SupGP via SatTrack',
  celestrak: 'CelesTrak GP',
}

export function elementFetch(entry: Pick<GPRecord, 'elementSource'>, manifest: Manifest) {
  if (!entry.elementSource) return manifest.fetched
  return (
    (entry.elementSource === 'celestrak'
      ? manifest.catalog?.gpFetched
      : manifest.catalog?.satTrack?.fetched) ?? manifest.fetched
  )
}

/** Analyst numbers may be reassigned. Saved scenes can link to the original snapshot while it remains available. */
export function provisional(entry: Pick<GPRecord, 'name' | 'groups' | 'designator'>) {
  return (
    entry.groups.includes('analyst') || (!entry.designator && /^TBA - TO BE ASSIGNED$/i.test(entry.name))
  )
}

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

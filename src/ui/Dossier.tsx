import { ArrowUpRight, BookOpen, ChartNoAxesColumn, ChevronDown } from 'lucide-react'
import { useMemo } from 'react'
import { attribution, type Entity } from '../attribution'
import type { Atlas } from '../core/atlas'
import type { Dimension } from '../core/entities'
import { orbitEvidence, orbitInfo, orbitTags, type OrbitCode } from '../physics/regimes'
import type { Entry, Manifest, Units } from '../shared'

const lessonFor: Record<OrbitCode, string> = {
  LEO: 'leo',
  MEO: 'meo',
  GSO: 'geo',
  GEO: 'geo',
  SSO: 'sso',
  HEO: 'heo',
  GTO: 'heo',
  Molniya: 'heo',
  Polar: 'polar',
  Retrograde: 'polar',
  High: 'orbit',
  Crossing: 'orbit',
  Unknown: 'orbit',
}

// Keep a plain-language definition in the collapsed inspector. The disclosure
// supplies the measurement, full meaning and evidence for every overlapping tag.
function brief(code: OrbitCode, imperial: boolean) {
  return {
    LEO: `Low Earth orbit · Up to ${imperial ? '1,243 mi' : '2,000 km'}.`,
    MEO: 'Medium Earth orbit · Between low and geostationary orbits.',
    GSO: 'Geosynchronous · One orbit per rotation of Earth.',
    GEO: 'Geostationary · Nearly fixed above the equator.',
    SSO: 'Sun-synchronous candidate · Similar local solar time on each pass.',
    HEO: 'Highly elliptical · Spends longer near its highest point.',
    GTO: 'Transfer-like · Its high point reaches the geostationary region.',
    Molniya: 'Molniya-like · A long dwell over high northern latitudes.',
    High: 'High Earth orbit · Entirely above geostationary altitude.',
    Polar: 'Polar · Crosses near both poles.',
    Retrograde: 'Retrograde · Moves against Earth’s rotation.',
    Crossing: 'Crosses between altitude regions on each orbit.',
    Unknown: 'Insufficient evidence for an orbit family.',
  }[code]
}
export function Dossier({
  a,
  entry,
  manifest,
  units,
}: {
  a: Atlas
  entry: Entry
  manifest: Manifest
  units: Units
}) {
  const tags = useMemo(() => orbitTags(entry), [entry])
  const data = useMemo(() => attribution(entry, manifest.kind), [entry, manifest.kind])
  const { owner, country, organization: org, lineage, organizationRole: role } = data
  const imported = manifest.kind === 'import'
  const debris = entry.category === 'Debris'
  const synthetic = data.evidence === 'synthetic'
  const association = [org?.name, country?.name ?? (org ? undefined : owner?.name)]
    .filter(Boolean)
    .join(' · ')
  const origin = debris
    ? (lineage ? `From ${lineage.split(' · ')[0]}` : 'Parent unknown') +
      (owner ? ` · ${owner.name}` : '')
    : lineage?.split(' · ')[0] || association || (synthetic ? 'Simulated object' : 'Source unknown')
  function row(by: Dimension, label: string, entity: Entity) {
    return (
      <button
        type="button"
        className="icon origin-row"
        title={`View rankings for ${entity.name}`}
        onClick={() => a.workspace({ page: 'rankings', association: { by, id: entity.id } })}
      >
        <span>{label}</span>
        <strong>{entity.name}</strong>
        <ChartNoAxesColumn size={15} />
      </button>
    )
  }
  return (
    <div className="dossier">
      <details className="orbit-facts">
        <summary>
          <span className="sr-only">Orbit types </span>
          <span className="orbit-tags">
            {tags.map((code) => (
              <b key={code} title={orbitInfo[code].name}>
                {code}
              </b>
            ))}
          </span>
          <ChevronDown size={15} />
          <span className="tag-summary">{brief(tags[0], units === 'imperial')}</span>
        </summary>
        <p>Estimated from mean elements at the catalog epoch. An orbit can fit several descriptions.</p>
        {tags.map((code) => (
          <section key={code}>
            <h4>{orbitInfo[code].name}</h4>
            <p>{orbitInfo[code].summary}</p>
            <span className="evidence">{orbitEvidence(entry, code, units)}</span>
            <button
              type="button"
              className="icon"
              onClick={() => a.workspace({ page: 'guide', lesson: lessonFor[code] })}
            >
              <BookOpen size={15} />
              Study {code}
              <ArrowUpRight size={13} />
            </button>
          </section>
        ))}
      </details>
      <details className="origin-facts">
        <summary>
          <span className="sr-only">Source and attribution </span>
          <span>
            {debris && <i />}
            {imported ? 'File · ' : synthetic ? 'Demo · ' : ''}
            {origin}
          </span>
          <ChevronDown size={15} />
        </summary>
        {lineage && <h4>{lineage}</h4>}
        <p>{data.note}</p>
        {owner && row('owner', synthetic ? 'Simulated code' : `Code ${entry.owner}`, owner)}
        {country &&
          row('country', country.kind === 'historical' ? 'Historical group' : 'Country', country)}
        {org &&
          row(
            org.kind === 'joint' ? 'organization' : org.kind,
            role === 'parent'
              ? 'Parent mission'
              : role === 'vehicle'
                ? 'Vehicle'
                : role === 'mission'
                  ? 'Mission'
                  : 'Association',
            org,
          )}
        {data.sources.map((source) => (
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
            {source.label} <ArrowUpRight size={13} />
          </a>
        ))}
        {debris && (
          <button
            className="icon"
            type="button"
            onClick={() => a.workspace({ page: 'guide', lesson: 'debris' })}
          >
            <BookOpen size={15} />
            Study space debris
          </button>
        )}
      </details>
    </div>
  )
}

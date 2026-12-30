import { MissionHistory } from './MissionHistory'
import { provisional } from '../catalog/origins'
import { operationInfo } from '../catalog/operations'
import { operationLabels } from '../core/filters'
import { ArrowUpRight, BookOpen, ChartNoAxesColumn, ChevronDown } from 'lucide-react'
import { useMemo } from 'react'
import { attribution, type Entity } from '../attribution'
import type { Atlas } from '../core/atlas'
import type { Dimension } from '../core/entities'
import { orbitEvidence, orbitInfo, orbitRule, orbitTags, type OrbitCode } from '../physics/regimes'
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
    SSO: 'Sun-synchronous candidate · Similar solar time on passes in the same direction.',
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
  const { owner, country, organization: org, lineage, fragmentParent, organizationRole: role } = data
  const basis = {
    catalog: 'Catalog source code',
    family: 'Spacecraft family and catalog code',
    identity: 'Matched mission record',
    lineage:
      entry.category === 'Rocket body'
        ? 'Launch vehicle evidence'
        : fragmentParent?.kind === 'stage'
          ? 'Rocket stage evidence'
          : 'Parent spacecraft evidence',
    synthetic: 'Simulated record',
    unverified: manifest.kind === 'import' ? 'Unverified file' : 'Unverified association',
  }[data.evidence]
  const temporary = manifest.kind === 'public' && provisional(entry)
  const imported = manifest.kind === 'import'
  const status =
    entry.category === 'Payload' && (manifest.catalog || entry.ops)
      ? operationInfo(entry.ops)
      : undefined
  const debris = entry.category === 'Debris'
  const synthetic = data.evidence === 'synthetic'
  const association = [org?.name, country?.name ?? (org ? undefined : owner?.name)]
    .filter(Boolean)
    .join(' · ')
  const origin = debris
    ? (fragmentParent ? `From ${fragmentParent.name}` : 'Parent unknown') +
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
            {lessonFor[code] === 'orbit' && <p>{orbitRule(code, units)}</p>}
            <button
              type="button"
              className="icon"
              onClick={() =>
                a.workspace({
                  page: 'guide',
                  lesson: lessonFor[code],
                  comparison: code === 'GSO' || code === 'GEO' ? code : undefined,
                })
              }
            >
              <BookOpen size={15} />
              Study {lessonFor[code] === 'orbit' ? 'orbit basics' : code}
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
            {status && (
              <b className="status-mark" data-op={status.operation}>
                {status.operation === 'unknown' ? 'Status unknown' : operationLabels[status.operation]}
              </b>
            )}
            {imported ? 'File · ' : synthetic ? 'Demo · ' : ''}
            {temporary ? 'Provisional track' : origin}
          </span>
          <ChevronDown size={15} />
        </summary>
        {status && (
          <section>
            <h4>
              {status.label}
              {entry.ops && ` · SATCAT ${entry.ops}`}
            </h4>
            <p>{status.description}</p>
            <a href="https://celestrak.org/satcat/status.php" target="_blank" rel="noreferrer">
              Payload status codes <ArrowUpRight size={13} />
            </a>
          </section>
        )}
        {temporary && (
          <section>
            <h4>Provisional tracking number</h4>
            <p>
              This object has no confirmed catalog identity. Analysts can reassign this number. A saved
              scene links to this edition while the snapshot remains available.
            </p>
            <a href="https://www.space-track.org/documentation" target="_blank" rel="noreferrer">
              Space-Track · Analyst objects <ArrowUpRight size={13} />
            </a>
          </section>
        )}
        <MissionHistory row={entry} manifest={manifest} />
        {lineage && <h4>{lineage}</h4>}
        {entry.evidence?.kind === 'vehicle' && entry.evidence.name !== lineage && (
          <p>Stage · GCAT · {entry.evidence.name}</p>
        )}
        <span className="evidence">{basis}</span>
        <p>{data.note}</p>
        {entry.alternateName && (
          <p>
            Also listed as <strong>{entry.alternateName}</strong>.
          </p>
        )}
        {fragmentParent &&
          row(
            'parent',
            fragmentParent.kind === 'stage' ? 'Parent rocket stage' : 'Parent spacecraft',
            fragmentParent,
          )}
        {owner && row('owner', synthetic ? 'Simulated code' : `Code ${entry.owner}`, owner)}
        {country &&
          row('country', country.kind === 'historical' ? 'Historical group' : 'Country', country)}
        {org &&
          row(
            org.kind === 'joint' ? 'organization' : org.kind,
            role === 'parent'
              ? 'Mission association'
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

import { useMemo } from 'react'
import { orbitChoice, withOrbit } from '../core/filters'
import { lessonFor } from '../study/orbit-lessons'
import { provisional } from '../catalog/origins'
import { ArrowUpRight, Check, FileUp, RefreshCcw } from 'lucide-react'
import type { Atlas, Model } from '../core/atlas'
import { ago, count, inSpan, stale, utc } from '../core/policy'
import { orbitMenu, orbitInfo, orbitTags, type OrbitCode } from '../physics/regimes'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import type { Panel } from '../shared'
import { Altitude } from './Altitude'
import { Editions } from './Editions'
import Ground from './Ground'
import { Profile, Settings, Share } from './Identity'
import { Catalog, FiltersPanel, LayersPanel } from './PopulationPanels'
import './panels.css'

export type BodyProps = { a: Atlas; s: Model; panel: Panel }

function Coverage({ a, s }: BodyProps) {
  const m = s.manifest,
    c = m?.catalog
  if (!m || !c) return null
  const { instant, heights } = s.members
  let temporary = 0,
    outside = 0,
    valid = 0
  for (let i = 0; i < s.entries.length; i++) {
    if (provisional(s.entries[i])) temporary++
    if (!inSpan(s.entries[i].epoch, instant)) outside++
    else if (heights[i] > 0 && Number.isFinite(heights[i])) valid++
  }
  const failed = m.valid - outside - valid
  const loading = heights.length !== s.entries.length
  const row = (name: string, n: number) => (
    <div>
      <dt>{name}</dt>
      <dd>{count(n)}</dd>
    </div>
  )
  return (
    <>
      <dl className="coverage-totals">
        {row('With orbital elements', m.valid)}
        {temporary > 0 && row('Of these, provisional tracks', temporary)}
        {!loading && (
          <>
            {row('Modeled at selected UTC', valid)}
            {row('Outside ±14 days', outside)}
            {failed > 0 && row('Unavailable in SGP4', failed)}
          </>
        )}
        {!!c.satcatRows && (
          <>
            {row('Earth orbit without elements', c.unplaced)}
            {row('Reentered', c.decayed)}
            {row('Other records', c.other)}
          </>
        )}
      </dl>
      <button type="button" onClick={() => a.workspace({ page: 'directory' })}>
        Object directory · {count(s.entries.length + s.directory.length)} <ArrowUpRight size={15} />
      </button>
      <p>
        Counts cover all loaded orbits before globe filters. {count(c.merged)} overlapping element
        records were combined by NORAD ID.{' '}
        {c.satcatRows ? (
          <>
            Of {count(c.satcatRows)} SATCAT entries, {count(c.retired)} with elements were set aside as
            historical or outside independent Earth orbit.{' '}
          </>
        ) : (
          'The full SATCAT is unavailable. Source codes and payload status may be missing. '
        )}
        {temporary > 0 && 'Analyst numbers are provisional and may be reused between editions. '}
        Some orbits are withheld, lost or unpublished. Smaller debris can escape detection.
      </p>
      {c.gcatEdition && (
        <p>
          Stage names and debris origins use a dated adaptation of{' '}
          <a href="https://planet4589.org/space/gcat/" target="_blank" rel="noreferrer">
            J. McDowell’s GCAT
          </a>{' '}
          · {c.gcatEdition} ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          .
        </p>
      )}
      {c.gpFetched && <p>CelesTrak GP retrieved {utc(c.gpFetched)}</p>}
      {c.satTrack && (
        <>
          <p className={stale(c.satTrack.fetched) ? 'warn' : ''}>
            SatTrack · {count(c.satTrack.rows)} records
            <br />
            Published {utc(c.satTrack.published)}
            <br />
            Retrieved {utc(c.satTrack.fetched)}
          </p>
          <p>
            Orbital data from USSPACECOM via Space-Track.org. SatTrack objects release{' '}
            <code>{c.satTrack.run}</code>. For education only. Do not use public elements for conjunction
            assessment.
          </p>
          <a href="https://www.sattrackapp.com/data/api" target="_blank" rel="noreferrer">
            SatTrack release notes <ArrowUpRight size={14} />
          </a>
        </>
      )}
      <a href="https://celestrak.org/satcat/" target="_blank" rel="noreferrer">
        CelesTrak satellite catalog <ArrowUpRight size={14} />
      </a>
    </>
  )
}

function Sources({ a, s, panel }: BodyProps) {
  const { manifest: m, latest } = s
  return (
    <div className="stack">
      {m && (
        <>
          <h3>{m.source}</h3>
          <p>
            {m.coverage}. {count(m.valid)} valid records, {count(m.rejected)} rejected.
            {m.kind === 'public' && !m.catalog && ' This subset does not include every tracked object.'}
          </p>
          {m.kind === 'public' && (
            <>
              <p className={a.earlier ? 'warn' : ''}>
                {a.earlier ? 'Earlier edition' : 'Published'} · {utc(m.generated)}
              </p>
              {a.earlier && (
                <button type="button" className="primary full" onClick={a.current}>
                  Return to latest edition
                </button>
              )}
              <Editions key={m.id} a={a} manifest={m} />
              <p className={stale(m.fetched) ? 'warn' : ''}>
                {m.catalog ? 'Oldest GP retrieval' : 'Snapshot fetched'} {ago(m.fetched)} ·{' '}
                {utc(m.fetched)}
              </p>
              <Coverage a={a} s={s} panel={panel} />
              {m.gpUpdated && <p>GP file updated {utc(m.gpUpdated)}</p>}
              {m.metadataTime && <p>SATCAT fetched {utc(m.metadataTime)}</p>}
              {m.metadataUpdated && <p>SATCAT updated {utc(m.metadataUpdated)}</p>}
              <p>
                Content ID <code>{m.id}</code>
              </p>
            </>
          )}
          {m.kind === 'demo' && (
            <p>
              This demo uses simulated orbits, including space station examples, and invented owner
              codes. No real catalog records are included.
            </p>
          )}
          {m.kind === 'historical' && (
            <p>
              Archived January 2014 ISS elements from Brandon Rhodes’s Skyfield example. The replay
              starts at January 23, 00:00 UTC.
            </p>
          )}
          <p>
            Element epochs span {utc(m.epochs[0])} to {utc(m.epochs[1])}.
          </p>
          {s.issues.map((issue) => (
            <p key={issue} className="warn">
              {issue}
            </p>
          ))}
        </>
      )}
      <p>{s.status}</p>
      {latest && latest.id !== m?.id && !a.earlier && (
        <button type="button" className="primary full" onClick={a.current}>
          Load {latest.catalog?.satTrack ? 'public catalog' : 'CelesTrak'} · {ago(latest.fetched)}
        </button>
      )}
      <button type="button" onClick={() => void a.refresh(true)}>
        <RefreshCcw size={16} />
        Check for updates
      </button>
      <hr />
      {!a.publicCatalogOnly && (
        <button type="button" className="full" onClick={() => a.switchSource({ kind: 'demo' })}>
          Synthetic demo
        </button>
      )}
      <button type="button" className="full" onClick={() => a.switchSource({ kind: 'historical' })}>
        Historical ISS · 2014
      </button>
      <button
        type="button"
        className="full"
        onClick={() => document.getElementById('local-gp')?.click()}
      >
        <FileUp size={16} />
        Load GP file
      </button>
      <p>
        Choose CelesTrak GP CSV or OMM JSON up to 32 MiB. Files stay in this tab and replace the current
        set.
      </p>
      <h3>Model limits</h3>
      <p>
        Illustrations represent object types. Marker size and orientation are for readability. A question
        mark indicates an unknown type.
      </p>
      <p>
        Positions are computed using SGP4. Uncertainty grows away from epoch and after maneuvers.
        Snapshots older than six hours and estimates over three days from epoch are flagged. States
        beyond ±14 days and failed propagations are hidden.
      </p>
      <p>
        For education and exploration only. A close approach on the screen cannot establish conjunction
        risk or safety. LeoLabs data is not configured.
      </p>
      <h3>Credits</h3>
      <p>
        Earth imagery from NASA Earth Observatory. Blue Marble Next Generation (2004), Black Marble
        (2016) and a MODIS cloud composite (2002). Lighting follows simulation UTC. Clouds are a static
        composite.
      </p>
      <a
        href="https://celestrak.org/NORAD/documentation/gp-data-formats.php"
        target="_blank"
        rel="noreferrer"
      >
        CelesTrak GP formats <ArrowUpRight size={14} />
      </a>
      <a href="https://rhodesmill.org/skyfield/earth-satellites.html" target="_blank" rel="noreferrer">
        Skyfield example <ArrowUpRight size={14} />
      </a>
    </div>
  )
}
function Scope({ a, s }: BodyProps) {
  const selected = orbitChoice(s.filters)
  const totals = useMemo(() => {
    const result = new Map<OrbitCode, number>()
    for (const entry of s.entries) {
      for (const tag of orbitTags(entry)) result.set(tag, (result.get(tag) ?? 0) + 1)
    }
    return result
  }, [s.entries])
  const choices = ['all', ...orbitMenu] as const
  return (
    <div className="stack">
      <p>
        Counts include all loaded objects before filters and time limits. An orbit can match several
        types.
      </p>
      <fieldset className="scope-list" aria-label="Choose orbit">
        {choices.map((code) => (
          <button
            type="button"
            className="scope-option"
            key={code}
            aria-pressed={selected === code}
            onClick={() => {
              a.filter(withOrbit(s.filters, code))
              a.close()
            }}
          >
            {code !== 'all' && <strong>{code}</strong>}
            <span>{code === 'all' ? 'All loaded orbits' : orbitInfo[code].name}</span>
            <small>{count(code === 'all' ? s.entries.length : (totals.get(code) ?? 0))}</small>
            {selected === code && <Check size={14} />}
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        onClick={() =>
          a.workspace({
            page: 'guide',
            lesson: selected === 'all' ? 'orbit' : lessonFor[selected],
            comparison: selected === 'GSO' || selected === 'GEO' ? selected : undefined,
          })
        }
      >
        Learn about orbit types <ArrowUpRight size={16} />
      </button>
      <p>
        {s.manifest?.coverage} · {count(s.entries.length)} loaded. {count(s.members.scopeCount)} valid in
        scope before filters. {count(s.members.invalid)} outside model limits or invalid in this scope.
      </p>
      <p>
        Altitude is instantaneous height above WGS84. Mean apogee uses a reference Earth radius and can
        differ from the maximum instantaneous height.
      </p>
      <button type="button" data-panel-link="sources" onClick={() => a.openChild('sources')}>
        Data sources
      </button>
    </div>
  )
}
export default function Panels(props: BodyProps) {
  const { a, s, panel } = props
  switch (panel) {
    case 'altitude':
      return <Altitude {...props} />
    case 'sources':
      return <Sources {...props} />
    case 'scope':
      return <Scope {...props} />
    case 'catalog':
      return <Catalog {...props} />
    case 'filters':
      return <FiltersPanel {...props} />
    case 'layers':
      return <LayersPanel {...props} />
    case 'share':
      return <Share {...props} />
    case 'profile':
      return <Profile {...props} />
    case 'settings':
      return <Settings {...props} />
    case 'ground':
      return <Ground {...props} />
    case 'candidates':
      return (
        <div className="stack">
          <p>Choose an object, closest point first.</p>
          {s.candidates.map((e) => (
            <button
              type="button"
              className="object-row"
              key={e.id}
              data-panel-link={e.id}
              onClick={() => a.inspectFromPanel({ id: e.id })}
            >
              <img data-kind={hardwareKind(e)} src={hardwareImage(hardwareKind(e))} alt="" />
              <span>
                <strong>{e.name}</strong>
                <small>
                  {e.id} · {e.category} · {orbitTags(e)[0]}
                </small>
              </span>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      )
    default:
      return null
  }
}

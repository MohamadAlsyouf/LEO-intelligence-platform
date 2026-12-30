import { ArrowUpRight, Check, FileUp, RefreshCcw } from 'lucide-react'
import type { Atlas, Model } from '../core/atlas'
import { ago, count, stale, utc } from '../core/policy'
import { orbitTags } from '../physics/regimes'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import type { Panel } from '../shared'
import { Altitude } from './Altitude'
import Ground from './Ground'
import { Profile, Settings, Share } from './Identity'
import { Catalog, FiltersPanel, LayersPanel, OrbitFilter } from './PopulationPanels'
import './panels.css'

export type BodyProps = { a: Atlas; s: Model; panel: Panel }

function Sources({ a, s }: BodyProps) {
  const { manifest: m, latest } = s
  return (
    <div className="stack">
      {m && (
        <>
          <h3>{m.source}</h3>
          <p>
            {m.coverage}. {count(m.valid)} valid records, {count(m.rejected)} rejected.
            {m.kind === 'public' && ' This subset does not include every tracked object.'}
          </p>
          {m.kind === 'public' && (
            <>
              <p className={stale(m.fetched) ? 'warn' : ''}>
                Snapshot fetched {ago(m.fetched)} · {utc(m.fetched)}
              </p>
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
              This seeded demonstration uses invented orbits and owner codes, including a simulated
              station. No real catalog records are included.
            </p>
          )}
          {m.kind === 'historical' && (
            <p>
              Archived January 2014 ISS elements from Brandon Rhodes’s Skyfield example. Reset demo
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
      {latest && latest.id !== m?.id && (
        <button type="button" className="primary full" onClick={a.current}>
          Load CelesTrak · {ago(latest.fetched)}
        </button>
      )}
      <button type="button" onClick={() => void a.refresh(true)}>
        <RefreshCcw size={16} />
        Check local cache
      </button>
      <hr />
      <button type="button" className="full" onClick={() => a.switchSource({ kind: 'demo' })}>
        Synthetic demo
      </button>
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
  return (
    <div className="stack">
      {(['leo', 'all'] as const).map((scope) => (
        <button
          type="button"
          className="scope-option"
          key={scope}
          aria-pressed={scope === s.filters.scope}
          onClick={() => {
            a.filter({ ...s.filters, scope, orbit: undefined })
            a.close()
          }}
        >
          {s.filters.scope === scope && <Check size={16} />}
          <span>
            <strong>{scope === 'leo' ? 'Low Earth orbit' : 'All loaded orbits'}</strong>
            <small>
              {scope === 'leo'
                ? 'Mean perigee above zero and apogee at or below 2,000 km.'
                : 'Include higher orbits within the current snapshot. The globe zooms out to fit.'}
            </small>
          </span>
        </button>
      ))}
      <OrbitFilter a={a} s={s} />
      <button type="button" onClick={() => a.workspace({ page: 'guide', lesson: 'orbit' })}>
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
      <button type="button" onClick={() => a.open('sources')}>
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
              onClick={() => a.select({ id: e.id })}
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

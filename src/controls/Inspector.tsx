import { elementFetch, elementSources, provisional } from '../catalog/origins'
import { stationById } from '../catalog/stations'
import { Bookmark, ChevronDown, Orbit, Telescope } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { hardwareImage, hardwareKind, hardwareLabel } from '../scene/hardware'
import { altitudePlot } from './plot'
import { formatUTC, fraction, timeTicks } from './time'
import type { InspectorProps } from './types'
import { useSeek, useWidth, useClockFrame } from './useSeek'
import './inspector.css'

const length = {
  metric: { factor: 1, unit: 'km' },
  imperial: { factor: 1 / 1.609344, unit: 'mi' },
}

const mobile = () => matchMedia('(max-width: 760px)').matches
function watchViewport(notify: () => void) {
  const query = matchMedia('(max-width: 760px)')
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function compass(value: number, positive: string, negative: string) {
  return `${Math.abs(value).toFixed(3)}° ${value < 0 ? negative : positive}`
}

function illumination(shadow: number) {
  if (shadow >= 1) return 'Umbra'
  if (shadow <= 0) return 'Sunlit'
  return `Penumbra · ${Math.round(shadow * 100)}% shadow`
}

type Curve = NonNullable<ReturnType<typeof altitudePlot>>

function Chart({
  curve,
  value,
  unit,
  ...props
}: InspectorProps & { curve: Curve; value: number; unit: string }) {
  const { view, input } = useSeek(curve, {
    ...props,
    label: 'Altitude chart, seek UTC',
    description: `${value.toFixed(1)} ${unit}`,
  })
  const { ref, width, fontSize } = useWidth(240)
  const { scale, y } = view
  const { t } = props
  const ticks = timeTicks(view, width, fontSize * 4.1, fontSize * 3.25).filter((tick) => tick.label)
  const labels = Math.max(...scale.ticks.map((v) => v.label.length))
  const cursor = `${Math.min(1, Math.max(0, fraction(view, t))) * 100}%`
  const line = useRef<HTMLDivElement>(null)
  const dot = useRef<HTMLSpanElement>(null)
  useClockFrame(props.onFrame, (time, sample) => {
    if (!sample || time < view.start || time > view.end) return
    if (line.current) line.current.style.left = `${fraction(view, time) * 100}%`
    if (dot.current) dot.current.style.top = `${y(sample.height * length[props.units].factor) * 100}%`
  })
  return (
    <figure className="ap-altitude">
      <figcaption>
        <span>Altitude ({unit})</span>
        <span>UTC</span>
      </figcaption>
      <div className="ap-plot" ref={ref} style={{ marginLeft: `${labels + 1}ch` }}>
        {scale.ticks.map(({ height, label }) => (
          <div
            key={label}
            aria-hidden="true"
            className="ap-chart-grid"
            style={{ top: `${y(height) * 100}%` }}
          >
            <span>{label}</span>
          </div>
        ))}
        {ticks.map((tick) => (
          <span key={tick.t} aria-hidden="true" className="ap-chart-tick" style={{ left: tick.x }}>
            {tick.label}
          </span>
        ))}
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={view.line}
            fill="none"
            stroke="#a5d6ff"
            strokeWidth="1.65"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div ref={line} className="ap-chart-cursor" aria-hidden="true" style={{ left: cursor }}>
          <span ref={dot} style={{ top: `${y(value) * 100}%` }} />
        </div>
        <input {...input} title="Seek on the altitude chart · Shift + arrow moves one second" />
      </div>
      <span className="sr-only">
        Height above WGS84. From {formatUTC(view.start)} to {formatUTC(view.end)}. Scale{' '}
        {scale.low.toFixed(2)} to {scale.high.toFixed(2)} {unit}. Arrow keys seek one minute.
      </span>
    </figure>
  )
}

function Details({ entry, sample, manifest, units, sourceAge, onSource }: InspectorProps) {
  const { unit, factor } = length[units]
  const measure = (v: number) => `${(v * factor).toFixed(1)} ${unit}`
  return (
    <details className="ap-more">
      <summary>
        Orbit details <ChevronDown aria-hidden="true" size={16} />
      </summary>
      <dl className="ap-stats">
        <div>
          <dt>Mean perigee</dt>
          <dd>{measure(entry.perigee)}</dd>
        </div>
        <div>
          <dt>Mean apogee</dt>
          <dd>{measure(entry.apogee)}</dd>
        </div>
        <div>
          <dt>Latitude</dt>
          <dd>{sample ? compass(sample.latitude, 'N', 'S') : '—'}</dd>
        </div>
        <div>
          <dt>Longitude</dt>
          <dd>{sample ? compass(sample.longitude, 'E', 'W') : '—'}</dd>
        </div>
        <div>
          <dt>Sunlight</dt>
          <dd>{sample ? illumination(sample.shadow) : '—'}</dd>
        </div>
        <div>
          <dt>Designator</dt>
          <dd>{entry.designator || '—'}</dd>
        </div>
        <div>
          <dt>Owner code</dt>
          <dd>{entry.owner || '—'}</dd>
        </div>
        <div>
          <dt>Groups</dt>
          <dd>{entry.groups.join(', ') || '—'}</dd>
        </div>
        {sourceAge && (
          <div>
            <dt>Snapshot</dt>
            <dd>{sourceAge}</dd>
          </div>
        )}
      </dl>
      {manifest.kind === 'public' && (
        <p>
          {entry.elementSource ? elementSources[entry.elementSource] : 'Snapshot'} fetched{' '}
          {formatUTC(elementFetch(entry, manifest))}.
          {entry.owner && ' The source code comes from SATCAT.'}
        </p>
      )}
      {manifest.kind === 'demo' && (
        <p>This synthetic population illustrates orbital motion and uses simulated metadata.</p>
      )}
      <p>
        Altitude uses the WGS84 ellipsoid. Mean apsides and period are approximate. Sunlight is modeled.
        Accuracy decreases away from the epoch and after maneuvers.
      </p>
      {(!entry.designator || !entry.owner || !sample || !entry.groups.length) && (
        <p>— indicates unavailable data.</p>
      )}
      {onSource && (
        <button type="button" data-panel-link="sources" onClick={onSource}>
          Data sources
        </button>
      )}
    </details>
  )
}

export function Inspector(props: InspectorProps) {
  const {
    entry,
    sample,
    samples,
    t,
    manifest,
    units,
    warning,
    watched,
    following,
    groundTrack,
    onWatch,
    onFollow,
    onGroundTrack,
    onGround,
    onOrbit,
    onSeek,
    orbit,
  } = props
  const { unit, factor } = length[units]
  const compact = useSyncExternalStore(watchViewport, mobile)
  const name = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (name.current?.dataset.object !== entry.id) return
    const body = name.current.closest('.panel-body')
    if (body) body.scrollTop = 0
    if (document.activeElement?.closest('.ap-search')) name.current.focus({ preventScroll: true })
  }, [entry.id])
  const curve = useMemo(() => altitudePlot(samples, factor), [samples, factor])
  const chart =
    sample &&
    (curve && t >= curve.start && t <= curve.end ? (
      <Chart {...props} curve={curve} value={sample.height * factor} unit={unit} />
    ) : (
      <p className="ap-chart-missing">Altitude plot unavailable for this interval.</p>
    ))
  const path = props.showPath !== false
  const key = sample && curve && (path || groundTrack) && (
    <div className="ap-arc-key">
      {path && (
        <>
          <span>Past</span>
          <span>Future</span>
        </>
      )}
      {groundTrack && <span className="surface-key">Ground</span>}
    </div>
  )
  const watchText = watched ? 'Remove from watchlist' : 'Add to watchlist'
  const kind = hardwareKind(entry)
  const station = kind === 'station' ? stationById.get(entry.id) : undefined
  const orbitText =
    orbit === 'playing' ? 'Stop orbit' : orbit === 'ended' ? 'Return to start' : 'Play one orbit'
  return (
    <div className="ap-inspector">
      <div className="ap-object">
        <div className="ap-identity">
          <h3 ref={name} tabIndex={-1} data-object={entry.id}>
            {station &&
              !entry.name.toUpperCase().includes(station.name.toUpperCase()) &&
              `${station.name} · `}
            {entry.name}
          </h3>
          <button
            type="button"
            className="icon ap-watch"
            aria-label={watchText}
            title={watchText}
            aria-pressed={watched}
            onClick={onWatch}
          >
            <Bookmark size={21} fill={watched ? 'currentColor' : 'none'} />
          </button>
        </div>
        <img
          data-kind={kind}
          src={hardwareImage(kind)}
          alt={`${hardwareLabel(kind)} illustration`}
          title="Illustration of the object type. Size and orientation are symbolic."
        />
        <p className="ap-identifiers">
          <strong>{entry.category === 'Payload' ? hardwareLabel(kind) : entry.category}</strong>
          <span>
            {entry.category === 'Payload' && 'Payload · '}
            {manifest.kind === 'public' && provisional(entry) ? 'Provisional' : 'NORAD'} {entry.id}
          </span>
        </p>
      </div>
      {props.dossier}
      {warning && <p className="ap-warning">{warning}</p>}
      {!sample && (
        <div className="ap-unavailable">
          No valid model at this time.
          {following && (
            <button type="button" onClick={onFollow}>
              Stop following
            </button>
          )}
          <button type="button" onClick={() => onSeek(entry.epoch)}>
            Go to element epoch
          </button>
        </div>
      )}
      <dl className="ap-stats">
        <div>
          <dt title="Geodetic height above WGS84">Altitude</dt>
          <dd>{sample ? `${(sample.height * factor).toFixed(1)} ${unit}` : '—'}</dd>
        </div>
        <div>
          <dt>Inertial speed</dt>
          <dd>{sample ? `${(sample.speed * factor).toFixed(2)} ${unit}/s` : '—'}</dd>
        </div>
        <div>
          <dt>Inclination</dt>
          <dd>{entry.inclination.toFixed(2)}°</dd>
        </div>
        <div>
          <dt>Period</dt>
          <dd>{entry.period.toFixed(1)} min</dd>
        </div>
      </dl>
      {sample && (
        <>
          {!compact && chart}
          <div className="ap-follow">
            <button type="button" className="primary" aria-pressed={following} onClick={onFollow}>
              {following ? 'Stop following' : 'Follow'}
            </button>
            <button type="button" aria-pressed={groundTrack} onClick={onGroundTrack}>
              Ground track
            </button>
          </div>
          {!compact && key}
        </>
      )}
      <div className="ap-analysis">
        {(sample || orbit) && onOrbit && (
          <button type="button" className="icon" onClick={onOrbit}>
            <Orbit size={16} />
            {orbitText}
          </button>
        )}
        <button type="button" className="icon" data-panel-link="ground" onClick={onGround}>
          <Telescope size={16} />
          Ground view
        </button>
      </div>
      {compact && chart}
      {compact && key}
      <div className="ap-provenance">
        <span>
          {manifest.source} · {sample ? 'Modeled' : 'Model unavailable'}
        </span>
        <span>
          Epoch <time dateTime={new Date(entry.epoch).toISOString()}>{formatUTC(entry.epoch)}</time>
        </span>
      </div>
      <Details {...props} />
    </div>
  )
}

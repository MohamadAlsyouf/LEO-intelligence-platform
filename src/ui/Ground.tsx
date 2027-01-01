import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Crosshair, LocateFixed } from 'lucide-react'
import { date, utc } from '../core/policy'
import { lookAt } from '../physics'
import { hardwareImage, hardwareKind, type HardwareKind } from '../scene/hardware'
import type { Look, Observer, Pass } from '../shared'
import type { BodyProps } from './Panels'

const toDegrees = (a: number) => `${a.toFixed(1)}°`
function Sky({ look, threshold, kind }: { look: Look; threshold: number; kind: HardwareKind }) {
  const r = (80 * (90 - look.elevation)) / 90
  const angle = (look.azimuth * Math.PI) / 180
  return (
    <svg
      className="sky"
      viewBox="0 0 218 218"
      role="img"
      aria-label={
        look.elevation < 0
          ? 'Below the horizon'
          : `${toDegrees(look.elevation)} elevation, ${toDegrees(look.azimuth)} azimuth`
      }
    >
      <g fill="none" stroke="#455467" strokeWidth=".8">
        <circle cx="109" cy="109" r="80" fill="#080e16" />
        <circle cx="109" cy="109" r="53.333" />
        <circle cx="109" cy="109" r="26.667" />
        <path d="M29 109h160M109 29v160M52.4 52.4l113.2 113.2m0-113.2L52.4 165.6" />
        <circle
          cx="109"
          cy="109"
          r={(80 * (90 - threshold)) / 90}
          stroke="var(--accent-border)"
          strokeDasharray="4 4"
        />
      </g>
      <g textAnchor="middle" fill="#c8d4e5">
        <text x="109" y="19">
          N
        </text>
        <text x="202" y="113">
          E
        </text>
        <text x="109" y="209">
          S
        </text>
        <text x="15" y="113">
          W
        </text>
        <text x="109" y="113" fontSize="10">
          90°
        </text>
        {look.elevation < 0 && (
          <text x="109" y="141" stroke="#080e16" strokeWidth="4" paintOrder="stroke">
            Below horizon
          </text>
        )}
      </g>
      {look.elevation >= 0 && (
        <g transform={`translate(${109 + r * Math.sin(angle)},${109 - r * Math.cos(angle)})`}>
          <circle r="12" fill="#101822" stroke="var(--accent)" strokeWidth="2" />
          <image data-kind={kind} href={hardwareImage(kind)} x="-10" y="-10" width="20" height="20" />
        </g>
      )}
    </svg>
  )
}
function Events({ pass, onSeek }: { pass: Pass; onSeek: (t: number) => void }) {
  return (
    <li className="pass">
      <div className="row">
        <strong>{date(pass.peak)} UTC</strong>
        <span>Peak {toDegrees(pass.elevation)}</span>
      </div>
      <div className="events">
        {(['rise', 'peak', 'set'] as const).map((key) => {
          const t = pass[key]
          return t === null ? (
            <span key={key}>{key === 'rise' ? 'In progress' : 'Continues'}</span>
          ) : (
            <button type="button" key={key} title={utc(t)} onClick={() => onSeek(Math.round(t))}>
              {key === 'peak' && (pass.rise === null || pass.set === null)
                ? 'Best in span'
                : key[0].toUpperCase() + key.slice(1)}
              <strong>
                {date(t) !== date(pass.peak) && <small>{date(t)}</small>}
                {new Date(Math.round(t)).toISOString().slice(11, 19)}
              </strong>
            </button>
          )
        })}
      </div>
    </li>
  )
}

const example: Observer = { latitude: 40.8939, longitude: -83.8917, height: 0 }
export default function Ground({ a, s }: BodyProps) {
  const r = useSyncExternalStore(a.reading.listen, a.reading.read)
  const historic = s.manifest?.kind === 'historical'
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [height, setHeight] = useState('0')
  const [threshold, setThreshold] = useState(String(historic ? 30 : s.threshold))
  const [error, setError] = useState('')
  const [requesting, waiting] = useState(false)
  const request = useRef(0)
  const invalidateLocation = useCallback(() => {
    request.current++
    waiting(false)
  }, [])
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )
  useEffect(() => {
    invalidateLocation()
    if (s.observer) {
      setLat(String(+s.observer.latitude.toFixed(6)))
      setLon(String(+s.observer.longitude.toFixed(6)))
      setHeight(String(+(s.observer.height * 1000).toFixed(1)))
      setThreshold(String(s.threshold))
    }
  }, [s.observer, s.threshold, invalidateLocation])
  const measure = s.observer && r.sample ? lookAt(r.sample, s.observer) : null
  const metric = s.prefs.units === 'metric'
  const passes = a.analysis.passes
  function observe(place: Observer, limit: number) {
    invalidateLocation()
    if (
      !Number.isFinite(place.latitude + place.longitude + place.height + limit) ||
      Math.abs(place.latitude) > 90 ||
      Math.abs(place.longitude) > 180 ||
      place.height < -0.5 ||
      place.height > 100 ||
      limit < 0 ||
      limit > 90
    ) {
      setError(
        'Check latitude (±90°), longitude (±180°), height (−500 to 100,000 m) and elevation (0–90°).',
      )
      return
    }
    setError('')
    a.observe(place, limit)
  }
  function validThreshold() {
    if (!threshold || !Number.isFinite(+threshold) || +threshold < 0 || +threshold > 90) {
      setError('Enter a minimum elevation between 0° and 90°.')
      return false
    }
    setError('')
    return true
  }
  function locateDevice() {
    if (!validThreshold()) return
    if (!navigator.geolocation) {
      setError('Device location is unavailable. Enter coordinates instead.')
      return
    }
    const ticket = ++request.current
    waiting(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (ticket !== request.current) return
        waiting(false)
        if (a.s.panel !== 'ground' || a.s.selected?.id !== s.selected?.id) return
        observe(
          {
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            height: (p.coords.altitude ?? 0) / 1000,
          },
          Number(threshold),
        )
      },
      () => {
        if (ticket !== request.current) return
        waiting(false)
        setError(
          'Location permission denied or unavailable. Enter coordinates or choose a point on Earth.',
        )
      },
      { timeout: 10000, maximumAge: 0 },
    )
  }
  return (
    <div className="stack ground">
      <strong>
        {s.selected?.name} · {s.selected?.id}
      </strong>
      <p>
        Observer coordinates stay in this tab. Heights are metres above WGS84. East and north are
        positive.
      </p>
      <div className="pair">
        <button
          type="button"
          onClick={() => {
            invalidateLocation()
            if (s.locating || validThreshold()) a.locate(+threshold)
          }}
          aria-pressed={s.locating}
        >
          <Crosshair size={16} />
          Pick on Earth
        </button>
        <button type="button" onClick={locateDevice} disabled={requesting}>
          <LocateFixed size={16} />
          {requesting ? 'Locating…' : 'Use device'}
        </button>
      </div>
      {historic && (
        <button type="button" className="full" onClick={() => observe(example, 30)}>
          Use Skyfield example site · 30°
        </button>
      )}
      <form
        onChange={() => {
          invalidateLocation()
          if (s.locating) a.close()
        }}
        onSubmit={(e) => {
          e.preventDefault()
          observe(
            { latitude: Number(lat), longitude: Number(lon), height: Number(height) / 1000 },
            Number(threshold),
          )
        }}
      >
        <div className="pair">
          <label>
            Latitude (°)
            <input
              type="number"
              required
              step="any"
              min="-90"
              max="90"
              placeholder="±90"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
            />
          </label>
          <label>
            Longitude (°)
            <input
              type="number"
              required
              step="any"
              min="-180"
              max="180"
              placeholder="±180"
              value={lon}
              onChange={(e) => setLon(e.target.value)}
            />
          </label>
        </div>
        <div className="pair">
          <label>
            Height (m)
            <input
              required
              type="number"
              min="-500"
              max="100000"
              step="any"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
          </label>
          <label>
            Min elevation (°)
            <input
              required
              type="number"
              step="any"
              min="0"
              max="90"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </label>
        </div>
        <button type="submit" className="primary full">
          Find passes · next 24 h
        </button>
      </form>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {measure && s.selected && (
        <>
          <Sky look={measure} threshold={s.threshold} kind={hardwareKind(s.selected)} />
          <dl className="readings">
            <div>
              <dt>Azimuth</dt>
              <dd>{toDegrees(measure.azimuth)}</dd>
            </div>
            <div>
              <dt>Elevation</dt>
              <dd>{toDegrees(measure.elevation)}</dd>
            </div>
            <div>
              <dt>Slant range</dt>
              <dd>
                {(measure.range / (metric ? 1 : 1.609344)).toFixed(1)} {metric ? 'km' : 'mi'}
              </dd>
            </div>
            <div>
              <dt>Modeled light</dt>
              <dd>
                {r.sample && r.sample.shadow > 0.99
                  ? 'Eclipse'
                  : r.sample && r.sample.shadow > 0
                    ? 'Partial'
                    : 'Sunlit'}
              </dd>
            </div>
          </dl>
        </>
      )}
      <p>
        Geometric passes ignore weather, terrain and local light. Sunlight on the object does not
        guarantee optical visibility.
      </p>
      {s.observer && (
        <>
          <h3>Passes above {s.threshold}°</h3>
          <p>
            24 hours from {utc(s.prediction)}. Select a time to pause there. The dotted circle marks the
            elevation threshold.
          </p>
          {a.analysis.incomplete && (
            <p className="warn">SGP4 could not model the full day. Passes may be missing.</p>
          )}
          {a.analysis.error ? (
            <p className="warn">{a.analysis.error}</p>
          ) : !passes ? (
            <p>Calculating geometric passes…</p>
          ) : !passes.length ? (
            <p>
              {a.analysis.incomplete
                ? 'No passes found with the available positions.'
                : 'No passes above the threshold in this window.'}
            </p>
          ) : (
            <ol className="pass-list">
              {passes.map((p) => (
                <Events key={p.peak} pass={p} onSeek={a.seek} />
              ))}
            </ol>
          )}
        </>
      )}
      <button type="button" onClick={a.back} className="full">
        Return to orbit
      </button>
    </div>
  )
}

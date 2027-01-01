import { Globe2, Pause, Play, RotateCcw, Map as WorldMap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { count } from '../core/policy'
import { orbitInfo, orbitRule } from '../physics/regimes'
import type { Units } from '../shared'
import { GlobeIllustration } from './GlobeIllustration'
import {
  type Band,
  bands,
  examples,
  idealState,
  mapPoint,
  modelProjection,
  modelTrack,
} from './two-body'
import './orbit-lab.css'

export function exampleFor(lesson: string): Band {
  return bands.find((code) => code.toLowerCase() === lesson) ?? 'LEO'
}
const stars = Array.from({ length: 94 }, (_, i) => {
  const x = ((i + 1) ** 3 * 3.9317) % 620
  return (
    <circle
      key={x}
      cx={x}
      cy={((i + 2) ** 2 * 7.103) % 310}
      r={i % 4 === 0 ? 0.91 : 0.56}
      opacity={0.21 + (i % 5) * 0.095}
      fill="#d0e1ff"
    />
  )
})

function Marker({ x, y, behind = false }: { x: number; y: number; behind?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="var(--accent)" strokeWidth="2">
      <circle r="11" fill="#0a101b" fillOpacity=".6" strokeDasharray={behind ? '3 3' : undefined} />
      <circle r="4.8" fill={behind ? 'none' : 'var(--accent-soft)'} stroke="none" />
    </g>
  )
}
const time = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
const coordinate = (p: number, pos: string, neg: string) =>
  `${Math.abs(p).toFixed(1)}°${p < -0.05 ? neg : p > 0.05 ? pos : ''}`

export function OrbitLab({
  band,
  change,
  units,
}: {
  band: Band
  change: (band: Band) => void
  units: Units
}) {
  const [map, toggle] = useState(false)
  const [phase, jump] = useState(0.12)
  const [play, setPlay] = useState<{ phase: number; time: number }>()
  const view = useMemo(() => modelProjection(band), [band])
  const path = useMemo(() => modelTrack(band), [band])
  const state = idealState(band, phase)
  const point = view.place(state)
  const ground = mapPoint(state)
  const behind = !point.front && Math.hypot(point.x - view.cx, point.y - view.cy) < view.r
  const orbit = examples[band]
  const f = units === 'imperial' ? 1 / 1.609344 : 1
  const u = units === 'imperial' ? 'mi' : 'km'
  useEffect(() => {
    if (!play) return
    let handle = 0
    function frame(t: number) {
      if (!play) return
      const next = play.phase + Math.max(0, t - play.time) / 24000
      jump(Math.min(1, next))
      if (next < 1) handle = requestAnimationFrame(frame)
      else setPlay(undefined)
    }
    handle = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(handle)
  }, [play])
  return (
    <div className="orbit-lab">
      <div className="lab-toolbar">
        <fieldset className="lab-bands" aria-label="Orbit lessons and examples">
          {bands.map((code) => (
            <button
              className="icon"
              type="button"
              key={code}
              title={`Study ${orbitInfo[code].name}`}
              aria-pressed={code === band}
              onClick={() => change(code)}
            >
              {code}
            </button>
          ))}
        </fieldset>
        <fieldset className="lab-views" aria-label="Example perspective">
          <button
            type="button"
            className="icon"
            title="Orbit in space"
            aria-label="Orbit in space"
            aria-pressed={!map}
            onClick={() => toggle(false)}
          >
            <Globe2 size={17} />
            <span>In space</span>
          </button>
          <button
            type="button"
            className="icon"
            title="Example ground track"
            aria-label="Example ground track"
            aria-pressed={map}
            onClick={() => toggle(true)}
          >
            <WorldMap size={17} />
            <span>Ground track</span>
          </button>
        </fieldset>
      </div>
      <div className="lab-scene">
        {map ? (
          <svg viewBox="0 0 620 310" role="img" aria-label={`Ground track for one ${band} period`}>
            <image
              href="/maps/day.webp"
              width="620"
              height="310"
              opacity=".73"
              preserveAspectRatio="none"
            />
            <path
              d="M0 155H620M310 0V310"
              fill="none"
              stroke="#aac7e5"
              opacity=".5"
              strokeDasharray="4 5"
            />
            <path d={path} fill="none" stroke="#05101d" strokeWidth="4" />
            <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.3" />
            <Marker {...ground} />
          </svg>
        ) : (
          <>
            <svg
              viewBox="0 0 620 310"
              role="img"
              aria-label={`${orbitInfo[band].name} around a rotating Earth at a uniform distance scale`}
            >
              {stars}
              <path
                d={view.back}
                stroke="var(--accent-soft)"
                strokeDasharray="5 4"
                strokeWidth="1.75"
                opacity=".88"
                fill="none"
              />
            </svg>
            <GlobeIllustration projection={view} spin={state.spin} />
            <svg viewBox="0 0 620 310" aria-hidden="true">
              <path d={view.front} stroke="#0a141e" strokeWidth="4" opacity=".8" fill="none" />
              <path d={view.front} stroke="var(--accent)" strokeWidth="2.3" fill="none" />
              <Marker x={point.x} y={point.y} behind={behind} />
            </svg>
          </>
        )}
        {!map && behind && <span className="lab-caption">Behind Earth</span>}
      </div>
      <div className="lab-transport">
        <button
          type="button"
          className="icon"
          aria-label={play ? 'Pause example' : 'Play example orbit'}
          onClick={() =>
            setPlay(play ? undefined : { phase: phase >= 1 ? 0 : phase, time: performance.now() })
          }
        >
          {play ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <input
          type="range"
          min="0"
          max="1000"
          step="1"
          value={Math.round(phase * 1000)}
          aria-label="Time in example orbit"
          aria-valuetext={`${time(state.elapsed)} elapsed`}
          onChange={(e) => {
            setPlay(undefined)
            jump(e.target.valueAsNumber / 1000)
          }}
        />
        <span>{time(state.elapsed)}</span>
        <button
          className="icon"
          type="button"
          title="Return to start"
          aria-label="Reset example orbit"
          onClick={() => {
            setPlay(undefined)
            jump(0)
          }}
        >
          <RotateCcw size={15} />
        </button>
      </div>
      <dl className="lab-values">
        {map ? (
          <>
            <div>
              <dt>Latitude</dt>
              <dd>{coordinate(state.latitude, 'N', 'S')}</dd>
            </div>
            <div>
              <dt>Longitude</dt>
              <dd>{state.longitude === null ? 'Undefined' : coordinate(state.longitude, 'E', 'W')}</dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt>Altitude</dt>
              <dd>
                {count(Math.round(state.height * f))} {u}
              </dd>
            </div>
            <div>
              <dt>Speed</dt>
              <dd>
                {(state.speed * f).toFixed(2)} {u}/s
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>Inclination</dt>
          <dd>{orbit.inclination.toFixed(2)}°</dd>
        </div>
        <div>
          <dt>Period</dt>
          <dd>{(state.period / 60).toFixed(1)} min</dd>
        </div>
      </dl>
      <details className="lab-notes">
        <summary>Ideal two-body model · {band} criteria</summary>
        <p>
          <strong>{orbitInfo[band].name}</strong> · {orbitInfo[band].summary}
        </p>
        <p>{orbitRule(band, units)}</p>
        {band === 'Polar' && (
          <p>
            Every meridian meets at each pole, so longitude is undefined there. The ground track
            continues on the opposite meridian.
          </p>
        )}
        <p>
          One example orbit plays in 24 seconds. Earth is spherical and rotates once per sidereal day.
          Scale and viewing angle adjust to each example. The dashed arc is on the far side. A hollow
          marker indicates an object behind Earth.
        </p>
        <p>
          Real objects in the atlas use SGP4. This example omits drag, precession and maneuvers. The
          Sun-synchronous example illustrates inclination only.{' '}
          <a href="https://ssd.jpl.nasa.gov/astro_par.html" target="_blank" rel="noreferrer">
            JPL astronomical parameters
          </a>
        </p>
      </details>
    </div>
  )
}

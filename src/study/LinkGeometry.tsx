import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import type { Units } from '../shared'
import { earthRadiusKm, type Link, lightKmPerSecond, linkGeometry } from './link-math'
import './link-geometry.css'

type Props = { lesson: string; units: Units }
const heights = { LEO: 705, MEO: 20200, GEO: 35786 }
type Preset = keyof typeof heights
const choices = Object.keys(heights) as Preset[]
const initial: Record<string, [Preset, number]> = {
  imaging: ['LEO', 45],
  communications: ['GEO', 90],
  navigation: ['MEO', 50],
  ground: ['LEO', 10],
}

function Satellite() {
  return (
    <g transform="translate(302 57) rotate(-18)" strokeLinejoin="round">
      <path stroke="#d2e3ef" strokeWidth="2" d="M-13 0H13" />
      <path fill="#17487e" stroke="#9bc3e6" d="M-27-5H-10V5H-27ZM10-5H27V5H10Z" />
      <path stroke="#8ab1d2" strokeWidth=".65" d="M-21-5V5M-16-5V5M21-5V5M16-5V5M-27 0H-10M10 0H27" />
      <path fill="#d69035" stroke="#ffe2a0" d="M-7-7H7V7H-7Z" />
      <path fill="#ffda7c" d="M-7-7L7-2V-7ZM-7 7L3-1L7 7Z" />
      <path fill="#e1ebf2" d="M-10 5Q-3 2-3 12Z" />
    </g>
  )
}

/** Fit the tangent to the same width at each altitude. The sphere and lines
 * share one scale within a diagram. The observer moves from horizon to nadir.
 */
function CrossSection({ link, elevation }: { link: Link; elevation: number }) {
  const id = useId()
  const r = (245 * earthRadiusKm) / link.horizonRangeKm
  const horizon = link.horizonArcKm / earthRadiusKm
  const angle = horizon - link.groundKm / earthRadiusKm
  const ray = angle - (Math.PI * elevation) / 180
  const x = 57 + r * Math.sin(angle)
  const y = 57 + r * (1 - Math.cos(angle))
  const px = 57 + r * Math.sin(horizon)
  const py = 57 + r * (1 - Math.cos(horizon))
  const label = Math.min(296, Math.max(117, x + 22))
  return (
    <figure className="lg-figure">
      <svg
        role="img"
        aria-label={`Cross section of spherical Earth. The observer sees the satellite ${elevation} degrees above the local horizon. The blue surface arc runs from the point below the satellite to the horizon.`}
        viewBox="0 0 360 186"
        fill="none"
      >
        <defs>
          <radialGradient id={id} cx=".48" cy=".09" r=".92">
            <stop stopColor="#285d86" />
            <stop offset=".55" stopColor="#113450" />
            <stop offset="1" stopColor="#091724" />
          </radialGradient>
        </defs>
        <g transform={`translate(57 ${57 + r}) rotate(-24)`} stroke="#8dbce6" strokeWidth=".8">
          <circle r={r} fill={`url(#${id})`} stroke="#3a7099" />
          <g opacity=".27">
            <ellipse rx={r / 2} ry={r} />
            <ellipse rx={r * Math.sqrt(0.75)} ry={r} />
            <path d={`M0 -${r}V${r}M-${r} 0H${r}`} />
            {[-60, -30, 30, 60].map((latitude) => {
              const a = (latitude * Math.PI) / 180
              const w = r * Math.cos(a)
              return <path key={latitude} d={`M-${w} ${r * Math.sin(a)}H${w}`} />
            })}
          </g>
        </g>
        <path d={`M57 57H302L${px} ${py}`} stroke="#8396a9" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d={`M57 57A${r} ${r} 0 0 1 ${px} ${py}`} stroke="#a6dafa" strokeWidth="3.4" />
        <circle cx="57" cy="57" r="4" fill="#a6dafa" stroke="#0a1825" />
        <circle cx={px} cy={py} r="4" fill="#fff" stroke="#0a1825" />
        <path
          d={`M${x} ${y}L${Math.max(91, x)} 130L${label} 144V150`}
          stroke="#a6b9ca"
          strokeWidth="1"
        />
        <path d={`M${x} ${y}L302 57`} stroke="var(--accent)" strokeWidth="2.5" />
        <g transform={`translate(${x} ${y})`}>
          <path
            d={`M0 0L${43 * Math.cos(angle)} ${43 * Math.sin(angle)}`}
            stroke="var(--accent-soft)"
            strokeDasharray="2 3"
          />
          {elevation > 0 && (
            <path
              d={`M0 0L${18 * Math.cos(angle)} ${18 * Math.sin(angle)}A18 18 0 0 0 ${18 * Math.cos(ray)} ${18 * Math.sin(ray)}Z`}
              fill="var(--accent)"
              fillOpacity=".22"
              stroke="var(--accent-text)"
            />
          )}
          <circle r="6.2" fill="var(--accent)" stroke="#081320" strokeWidth="1.6" />
          <circle r="2.1" fill="var(--accent-ink)" />
        </g>
        <Satellite />
        <g
          fill="#ebf3f9"
          stroke="#09131f"
          strokeWidth="3.5"
          paintOrder="stroke"
          textAnchor="middle"
          fontSize="16"
          fontWeight="540"
        >
          <text x="57" y="28" fill="#a6dafa">
            Horizon
          </text>
          <text x="302" y="28">
            Satellite
          </text>
          <text x="54" y="109" fill="#b9d8f0">
            Earth
          </text>
          <text x={label} y="169">
            Observer · {elevation}°
          </text>
        </g>
      </svg>
      <figcaption>
        <span>Signal path</span>
        <span>Horizon arc</span>
      </figcaption>
    </figure>
  )
}

function insight(lesson: string, units: Units, link: Link, heightKm: number, elevation: number) {
  if (lesson === 'imaging') {
    return `About ${(100 * link.visibleFraction).toFixed(1)}% of Earth’s surface lies within the horizon. A camera’s actual field of view depends on its optics and pointing.`
  }
  if (lesson === 'communications') {
    return `A relay adds a second leg back to Earth. Two equal legs at this elevation take ${(2 * link.delayMs).toFixed(2)} ms in vacuum, before processing.`
  }
  if (lesson === 'navigation') {
    const error = Math.round((lightKmPerSecond / 1000) * (units === 'imperial' ? 1 / 0.3048 : 1))
    return `A clock error of one microsecond changes the apparent range by about ${error} ${units === 'imperial' ? 'ft' : 'm'}. A GPS receiver must also solve for its clock offset.`
  }
  if (elevation === 90)
    return 'At 90° the satellite is directly overhead. This is the shortest path to a satellite at this height.'
  if (elevation === 0)
    return 'At 0° the line of sight grazes the surface. Even a low ridge or a nearby building can hide the satellite.'
  if (link.slantKm / heightKm < 1.01)
    return 'The path is within 1% of the overhead distance. Even a high pass can be hard to see when the satellite is in Earth’s shadow.'
  return `The signal travels ${(link.slantKm / heightKm).toFixed(2)} times as far as it would directly overhead. A clear line of sight alone cannot guarantee a visible pass.`
}

function DistanceLab({ lesson, units }: Props) {
  const [start, angle] = initial[lesson] ?? initial.ground
  const [preset, setPreset] = useState(start)
  const [elevation, setElevation] = useState(angle)
  const [explain, setExplain] = useState(false)
  const inputId = useId()
  const modelId = useId()
  const h = heights[preset]
  const link = linkGeometry(h, elevation)
  const imperial = units === 'imperial'
  const distance = (km: number) =>
    `${Math.round(km / (imperial ? 1.609344 : 1)).toLocaleString('en-US')} ${imperial ? 'mi' : 'km'}`
  return (
    <div className="lg-body">
      <CrossSection link={link} elevation={elevation} />
      <div className="lg-controls">
        <fieldset>
          <legend className="sr-only">Satellite altitude</legend>
          {choices.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={preset === name}
              onClick={() => setPreset(name)}
            >
              {name}
              <span>{distance(heights[name])}</span>
            </button>
          ))}
        </fieldset>
        <div>
          <label htmlFor={inputId}>
            Observer elevation <span aria-hidden="true">{elevation}°</span>
          </label>
          <div className="lg-angle">
            <span>0°</span>
            <input
              type="range"
              min="0"
              max="90"
              step="1"
              id={inputId}
              value={elevation}
              onChange={(event) => setElevation(event.currentTarget.valueAsNumber)}
              aria-valuetext={`${elevation} degrees above the local horizon`}
            />
            <span>90°</span>
          </div>
        </div>
        <dl aria-live="polite" aria-atomic="true">
          <div>
            <dt>Slant range</dt>
            <dd>{distance(link.slantKm)}</dd>
          </div>
          <div>
            <dt>One-way time</dt>
            <dd>{link.delayMs.toFixed(2)} ms</dd>
          </div>
          <div>
            <dt>Ground offset</dt>
            <dd>{distance(link.groundKm)}</dd>
          </div>
          <div>
            <dt>Horizon arc</dt>
            <dd>{distance(link.horizonArcKm)}</dd>
          </div>
        </dl>
      </div>
      <div className="lg-footer">
        <p>{insight(lesson, units, link, h, elevation)}</p>
        <button
          type="button"
          aria-expanded={explain}
          aria-controls={modelId}
          onClick={() => setExplain(!explain)}
        >
          Model &amp; sources <ChevronDown size={16} aria-hidden="true" />
        </button>
        <div className="lg-method" id={modelId} hidden={!explain}>
          <p>
            The model uses a sphere of radius R = {distance(earthRadiusKm)}. The diagram rescales with
            satellite height h. As elevation E rises from 0° to 90°, the observer moves from the horizon
            to the point directly below the satellite.
          </p>
          <p>
            The slant range d is the straight line between observer and satellite. Resolving that line
            into horizontal and vertical parts gives <b>d² + 2Rd sin(E) = h(2R + h)</b>. Divide the
            positive solution by the vacuum speed of light (299,792.458 km/s) to get one-way travel time
            in seconds when d is in kilometers.
          </p>
          <p>
            Ground offset follows the surface from the point below the satellite to the observer. The
            horizon arc extends from that point to the limit of visibility, <b>R arccos(R / (R + h))</b>{' '}
            in radian measure. At the horizon the straight line measures {distance(link.horizonRangeKm)}.
          </p>
          <p>
            This static example ignores terrain, refraction, atmosphere, motion and equipment delays.
            Actual reception and image quality depend on local conditions and hardware.
          </p>
          <div className="lg-references">
            <a href="https://ntrs.nasa.gov/citations/19770021234" target="_blank" rel="noreferrer">
              NASA · Coverage geometry, PDF p. 48
            </a>
            <a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">
              JPL · Earth radius
            </a>
            <a
              href="https://www.nist.gov/si-redefinition/meet-constants"
              target="_blank"
              rel="noreferrer"
            >
              NIST · Speed of light
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LinkGeometry({ lesson, units }: Props) {
  return (
    <section className="guide-link" aria-label="Satellite to ground distance on a spherical Earth">
      <DistanceLab key={lesson} lesson={lesson} units={units} />
    </section>
  )
}

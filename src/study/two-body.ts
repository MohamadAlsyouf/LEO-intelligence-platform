import { constants } from 'satellite.js'
import { primaryOrbits } from '../physics/regimes'

export const bands = primaryOrbits
export type Band = (typeof bands)[number]
export const { mu, earthRadius: radius, deg2rad: rad, twoPi: turn } = constants
export const sidereal = 86164.09054
const synchronous = Math.cbrt(mu * (sidereal / turn) ** 2)
type Elements = { a: number; e: number; inclination: number; argument: number; node: number }

// These are seven idealized teaching examples. None is used for tracking.
// The SSO inclination illustrates a representative plane. A two-body
// trajectory omits J2, so it cannot predict long-term Sun synchronization.
export const examples: Record<Band, Elements> = {
  LEO: { a: radius + 420, e: 0, inclination: 51.64, argument: 0, node: -31 },
  MEO: { a: radius + 20200, e: 0, inclination: 55, argument: 0, node: -35 },
  GSO: { a: synchronous, e: 0.09, inclination: 20, argument: 40, node: 8 },
  GEO: { a: synchronous, e: 0, inclination: 0, argument: 0, node: 36 },
  Polar: { a: radius + 820, e: 0, inclination: 90, argument: 0, node: -48 },
  SSO: { a: radius + 700, e: 0, inclination: 98.19, argument: 0, node: -48 },
  HEO: { a: synchronous * Math.cbrt(0.25), e: 0.72, inclination: 63.435, argument: 270, node: -25 },
}

export function idealState(code: Band, phase: number) {
  const { a, e, inclination, argument, node } = examples[code]
  const period = turn * Math.sqrt(a ** 3 / mu)
  const elapsed = period * phase
  const mean = phase * turn
  let E = mean
  for (let i = 0; i < 12; i++) {
    const step = (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E))
    E -= step
    if (Math.abs(step) < 1e-12) break
  }
  // Perifocal coordinates measured from the occupied focus.
  const p = a * (Math.cos(E) - e)
  const q = a * Math.sqrt(1 - e * e) * Math.sin(E)
  const r = a * (1 - e * Math.cos(E))
  const along = p * Math.cos(argument * rad) - q * Math.sin(argument * rad)
  const across = p * Math.sin(argument * rad) + q * Math.cos(argument * rad)
  const x = along * Math.cos(node * rad) - across * Math.sin(node * rad) * Math.cos(inclination * rad)
  const y = along * Math.sin(node * rad) + across * Math.cos(node * rad) * Math.cos(inclination * rad)
  const z = across * Math.sin(inclination * rad)
  const spin = (elapsed * turn) / sidereal
  const horizontal = Math.hypot(x, y)
  const atPole = horizontal < 1e-12 * r
  // At a pole both horizontal components vanish. For plotting only, take
  // the incoming meridian (ascending node in the north, descending in the south).
  const lon = (atPole ? node * rad + (z < 0 ? Math.PI : 0) : Math.atan2(y, x)) - spin
  const mapLongitude = Math.atan2(Math.sin(lon), Math.cos(lon)) / rad
  return {
    x,
    y,
    z,
    r,
    spin,
    period,
    elapsed,
    speed: Math.sqrt(mu * (2 / r - 1 / a)),
    height: r - radius,
    latitude: atPole ? Math.sign(z) * 90 : Math.atan2(z, horizontal) / rad,
    longitude: atPole ? null : mapLongitude,
    mapLongitude,
  }
}
export type ModelState = ReturnType<typeof idealState>
export type ViewPoint = { x: number; y: number; front: boolean }

export function modelProjection(code: Band) {
  // The view varies by example to separate the path from the limb. Scale
  // remains uniform in each frame. All distances here have units of km.
  const tilt = (code === 'GEO' || code === 'GSO' ? 29 : code === 'HEO' ? 18 : 13) * rad
  const azimuth = (code === 'HEO' ? -26 : 0) * rad
  const project = ({ x, y, z }: Pick<ModelState, 'x' | 'y' | 'z'>): ViewPoint => {
    const side = x * Math.cos(azimuth) - y * Math.sin(azimuth)
    const depth = x * Math.sin(azimuth) + y * Math.cos(azimuth)
    const up = z * Math.cos(tilt) + depth * Math.sin(tilt)
    return { x: side, y: -up, front: z * Math.sin(tilt) - depth * Math.cos(tilt) >= 0 }
  }
  const curve = Array.from({ length: 361 }, (_, i) => project(idealState(code, i / 360)))
  const x = curve.map((v) => v.x),
    y = curve.map((v) => v.y)
  const left = Math.min(-radius, ...x),
    right = Math.max(radius, ...x),
    top = Math.min(-radius, ...y),
    bottom = Math.max(radius, ...y)
  const scale = Math.min(533 / (right - left), 247 / (bottom - top))
  const cx = 310 - (scale * (left + right)) / 2
  const cy = 151 - (scale * (top + bottom)) / 2
  const screen = ({ x, y, front }: ViewPoint) => ({ x: cx + x * scale, y: cy + y * scale, front })
  const place = (s: ModelState) => screen(project(s))
  const line = (front: boolean) =>
    curve
      .map((p, i) => {
        const v = screen(p)
        const cmd = i === 0 || front !== p.front ? 'M' : 'L'
        return `${cmd + v.x.toFixed(2)} ${v.y.toFixed(2)}`
      })
      .join('')
  return { cx, cy, r: radius * scale, place, tilt, azimuth, front: line(true), back: line(false) }
}
export const mapPoint = ({ mapLongitude, latitude }: ModelState) => ({
  x: ((mapLongitude + 180) * 620) / 360,
  y: ((90 - latitude) * 310) / 180,
})
export function modelTrack(band: Band) {
  let path = ''
  let previous: { x: number; y: number } | undefined
  for (let i = 0; i <= 720; i++) {
    const state = idealState(band, i / 720)
    const current = mapPoint(state)
    // Split wraps. Never connect opposite map edges.
    const cmd = !previous || Math.abs(current.x - previous.x) > 200 ? 'M' : 'L'
    path += `${cmd + current.x.toFixed(2)} ${current.y.toFixed(2)}`
    if (state.longitude === null) {
      // Resume on the opposite meridian at exactly the same physical pole.
      current.x += current.x < 310 ? 310 : -310
      path += `M${current.x.toFixed(2)} ${current.y.toFixed(2)}`
    }
    previous = current
  }
  return path
}

import { constants } from 'satellite.js'
import type { Entry, MeanOrbit } from '../shared'

// Order doubles as display priority. A stationary orbit is also synchronous.
// Crossing comes after the more informative descriptions of elongated paths.
export const orbitCodes = [
  'LEO',
  'MEO',
  'GEO',
  'GSO',
  'Molniya',
  'GTO',
  'HEO',
  'High',
  'Crossing',
  'SSO',
  'Polar',
  'Retrograde',
  'Unknown',
] as const
export type OrbitCode = (typeof orbitCodes)[number]

const bit = Object.fromEntries(orbitCodes.map((code, i) => [code, 1 << i])) as Record<OrbitCode, number>
export const low = 2000
export const stationary = 35786
export const sidereal = 86164.0905 / 60 // minutes
export const sun = 360 / 365.2422 // degrees per mean solar day
export const argumentOfPerigee = (e: Entry) => ((e.omm.ARG_OF_PERICENTER % 360) + 360) % 360

/** Same whole-orbit boundary as the LEO scope, including its upper endpoint. */
export const isLeo = (e: MeanOrbit) => e.perigee > 0 && e.apogee <= low

/** First-order J₂ drift of the ascending node, in degrees per day, positive east.
 * Uses the same approximate WGS72 mean ellipse as meanOrbit. Equatorial
 * orbits have no unique ascending node. See docs/orbit-regimes.md.
 */
export function nodalRate(e: Entry): number {
  if (!(e.inclination > 0 && e.inclination < 180)) return Number.NaN
  const a = constants.earthRadius + (e.perigee + e.apogee) / 2
  const p = a * (1 - e.omm.ECCENTRICITY ** 2)
  const n = (360 * constants.minutesPerDay) / e.period
  const cosI = Math.cos(e.inclination * constants.deg2rad)
  return -1.5 * constants.j2 * n * (constants.earthRadius / p) ** 2 * cosI
}

// Classify catalog elements, never an instantaneous position. A single filter
// check needs no allocation. Only a retrograde candidate needs the cosine.
function classify(e: Entry): number {
  const { perigee, apogee, period, inclination, omm } = e
  const ecc = omm.ECCENTRICITY
  if (
    !(perigee > 0 && apogee >= perigee && period > 0) ||
    !Number.isFinite(apogee + period) ||
    !(ecc >= 0 && ecc < 1 && inclination >= 0 && inclination <= 180)
  ) {
    return bit.Unknown
  }

  let flags: number
  const offset = Math.abs(period - sidereal)
  if (isLeo(e)) flags = bit.LEO
  else if (offset <= 2) {
    flags = bit.GSO
    if (offset <= 0.5 && inclination <= 0.25 && ecc <= 0.001) flags |= bit.GEO
  } else if (perigee > low && apogee < stationary) flags = bit.MEO
  else if (perigee > stationary) flags = bit.High
  else flags = bit.Crossing

  if (ecc >= 0.5) {
    flags |= bit.HEO
    if (
      ecc >= 0.6 &&
      Math.abs(period - sidereal / 2) <= 20 &&
      Math.abs(inclination - 63.435) <= 3 &&
      Math.abs(argumentOfPerigee(e) - 270) <= 30
    ) {
      flags |= bit.Molniya
    } else if (inclination < 90 && perigee < low && apogee > 31570 && apogee < 40002) {
      flags |= bit.GTO
    }
  }

  if (Math.abs(inclination - 90) <= 10) flags |= bit.Polar
  if (inclination > 90) {
    flags |= bit.Retrograde
    if (Math.abs(nodalRate(e) - sun) <= 0.02) flags |= bit.SSO
  }
  return flags
}

/** Use during population filtering, alongside the existing static bounds. */
export function hasOrbitTag(entry: Entry, code: OrbitCode): boolean {
  return (classify(entry) & bit[code]) !== 0
}

/** Always nonempty. Tags overlap and counts therefore need not sum to the population. */
export function orbitTags(entry: Entry): OrbitCode[] {
  const flags = classify(entry)
  return orbitCodes.filter((code) => (flags & bit[code]) !== 0)
}

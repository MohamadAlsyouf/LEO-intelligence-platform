import { constants } from 'satellite.js'
import type { Entry, MeanOrbit, Units } from '../shared'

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
const low = 2000
const stationary = 35786
const sidereal = 86164.0905 / 60 // minutes
const sun = 360 / 365.2422 // degrees per mean solar day
const argumentOfPerigee = (e: Entry) => ((e.omm.ARG_OF_PERICENTER % 360) + 360) % 360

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

export const orbitInfo = {
  LEO: {
    code: 'LEO',
    name: 'Low Earth orbit',
    summary:
      'An object in low orbit circles Earth at least 11 times a day. The ISS makes about 16 trips.',
  },
  MEO: {
    code: 'MEO',
    name: 'Medium Earth orbit',
    summary:
      'From this height a satellite sees a wider area than in LEO. GPS satellites circle Earth about twice a day.',
  },
  GEO: {
    code: 'GEO',
    name: 'Geostationary orbit',
    summary:
      'An ideal GEO stays over one point on the equator. This tag marks close matches to that circular, eastward path.',
  },
  GSO: {
    code: 'GSO',
    name: 'Geosynchronous orbit',
    summary:
      'One orbit takes about as long as Earth takes to turn relative to the stars. A tilted or elongated path can trace a loop in the sky.',
  },
  SSO: {
    code: 'SSO',
    name: 'Sun-synchronous candidate',
    summary:
      'The orbital plane may turn in step with the Sun, keeping northbound equator crossings at similar local solar times.',
  },
  HEO: {
    code: 'HEO',
    name: 'Highly elliptical orbit',
    summary:
      'Objects on elongated paths move fastest near Earth and linger near their farthest point, called apogee.',
  },
  High: {
    code: 'High',
    name: 'High Earth orbit',
    summary:
      'Even the lowest point lies above geostationary altitude. Here “High” describes altitude and “HEO” describes shape.',
  },
  GTO: {
    code: 'GTO',
    name: 'Geostationary transfer-like orbit',
    summary:
      'A low perigee and an apogee near GEO resemble a transfer path. Spent rocket stages can remain on similar orbits.',
  },
  Molniya: {
    code: 'Molniya',
    name: 'Molniya-like orbit',
    summary:
      'Each orbit takes about half a day. The object lingers over northern latitudes near the high point of its tilted path.',
  },
  Polar: {
    code: 'Polar',
    name: 'Polar or near-polar orbit',
    summary:
      'The path passes near both poles. Earth rotates beneath it, bringing different longitudes into view on successive passes.',
  },
  Retrograde: {
    code: 'Retrograde',
    name: 'Retrograde orbit',
    summary:
      'The object travels against Earth’s rotation. Many Sun-synchronous satellites move this way.',
  },
  Crossing: {
    code: 'Crossing',
    name: 'Crosses altitude bands',
    summary:
      'The low and high points reach different altitude bands. The current height alone can hide much of the orbit.',
  },
  Unknown: {
    code: 'Unknown',
    name: 'Orbit unclassified',
    summary: 'The available elements do not describe a complete mean orbit above Earth.',
  },
} satisfies { [K in OrbitCode]: { code: K; name: string; summary: string } }

function height(km: number, units: Units) {
  const miles = units === 'imperial'
  return `${Math.round(miles ? km / 1.609344 : km).toLocaleString('en-US')} ${miles ? 'mi' : 'km'}`
}

/** Short, object-specific evidence for a matching tag. */
export function orbitEvidence(e: Entry, code: OrbitCode, units: Units = 'metric'): string {
  switch (code) {
    case 'LEO':
      return `Apogee ${height(e.apogee, units)} · limit ${height(low, units)}`
    case 'MEO':
    case 'Crossing':
    case 'GTO':
      return `Perigee ${height(e.perigee, units)} · apogee ${height(e.apogee, units)}`
    case 'GSO':
      return `Period ${e.period.toFixed(2)} min · sidereal day ${sidereal.toFixed(2)} min`
    case 'GEO':
      return `${e.period.toFixed(2)} min · tilt ${e.inclination.toFixed(3)}° · eccentricity ${e.omm.ECCENTRICITY.toFixed(5)}`
    case 'HEO':
      return `Eccentricity ${e.omm.ECCENTRICITY.toFixed(4)} · apogee ${height(e.apogee, units)}`
    case 'High':
      return `Perigee ${height(e.perigee, units)} · GEO ${height(stationary, units)}`
    case 'Molniya':
      return `${e.period.toFixed(1)} min · tilt ${e.inclination.toFixed(1)}° · argument of perigee ${argumentOfPerigee(e).toFixed(1)}°`
    case 'SSO':
      return `J₂ estimate +${nodalRate(e).toFixed(3)}°/day · Sun +${sun.toFixed(3)}°/day`
    case 'Polar':
      return `Inclination ${e.inclination.toFixed(2)}° · ${Math.abs(e.inclination - 90).toFixed(2)}° from polar`
    case 'Retrograde':
      return `Inclination ${e.inclination.toFixed(2)}° · westward motion`
    case 'Unknown':
      return e.perigee <= 0
        ? 'Mean perigee at or below the surface'
        : 'Missing or inconsistent mean elements'
  }
}

/** LEO to GEO's screening tolerances, distinct from the ideal physical definitions. */
export function orbitRule(code: OrbitCode, units: Units = 'metric'): string {
  const h = (km: number) => height(km, units)
  switch (code) {
    case 'LEO':
      return `Perigee above the surface and apogee at or below ${h(low)}.`
    case 'MEO':
      return `Entire orbit above ${h(low)} and below ${h(stationary)}, excluding GSO.`
    case 'GSO':
      return `Period within 2 minutes of one sidereal day (${sidereal.toFixed(2)} min).`
    case 'GEO':
      return 'Within 30 seconds of one sidereal day, inclination ≤ 0.25° and eccentricity ≤ 0.001. Station keeping is unverified.'
    case 'HEO':
      return 'Eccentricity ≥ 0.5. The distance from Earth’s center at apogee is at least three times that at perigee.'
    case 'High':
      return `Perigee above ${h(stationary)}, excluding GSO.`
    case 'Crossing':
      return `The orbit spans the ${h(low)} or ${h(stationary)} boundary, excluding GSO.`
    case 'GTO':
      return `Prograde with perigee below ${h(low)} and apogee between ${h(31570)} and ${h(40002)}. Molniya-like orbits take priority.`
    case 'Molniya':
      return 'Period near 718 min (±20), eccentricity ≥ 0.6, inclination near 63.435° (±3°) and argument of perigee near 270° (±30°).'
    case 'SSO':
      return 'Estimated eastward drift of the ascending node within 0.02°/day of the mean Sun. J₂ models the effect of Earth’s equatorial bulge.'
    case 'Polar':
      return 'Inclination from 80° through 100°. An exactly polar orbit is inclined at 90°.'
    case 'Retrograde':
      return 'Inclination greater than 90° and up to 180°, measured from the equator.'
    case 'Unknown':
      return 'A label requires a positive period, valid inclination and eccentricity, and both ends of the orbit above the surface.'
  }
}

import type { Entry, Units } from '../shared'
import {
  argumentOfPerigee,
  low,
  nodalRate,
  orbitCodes,
  type OrbitCode,
  sidereal,
  stationary,
  sun,
} from './orbit-tags'

export { hasOrbitTag, isLeo, nodalRate, type OrbitCode, orbitCodes, orbitTags } from './orbit-tags'

// Keep the selector and teaching examples in the same order. Classification
// still prefers the more specific GEO tag for objects that also match GSO.
export const primaryOrbits = ['LEO', 'MEO', 'GSO', 'GEO', 'Polar', 'SSO', 'HEO'] as const
export const orbitMenu = [...new Set<OrbitCode>([...primaryOrbits, ...orbitCodes])]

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

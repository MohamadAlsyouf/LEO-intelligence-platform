import {
  checkForDecay,
  constants,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  type GeodeticLocation,
  geodeticToEcf,
  gstime,
  json2satrec,
  type OMMJsonObject,
  type PositionAndVelocity,
  radiansLat,
  radiansLong,
  type SatRec,
  sgp4,
  shadowFraction,
  sunPos,
} from 'satellite.js'
import type { GPRecord, Look, MeanOrbit, Observer, Sample, State, Vec } from '../shared'

const DAY = 86_400_000
const UNIX_JD = 2440587.5
const A = 6378.137
const B = 6356.7523142
const E2 = 1 - (B * B) / (A * A)

/** Initialize once per normalized GP record in each propagation context. */
export function createOrbit({ omm, id, epoch }: GPRecord): SatRec {
  if (
    omm.CENTER_NAME !== 'EARTH' ||
    omm.TIME_SYSTEM !== 'UTC' ||
    omm.REF_FRAME !== 'TEME' ||
    omm.MEAN_ELEMENT_THEORY !== 'SGP4' ||
    omm.EPHEMERIS_TYPE !== 0
  )
    throw new RangeError('Expected Earth SGP4 elements in TEME / UTC')
  if (
    omm.NORAD_CAT_ID !== id ||
    !Number.isFinite(epoch + omm.MEAN_MOTION + omm.MEAN_MOTION_DOT + omm.MEAN_MOTION_DDOT) ||
    !(omm.MEAN_MOTION > 0) ||
    !(omm.ECCENTRICITY >= 0 && omm.ECCENTRICITY < 1) ||
    !(omm.INCLINATION >= 0 && omm.INCLINATION <= 180) ||
    !Number.isFinite(omm.RA_OF_ASC_NODE + omm.ARG_OF_PERICENTER + omm.MEAN_ANOMALY + omm.BSTAR)
  )
    throw new RangeError('Invalid mean elements')
  const cls = omm.CLASSIFICATION_TYPE
  // The frame and ephemeris type are checked above. satellite.js reads the
  // elements into a separate SatRec. Only strip unsupported classifications.
  const sat = json2satrec(
    cls === 'U' || cls === 'C'
      ? (omm as OMMJsonObject)
      : { ...omm, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: undefined },
  )
  if (
    sat.error ||
    !Number.isFinite(sat.jdsatepoch + sat.a) ||
    !(sat.no > 0) ||
    Math.abs(epochMs(sat) - epoch) > 1
  ) {
    throw new RangeError('SGP4 could not initialize these elements')
  }
  return sat
}

/** Approximate mean orbit at the element epoch. Do not use for instantaneous heights. */
export function meanOrbit({ omm }: GPRecord): MeanOrbit {
  const period = constants.minutesPerDay / omm.MEAN_MOTION
  const a = Math.cbrt(constants.mu * ((period * 60) / constants.twoPi) ** 2)
  return {
    inclination: omm.INCLINATION,
    period,
    perigee: a * (1 - omm.ECCENTRICITY) - constants.earthRadius,
    apogee: a * (1 + omm.ECCENTRICITY) - constants.earthRadius,
  }
}

// Take the whole-year offset from the Julian date, but preserve the small
// fractional part of epochdays. Subtracting two full Julian dates loses ~20 µs.
export function epochMs(sat: SatRec): number {
  return Math.round(sat.jdsatepoch - UNIX_JD - sat.epochdays) * DAY + sat.epochdays * DAY
}

function propagated(sat: SatRec, t: number): PositionAndVelocity | null {
  if (!Number.isFinite(t)) return null
  const result = sgp4(sat, (t - epochMs(sat)) / 60_000)
  if (!result || sat.error || checkForDecay(sat)) return null
  const { position: p, velocity: v } = result
  if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z)) return null
  if ((p.x * p.x + p.y * p.y) / (A * A) + (p.z * p.z) / (B * B) <= 1) return null
  return result
}

export function stateAt(sat: SatRec, t: number): State | null {
  const result = propagated(sat, t)
  return result && { t, position: result.position, velocity: result.velocity }
}

/** Bulk path. Invalidate all six components on failure, including in pooled buffers. */
export function stateInto(sat: SatRec, t: number, out: Float32Array, offset: number): boolean {
  const result = propagated(sat, t)
  if (!result) {
    out.fill(Number.NaN, offset, offset + 6)
    return false
  }
  const { position: p, velocity: v } = result
  out[offset] = p.x
  out[offset + 1] = p.y
  out[offset + 2] = p.z
  out[offset + 3] = v.x
  out[offset + 4] = v.y
  out[offset + 5] = v.z
  return true
}

/** UTC approximates UT1. No polar motion is modeled. */
export function gmst(t: number): number {
  return gstime(UNIX_JD + t / DAY)
}

/** Approximate equatorial Sun vector in AU, on the same axes used for SGP4. */
export function sunAt(t: number): Vec {
  return sunPos(UNIX_JD + t / DAY).rsun
}

export function fixed(position: Vec, t: number): Vec {
  return eciToEcf(position, gmst(t))
}

/** WGS84 height for TEME or Earth-fixed km. Axial rotation preserves rho and z.
 * Iterate the normal's sine directly to avoid trigonometry in population filters.
 * Use the projection onto the normal to stay well-conditioned at both poles.
 */
export function altitude(x: number, y: number, z: number): number {
  const rho2 = x * x + y * y
  let corrected = z
  for (let i = 0; i < 3; i++) {
    corrected = z + (A * E2 * corrected) / Math.sqrt(rho2 + (1 - E2) * corrected * corrected)
  }
  const length = Math.sqrt(rho2 + corrected * corrected)
  return (rho2 + z * corrected - A * Math.sqrt(rho2 + (1 - E2) * corrected * corrected)) / length
}

export function geodetic(position: Vec, t: number): Observer {
  const { latitude, longitude, height } = eciToGeodetic(position, gmst(t))
  return { latitude: latitude * constants.rad2deg, longitude: longitude * constants.rad2deg, height }
}

function radians({ longitude, latitude, height }: Observer): GeodeticLocation {
  if (!Number.isFinite(longitude + latitude + height)) throw new RangeError('Invalid observer')
  return { longitude: radiansLong(longitude), latitude: radiansLat(latitude), height }
}

/** Return Earth-fixed km. Use height 0 to draw the geodetic subpoint. */
export function surface(observer: Observer): Vec {
  return geodeticToEcf(radians(observer))
}

/** Geometric look angles. Omits refraction, terrain, weather and optical brightness. */
export function lookAt({ position, t }: State, observer: Observer): Look {
  const location = radians(observer)
  const ecf = fixed(position, t)
  const { azimuth, elevation, rangeSat } = ecfToLookAngles(location, ecf)
  if (!(rangeSat > 0) || !Number.isFinite(rangeSat)) throw new RangeError('Undefined line of sight')
  let elevationDeg = elevation * constants.rad2deg
  // At the zenith or nadir the library's asin argument may round outside [-1, 1].
  if (!Number.isFinite(elevationDeg)) {
    const origin = geodeticToEcf(location)
    const up =
      (ecf.z - origin.z) * Math.sin(location.latitude) +
      Math.cos(location.latitude) *
        ((ecf.x - origin.x) * Math.cos(location.longitude) +
          (ecf.y - origin.y) * Math.sin(location.longitude))
    elevationDeg = Math.sign(up) * 90
  }
  return { azimuth: (azimuth * constants.rad2deg) % 360, elevation: elevationDeg, range: rangeSat }
}

export function sampleAt(sat: SatRec, t: number): Sample | null {
  const state = stateAt(sat, t)
  if (!state) return null
  const { position, velocity: v } = state
  const shadow = shadowFraction(sunAt(t), position)
  if (!Number.isFinite(shadow)) return null
  return { ...state, ...geodetic(position, t), speed: Math.hypot(v.x, v.y, v.z), shadow }
}

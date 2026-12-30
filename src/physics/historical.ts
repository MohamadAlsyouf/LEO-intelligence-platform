import { validateTLE } from '../catalog/tle'
import type { GPRecord, Omm } from '../shared'

// Historic input only. Keep expected Skyfield results in the independent test fixture.
// https://rhodesmill.org/skyfield/earth-satellites.html#loading-a-single-tle-set-from-strings
const LINE_1 = '1 25544U 98067A   14020.93268519  .00009878  00000-0  18200-3 0  5082'
const LINE_2 = '2 25544  51.6498 109.4756 0003572  55.9686 274.8005 15.49815350868473'

function year(yy: string): number {
  return Number(yy) + (Number(yy) < 57 ? 2000 : 1900)
}

function scientific(field: string): number {
  if (!/^[ +-]\d{5}[+-]\d$/.test(field)) throw new RangeError('Invalid TLE exponent')
  return Number(`${field[0]}0.${field.slice(1, 6)}e${field.slice(6)}`)
}

/** Only for the bundled historical pair and archival verification fixtures.
 * This is intentionally separate from the local GP import path.
 */
export function archivalRecord(line1: string, line2: string, name: string): GPRecord {
  validateTLE(line1, line2)
  const id = String(Number(line1.slice(2, 7)))
  const raw = line1.slice(9, 17).trim()
  const designator = raw ? `${year(raw.slice(0, 2))}-${raw.slice(2)}` : null
  const day = Number(line1.slice(20, 23))
  // One unit in the eighth fractional day column equals exactly 864 µs.
  const micros = Number(line1.slice(24, 32)) * 864
  const epoch = Date.UTC(year(line1.slice(18, 20)), 0, day) + micros / 1000
  const timestamp = new Date(Math.floor(epoch)).toISOString().slice(0, -1)
  const omm: Omm = {
    OBJECT_NAME: name,
    OBJECT_ID: designator ?? '',
    NORAD_CAT_ID: id,
    CENTER_NAME: 'EARTH',
    REF_FRAME: 'TEME',
    TIME_SYSTEM: 'UTC',
    MEAN_ELEMENT_THEORY: 'SGP4',
    EPOCH: `${timestamp}${String(micros % 1000).padStart(3, '0')}Z`,
    INCLINATION: Number(line2.slice(8, 16)),
    RA_OF_ASC_NODE: Number(line2.slice(17, 25)),
    ECCENTRICITY: Number(`0.${line2.slice(26, 33)}`),
    ARG_OF_PERICENTER: Number(line2.slice(34, 42)),
    MEAN_ANOMALY: Number(line2.slice(43, 51)),
    MEAN_MOTION: Number(line2.slice(52, 63)),
    MEAN_MOTION_DOT: Number(line1.slice(33, 43)),
    MEAN_MOTION_DDOT: scientific(line1.slice(44, 52)),
    BSTAR: scientific(line1.slice(53, 61)),
    EPHEMERIS_TYPE: Number(line1[62]),
    CLASSIFICATION_TYPE: line1[7],
    ELEMENT_SET_NO: Number(line1.slice(64, 68)),
    REV_AT_EPOCH: Number(line2.slice(63, 68)),
  }
  return { id, name, designator, epoch, omm, groups: ['Historical'], category: 'Unknown', owner: null }
}

export function historicalISS(): GPRecord {
  return { ...archivalRecord(LINE_1, LINE_2, 'ISS (ZARYA)'), category: 'Payload' }
}

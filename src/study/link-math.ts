// Mean-radius sphere and vacuum light speed, in km and seconds.
// https://ssd.jpl.nasa.gov/planets/phys_par.html
// https://www.nist.gov/si-redefinition/meet-constants
export const earthRadiusKm = 6371
export const lightKmPerSecond = 299792.458

/** Static straight line from a surface observer to one satellite.
 * For elevation E and slant range d, resolve the satellite position into
 * local horizontal d cos(E) and geocentric vertical R + d sin(E). Their
 * squared sum is (R + h)². Rationalizing the positive root preserves small h.
 * For the equivalent central-angle construction see NASA NTRS 19770021234,
 * PDF page 48, https://ntrs.nasa.gov/citations/19770021234.
 */
export function linkGeometry(heightKm: number, elevationDeg: number) {
  const r = earthRadiusKm
  const delta = heightKm * (2 * r + heightKm)
  if (!(heightKm > 0 && Number.isFinite(delta))) throw new RangeError('Expected a positive altitude')
  if (!(elevationDeg >= 0 && elevationDeg <= 90))
    throw new RangeError('Expected elevation from 0° to 90°')
  const angle = (elevationDeg * Math.PI) / 180
  const rise = r * Math.sin(angle)
  const horizonRangeKm = Math.sqrt(delta)
  const slantKm = delta / (Math.sqrt(delta + rise * rise) + rise)
  const groundAngle =
    elevationDeg === 90 ? 0 : Math.atan2(slantKm * Math.cos(angle), r + slantKm * Math.sin(angle))
  return {
    slantKm,
    delayMs: (1000 * slantKm) / lightKmPerSecond,
    groundKm: r * groundAngle,
    horizonRangeKm,
    horizonArcKm: r * Math.atan2(horizonRangeKm, r),
    // Fraction of the sphere in the visible cap, (1 − cos(horizon angle)) / 2.
    visibleFraction: heightKm / (2 * (r + heightKm)),
  }
}

export type Link = ReturnType<typeof linkGeometry>

import type { OrbitCode } from '../physics/regimes'

// The inspector and the guide's orbit selector share the same destinations.
export const lessonFor: Record<OrbitCode, string> = {
  LEO: 'leo',
  MEO: 'meo',
  GSO: 'geo',
  GEO: 'geo',
  SSO: 'sso',
  HEO: 'heo',
  GTO: 'heo',
  Molniya: 'heo',
  Polar: 'polar',
  Retrograde: 'polar',
  High: 'orbit',
  Crossing: 'orbit',
  Unknown: 'orbit',
}

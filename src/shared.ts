import type { OperationCode } from './catalog/operations'

// All instants in memory are UTC Unix milliseconds. NORAD numbers stay decimal strings.
export type Id = string
export type Category = 'Payload' | 'Rocket body' | 'Debris' | 'Unknown'
export const categories: Category[] = ['Payload', 'Rocket body', 'Debris', 'Unknown']
export type SourceKind = 'public' | 'demo' | 'historical' | 'import' | 'benchmark'
export type Vec = { x: number; y: number; z: number }
export interface Omm {
  OBJECT_NAME: string
  OBJECT_ID: string
  NORAD_CAT_ID: string
  CENTER_NAME: 'EARTH'
  REF_FRAME: 'TEME'
  TIME_SYSTEM: 'UTC'
  MEAN_ELEMENT_THEORY: 'SGP4'
  EPOCH: string
  INCLINATION: number
  RA_OF_ASC_NODE: number
  ECCENTRICITY: number
  ARG_OF_PERICENTER: number
  MEAN_ANOMALY: number
  MEAN_MOTION: number
  MEAN_MOTION_DOT: number
  MEAN_MOTION_DDOT: number
  BSTAR: number
  EPHEMERIS_TYPE: number
  CLASSIFICATION_TYPE: string
  ELEMENT_SET_NO: number
  REV_AT_EPOCH: number
}
/** Historical evidence is separate from orbital elements, owner and activity. */
export type CatalogEvidence =
  | { kind: 'stage' | 'spacecraft'; id: string; designator: string; name: string }
  | { kind: 'vehicle'; name: string }
  | { kind: 'uncertain' }

export interface CatalogIdentity {
  id: Id
  name: string
  designator: string | null
  category: Category
  owner: string | null
  /** A second published name confirmed by both NORAD number and designator. */
  alternateName?: string
  evidence?: CatalogEvidence
  ops?: OperationCode
}

export interface CatalogListing extends CatalogIdentity {
  state: 'unplaced' | 'decayed' | 'other'
  launch?: string
  decay?: string
  center?: string
  orbitType?: string
  dataStatus?: 'NEA' | 'NIE' | 'NCE'
}

export interface GPRecord extends CatalogIdentity {
  epoch: number
  groups: string[]
  elementSource?: 'celestrak' | 'spacetrack' | 'supgp'
  omm: Omm
}

export interface PublicCoverage {
  gpFetched?: number
  /** Dated GCAT release used to corroborate stage and fragment identities. */
  gcatEdition?: string
  /** Space-Track via SatTrack. Publisher generation and local retrieval are separate. */
  satTrack?: { published: number; fetched: number; run: string; rows: number }
  satcatRows: number
  unplaced: number
  decayed: number
  other: number
  merged: number
  retired: number
}
export interface Manifest {
  version: 1
  id: string
  kind: SourceKind
  source: string
  coverage: string
  fetched: number
  generated: number
  epochs: [number, number]
  valid: number
  rejected: number
  bytes: number
  retain: boolean
  metadataTime?: number
  gpUpdated?: number
  metadataUpdated?: number
  catalog?: PublicCoverage
}
export interface Snapshot {
  manifest: Manifest
  records: GPRecord[]
  directory?: CatalogListing[]
}
export interface MeanOrbit {
  inclination: number
  period: number // minutes
  perigee: number // km
  apogee: number // km
}
export type Entry = GPRecord & MeanOrbit
export interface Observer {
  latitude: number // geodetic degrees
  longitude: number // degrees east
  height: number // WGS84 km
}
export interface State {
  t: number
  position: Vec // TEME km
  velocity: Vec // TEME km/s
}
export interface Sample extends State, Observer {
  speed: number // inertial km/s
  shadow: number // 0 sunlit to 1 umbra
}
export interface Look {
  azimuth: number // clockwise degrees from north
  elevation: number // degrees
  range: number // km
}
export interface Pass {
  rise: number | null
  peak: number
  set: number | null
  elevation: number
}
export interface Selection {
  id: Id
  reveal?: boolean // explicit consent to clear hiding filters
}
export type Units = 'metric' | 'imperial'
export type SheetSize = 'peek' | 'half' | 'full'
export type Panel =
  | 'inspect'
  | 'scope'
  | 'filters'
  | 'altitude'
  | 'layers'
  | 'catalog'
  | 'settings'
  | 'share'
  | 'profile'
  | 'ground'
  | 'help'
  | 'sources'
  | 'candidates'

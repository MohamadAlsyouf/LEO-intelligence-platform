import { stationById } from '../catalog/stations'
import type { Category, Entry } from '../shared'
import satellite from './art/satellite.webp'
import constellation from './art/constellation.webp'
import station from './art/station.webp'
import telescope from './art/telescope.webp'
import rocket from './art/rocket.webp'
import debris from './art/debris.webp'
import unknown from './art/unknown.svg'

const artwork = {
  satellite: [satellite, 'Satellite'],
  constellation: [constellation, 'Flat-panel satellite'],
  station: [station, 'Space station'],
  telescope: [telescope, 'Space telescope'],
  rocket: [rocket, 'Rocket body'],
  debris: [debris, 'Debris fragment'],
  unknown: [unknown, 'Unknown object'],
} as const
export type HardwareKind = keyof typeof artwork
export const hardwareKinds = Object.keys(artwork) as HardwareKind[]
export const hardwareImage = (kind: HardwareKind) => artwork[kind][0]
export const hardwareLabel = (kind: HardwareKind) => artwork[kind][1]

const byCategory: Record<Category, HardwareKind> = {
  Payload: 'satellite',
  'Rocket body': 'rocket',
  Debris: 'debris',
  Unknown: 'unknown',
}
export const categoryKind = (category: Category) => byCategory[category]

// A familiar name can also occur on a fragment or stage. Only specialize
// confirmed payloads. Artwork conveys type, never measured attitude or scale.
export function hardwareKind(entry: Pick<Entry, 'id' | 'name' | 'category'>): HardwareKind {
  if (entry.category !== 'Payload') return categoryKind(entry.category)
  if (stationById.has(entry.id)) return 'station'
  if (entry.id === '20580') return 'telescope'
  if (/^STARLINK[- ]\d+\b/i.test(entry.name)) return 'constellation'
  return 'satellite'
}

// Index once per catalog. The same byte selects the shape in both renderers,
// independent of any owner, altitude or other color encoding.
const slots = new WeakMap<Entry[], Uint8Array>()
export function hardwareSlots(entries: Entry[]) {
  let result = slots.get(entries)
  if (!result) {
    result = Uint8Array.from(entries, (entry) => hardwareKinds.indexOf(hardwareKind(entry)))
    slots.set(entries, result)
  }
  return result
}

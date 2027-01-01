import type { Attribution } from '../attribution'
import { type Operation, operationOf } from '../catalog/operations'
import { altitude } from '../physics'
import { hasOrbitTag, isLeo, type OrbitCode } from '../physics/orbit-tags'
import { type Category, categories, type Entry } from '../shared'
import { coefficients, component, type Pair } from './buffers'
import { type Association, isAssociated } from './entities'
import { inSpan, SPAN } from './policy'

export type Range = [number, number]
export const numeric = ['altitude', 'inclination', 'perigee', 'period'] as const
export type Numeric = (typeof numeric)[number]
export type ColorBy = 'category' | Numeric | 'owner' | 'group'
export const operationLabels = {
  active: 'Active',
  inactive: 'Inactive',
  unknown: 'Unknown',
} satisfies Record<Operation, string>
export const operationChoices = Object.keys(operationLabels) as Operation[]
export interface Filters {
  scope: 'leo' | 'all'
  categories: Category[]
  operation?: Operation
  orbit?: OrbitCode
  associations?: Association[]
  owner?: string
  group?: string
  altitude?: Range
  inclination?: Range
  perigee?: Range
  period?: Range
}
export const clean = (scope: Filters['scope'] = 'leo'): Filters => ({
  scope,
  categories: [...categories],
})

// The default LEO scope and the LEO tag have the same whole-orbit boundary.
export const orbitChoice = (f: Filters) => f.orbit ?? (f.scope === 'leo' ? 'LEO' : 'all')
export function withOrbit(f: Filters, choice: OrbitCode | 'all'): Filters {
  return {
    ...f,
    scope: choice === 'LEO' ? 'leo' : 'all',
    orbit: choice === 'all' || choice === 'LEO' ? undefined : choice,
  }
}
// A status requires payloads. Keep the other type choices for when it is cleared.
export function withOperation(f: Filters, operation?: Operation): Filters {
  return {
    ...f,
    operation,
    categories:
      operation && !f.categories.includes('Payload') ? [...f.categories, 'Payload'] : f.categories,
  }
}
export const shownTypes = (f: Filters) =>
  f.operation ? f.categories.filter((c) => c === 'Payload') : f.categories
// Status is a payload-only restriction. Checking another class starts a
// category selection, rather than silently excluding the newly checked type.
export function toggleType(f: Filters, c: Category): Filters {
  const visible: Category[] = shownTypes(f)
  return {
    ...f,
    operation: undefined,
    categories: visible.includes(c) ? visible.filter((x) => x !== c) : [...visible, c],
  }
}
export const leo = isLeo
export const between = (v: number, bounds?: Range) => !bounds || (v >= bounds[0] && v <= bounds[1])
export const activeFilters = (f: Filters) =>
  f.categories.length < categories.length ||
  Boolean(
    f.operation ||
      f.orbit ||
      f.associations?.length ||
      f.owner ||
      f.group ||
      f.altitude ||
      f.perigee ||
      f.period ||
      f.inclination,
  )

export const palettes = {
  normal: ['#fff8e9', '#98ceff', '#ff404b', '#889ab1'],
  safe: ['#ffffff', '#74dbff', '#ff7277', '#c695e2'],
}
export const ramp = ['#6f91c3', '#9ad9f5', '#fff0c1', '#c5f450']
const categorical = [
  '#b9e9ff',
  '#ffe4a4',
  '#d2b9ff',
  '#80e1b9',
  '#fea198',
  '#9db7ee',
  '#cfd39a',
  '#f3bfe0',
  '#87ccc6',
  '#d1d7e0',
]
export const toRgb = (hex: string) => Number.parseInt(hex.slice(1), 16)
const rampRgb = ramp.map(toRgb)
const otherRgb = toRgb(categorical[9])
export function shade(f: number) {
  const p = Math.max(0, Math.min(1, f)) * 3
  const a = rampRgb[Math.floor(p)]
  const b = rampRgb[Math.ceil(p)]
  const t = p - Math.floor(p)
  return (
    (Math.round((a >> 16) * (1 - t) + (b >> 16) * t) << 16) |
    (Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) << 8) |
    Math.round((a & 255) * (1 - t) + (b & 255) * t)
  )
}
export function labelsFor(entries: Entry[], field: 'owner' | 'group') {
  const counts = new Map<string, number>()
  for (const e of entries) {
    const name = (field === 'owner' ? e.owner : e.groups[0]) ?? 'Unknown'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const names = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
  const legend = new Map(names.slice(0, 9).map((name, i) => [name, categorical[i]]))
  if (names.length > 9) legend.set('Other', categorical[9])
  return legend
}

export type Membership = {
  instant: number
  safeBefore: number
  safeAfter: number
  heights: Float64Array
  matches: number[]
  baseline: number[]
  scopeCount: number
  invalid: number
  mask: Uint8Array // 0 excluded, 1 altitude preview context, 2 matched
  rgba: Uint8Array
  colorRange: Range
  categoryCounts: number[]
}

export function heightsAt(pair: Pair, t: number) {
  const k = coefficients(pair, t)
  const heights = new Float64Array(pair.a.length / 6)
  for (let i = 0; i < heights.length; i++) {
    const j = i * 6
    heights[i] = altitude(component(pair, k, j), component(pair, k, j + 1), component(pair, k, j + 2))
  }
  return heights
}

// Reuse matches for an unchanged catalog and time-independent filter. The
// heights always come from this frame. Recolor separately if the layer changes.
export function resampleStatic(
  previous: Membership,
  heights: Float64Array,
  instant: number,
): Membership | null {
  if (
    !(instant > previous.safeAfter && instant < previous.safeBefore) ||
    heights.length !== previous.heights.length
  )
    return null
  // A model can decay or recover inside the date interval. Rebuild in either case.
  for (let i = 0; i < heights.length; i++) {
    const a = previous.heights[i]
    const b = heights[i]
    if ((a > 0 && Number.isFinite(a)) !== (b > 0 && Number.isFinite(b))) return null
  }
  return { ...previous, heights, instant }
}

function matchesMetadata(e: Entry, f: Filters, link?: Attribution) {
  return (
    (!f.operation || operationOf(e) === f.operation) &&
    (!f.orbit || hasOrbitTag(e, f.orbit)) &&
    (!f.associations?.length ||
      (link && f.associations.every((g) => isAssociated(link, g, e.category)))) &&
    (!f.owner || (e.owner ?? 'Unknown') === f.owner) &&
    (!f.group || e.groups.includes(f.group)) &&
    between(e.perigee, f.perigee) &&
    between(e.inclination, f.inclination) &&
    between(e.period, f.period)
  )
}

// The apogee of a single distant transfer can place almost the entire
// catalog within a few pixels. A public overview frames a little past GEO
// when that covers at least 95% of a large result. Fit all always uses the
// furthest matching apogee. Neither view changes the membership or model.
export function overviewScale(
  entries: readonly Entry[],
  f: Filters,
  instant: number,
  fitAll: boolean,
  heights?: Float64Array,
  affiliations?: readonly Attribution[],
) {
  if (f.scope === 'leo') return 1
  let max = 2000,
    near = 0,
    count = 0
  const haveHeights = heights?.length === entries.length
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    if (
      !inSpan(e.epoch, instant) ||
      !f.categories.includes(e.category) ||
      !matchesMetadata(e, f, affiliations?.[i])
    )
      continue
    if (
      haveHeights &&
      (!(heights[i] > 0) || !Number.isFinite(heights[i]) || !between(heights[i], f.altitude))
    )
      continue
    count++
    if (e.apogee <= 42000) near++
    max = Math.max(max, e.apogee)
  }
  if (!fitAll && count >= 20 && near >= count * 0.95) max = Math.min(42000, max)
  return Math.max(0.006, 8250 / (6378 + max))
}

export function membership(
  entries: Entry[],
  heights: Float64Array,
  instant: number,
  f: Filters,
  color: ColorBy = 'category',
  safe = false,
  preview?: Range | null,
  names?: Map<string, string>,
  affiliations?: readonly Attribution[],
): Membership {
  const mask = new Uint8Array(entries.length)
  const matches: number[] = []
  const baseline: number[] = []
  const bounds = preview === undefined ? f.altitude : (preview ?? undefined)
  const categoryCounts = [0, 0, 0, 0]
  let scopeCount = 0
  let invalid = 0
  let safeBefore = Infinity
  let safeAfter = -Infinity
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    if (f.scope === 'leo' && !leo(e)) continue
    const start = e.epoch - SPAN,
      end = e.epoch + SPAN
    if (instant < start) safeBefore = Math.min(safeBefore, start)
    else if (instant > end) safeAfter = Math.max(safeAfter, end)
    else {
      safeAfter = Math.max(safeAfter, start)
      safeBefore = Math.min(safeBefore, end)
    }
    const h = heights[i]
    if (!(h > 0) || !Number.isFinite(h) || !inSpan(e.epoch, instant)) {
      invalid++
      continue
    }
    scopeCount++
    if (!matchesMetadata(e, f, affiliations?.[i])) continue
    const type = categories.indexOf(e.category)
    const pass = between(h, bounds)
    if (pass) categoryCounts[type]++
    if (!f.categories.includes(e.category)) continue
    baseline.push(i)
    if (pass) {
      mask[i] = 2
      matches.push(i)
    } else if (preview !== undefined) mask[i] = 1
  }
  return colorMembers(
    entries,
    {
      instant,
      safeBefore,
      safeAfter,
      heights,
      matches,
      baseline,
      scopeCount,
      invalid,
      mask,
      categoryCounts,
    },
    color,
    safe,
    names,
  )
}

export function colorMembers(
  entries: Entry[],
  members: Omit<Membership, 'rgba' | 'colorRange'>,
  color: ColorBy,
  safe: boolean,
  names?: Map<string, string>,
): Membership {
  const { heights, mask, baseline } = members
  const rgba = new Uint8Array(entries.length * 4)
  const colors = palettes[safe ? 'safe' : 'normal'].map(toRgb)
  const keyColors = names && new Map([...names].map(([key, value]) => [key, toRgb(value)]))
  let min = Infinity
  let max = -Infinity
  if (color !== 'category' && color !== 'owner' && color !== 'group') {
    for (const i of baseline) {
      const v = color === 'altitude' ? heights[i] : entries[i][color]
      min = Math.min(min, v)
      max = Math.max(max, v)
    }
  }
  for (const i of baseline) {
    if (!mask[i]) continue
    const e = entries[i]
    let c: number
    if (color === 'category') c = colors[categories.indexOf(e.category)]
    else if (color === 'owner' || color === 'group') {
      const name = (color === 'owner' ? e.owner : e.groups[0]) ?? 'Unknown'
      c = keyColors?.get(name) ?? otherRgb
    } else c = shade(((color === 'altitude' ? heights[i] : e[color]) - min) / (max - min || 1))
    rgba[4 * i] = c >> 16
    rgba[4 * i + 1] = (c >> 8) & 255
    rgba[4 * i + 2] = c & 255
    rgba[4 * i + 3] = mask[i] === 1 ? 43 : 255
  }
  return {
    ...members,
    rgba,
    colorRange: min <= max ? [min, max] : [0, 0],
  }
}

export function histogram(m: Membership, extent: Range, n: number) {
  const bins = Array.from({ length: n }, (_, i) => ({
    low: extent[0] + (i * (extent[1] - extent[0])) / n,
    high: extent[0] + ((i + 1) * (extent[1] - extent[0])) / n,
    base: 0,
    selected: 0,
  }))
  for (const idx of m.baseline) {
    const x = m.heights[idx]
    if (!between(x, extent)) continue
    const bin = bins[Math.min(n - 1, Math.floor(((x - extent[0]) * n) / (extent[1] - extent[0])))]
    bin.base++
    if (m.mask[idx] === 2) bin.selected++
  }
  return bins
}

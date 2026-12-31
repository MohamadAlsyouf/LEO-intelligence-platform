import { orbitCodes } from '../physics/orbit-tags'
import { categories, type Units } from '../shared'
import { dimensions } from './entities'
import { type ColorBy, clean, type Filters, numeric, operationChoices, type Range } from './filters'
import { DEMO_ID, HISTORY_ID, ORIGINAL_DEMO_ID } from './generate'
import { legacyPrefix, readStored } from './legacy'

export type Motion = 'system' | 'reduced' | 'full'
export type Quality = 'auto' | 'battery' | 'quality'
export type Camera = { lon: number; lat: number; zoom: number }
export type Layers = {
  color: ColorBy
  clouds: boolean
  atmosphere: boolean
  stars: boolean
  track: boolean
  path: boolean
}
export type SceneSpec = {
  v: 1
  snapshot: string
  t: number
  selection?: string
  filters: Filters
  camera?: Camera
  layers: Layers
  frame: 'fixed' | 'inertial'
  units: Units
}
export type Saved<T> = { name: string; value: T }
export type Preferences = {
  v: 1
  profile: string
  watch: string[]
  scenes: Saved<SceneSpec>[]
  searches: Saved<Filters>[]
  palette: 'normal' | 'safe'
  motion: Motion
  quality: Quality
  labels: boolean
  autoRefresh: boolean
  frame: SceneSpec['frame']
  units: Units
}
export const defaults = (): Preferences => ({
  v: 1,
  profile: '',
  watch: [],
  scenes: [],
  searches: [],
  palette: 'normal',
  motion: 'system',
  quality: 'auto',
  labels: true,
  autoRefresh: true,
  frame: 'fixed',
  units: 'metric',
})
export const defaultLayers = (): Layers => ({
  color: 'category',
  clouds: true,
  atmosphere: true,
  stars: true,
  track: false,
  path: true,
})
const invalid = () => {
  throw Error('Unsupported or invalid LEO to GEO data.')
}
const obj = (input: unknown, fields: string[]) => {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !fields.includes(k))
  )
    throw invalid()
  return input as Record<string, unknown>
}
function oneOf<const T extends string>(s: unknown, choices: readonly T[]): T {
  if (typeof s !== 'string' || !choices.includes(s as T)) throw invalid()
  return s as T
}
function number(s: unknown, lo: number, hi: number) {
  if (typeof s !== 'number' || !Number.isFinite(s) || s < lo || s > hi) throw invalid()
  return s
}
function flag(s: unknown) {
  if (typeof s !== 'boolean') throw invalid()
  return s
}
function label(s: unknown, empty = false) {
  if (
    typeof s !== 'string' ||
    (!empty && !s.trim()) ||
    s.length > 64 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(s)
  )
    throw invalid()
  return s.trim()
}
function list<T>(s: unknown, limit: number, parse: (v: unknown) => T) {
  if (!Array.isArray(s) || s.length > limit) throw invalid()
  return s.map(parse)
}
function id(v: unknown) {
  if (typeof v !== 'string' || !/^[1-9]\d{0,8}$/.test(v)) throw invalid()
  return v
}
export function filtersFrom(input: unknown) {
  const x = obj(input, [
    'scope',
    'categories',
    'operation',
    'group',
    'owner',
    'orbit',
    'associations',
    ...numeric,
  ])
  const f = clean(oneOf(x.scope, ['leo', 'all']))
  f.categories = [...new Set(list(x.categories, 4, (s) => oneOf(s, categories)))]
  if (x.operation !== undefined) f.operation = oneOf(x.operation, operationChoices)
  if (x.group !== undefined) f.group = label(x.group)
  if (x.owner !== undefined) f.owner = label(x.owner)
  if (x.orbit !== undefined) f.orbit = oneOf(x.orbit, orbitCodes)
  if (x.associations !== undefined) {
    const groups = list(x.associations, dimensions.length, (item) => {
      const group = obj(item, ['by', 'id'])
      return { by: oneOf(group.by, dimensions), id: group.id === null ? null : label(group.id) }
    })
    if (groups.length !== new Set(groups.map((g) => g.by)).size) throw invalid()
    if (groups.length) f.associations = groups
  }
  for (const key of numeric) {
    if (x[key] === undefined) continue
    const a = list(x[key], 2, (s) => number(s, -6400, 1e8))
    if (a.length !== 2 || a[0] > a[1]) throw invalid()
    f[key] = a as Range
  }
  return f
}
export function sceneFrom(input: unknown): SceneSpec {
  const x = obj(input, [
    'v',
    'snapshot',
    't',
    'selection',
    'filters',
    'camera',
    'layers',
    'frame',
    'units',
  ])
  if (
    x.v !== 1 ||
    typeof x.snapshot !== 'string' ||
    !(
      [DEMO_ID, ORIGINAL_DEMO_ID, HISTORY_ID].includes(x.snapshot) ||
      /^ct-[0-9a-f]{32}$/.test(x.snapshot)
    )
  )
    throw invalid()
  const l = obj(x.layers, Object.keys(defaultLayers()))
  const scene: SceneSpec = {
    v: 1,
    snapshot: x.snapshot,
    t: number(x.t, Date.UTC(1957, 0, 1), Date.UTC(2200, 0, 1)),
    filters: filtersFrom(x.filters),
    frame: oneOf(x.frame, ['fixed', 'inertial']),
    units: oneOf(x.units, ['metric', 'imperial']),
    layers: {
      color: oneOf(l.color, ['category', 'owner', 'group', ...numeric]),
      clouds: flag(l.clouds),
      atmosphere: flag(l.atmosphere),
      stars: flag(l.stars),
      track: flag(l.track),
      path: flag(l.path),
    },
  }
  if (x.camera !== undefined) {
    const c = obj(x.camera, ['lon', 'lat', 'zoom'])
    scene.camera = {
      lon: number(c.lon, -Math.PI, Math.PI),
      lat: number(c.lat, -Math.PI / 2, Math.PI / 2),
      zoom: number(c.zoom, 0.001, 20),
    }
  }
  if (x.selection !== undefined) scene.selection = id(x.selection)
  return scene
}
export function preferencesFrom(input: unknown): Preferences {
  const x = obj(input, Object.keys(defaults()))
  if (x.v !== 1) throw invalid()
  function saved<T>(parse: (v: unknown) => T) {
    return (s: unknown) => {
      const item = obj(s, ['name', 'value'])
      return { name: label(item.name), value: parse(item.value) }
    }
  }
  return {
    v: 1,
    profile: label(x.profile, true),
    watch: [...new Set(list(x.watch, 300, id))],
    scenes: list(x.scenes, 20, saved(sceneFrom)),
    searches: list(x.searches, 20, saved(filtersFrom)),
    palette: oneOf(x.palette, ['normal', 'safe']),
    motion: oneOf(x.motion, ['system', 'reduced', 'full']),
    quality: oneOf(x.quality, ['quality', 'auto', 'battery']),
    labels: flag(x.labels),
    autoRefresh: flag(x.autoRefresh),
    frame: oneOf(x.frame, ['fixed', 'inertial']),
    units: oneOf(x.units, ['metric', 'imperial']),
  }
}
export const STORAGE_KEY = 'leo-to-geo.profile.1'
export function readPreferences(): { prefs: Preferences; warning: string } {
  try {
    const prefs = readStored(STORAGE_KEY, (raw) => (raw ? preferencesFrom(JSON.parse(raw)) : defaults()))
    return { prefs, warning: '' }
  } catch {
    return {
      prefs: defaults(),
      warning: 'Preferences unavailable. Changes will stay in this tab if storage is blocked.',
    }
  }
}
const scenePrefix = '#leo-to-geo1='
const previousScenePrefix = `#${legacyPrefix}1=`
export function encodeScene(spec: SceneSpec) {
  const data = new TextEncoder().encode(JSON.stringify(sceneFrom(spec)))
  if (data.length > 2400) throw invalid()
  return `${scenePrefix}${btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')}`
}
export function decodeScene(hash: string) {
  const prefix = [scenePrefix, previousScenePrefix].find((candidate) => hash.startsWith(candidate))
  if (!prefix) throw invalid()
  const encoded = hash.slice(prefix.length)
  if (!/^[\w-]{1,3200}$/.test(encoded)) throw invalid()
  const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
  return sceneFrom(
    JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))),
    ),
  )
}

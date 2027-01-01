import type { CatalogListing, Entry, Manifest } from '../shared'
import type { CatalogIndex } from './catalog-index'
import type { DemoId } from './generate'

export type Source =
  | { kind: 'demo'; id?: DemoId }
  | { kind: 'historical' }
  | {
      kind: 'public'
      id: string
      cached?: boolean
      preferStored?: boolean
      readOnly?: boolean
      bundled?: boolean
    }
  | { kind: 'import'; file: File }
  | { kind: 'benchmark'; count: 30_000 | 100_000; wire?: boolean }
export type Generation = { catalog: number; seek: number }
export type WorkerRequest =
  | { type: 'load'; catalog: number; source: Source }
  | ({ type: 'advance'; start: number; end: number; reverse: boolean } & Generation)
  | { type: 'release'; data: Float32Array }
  | { type: 'cancel'; seek: number }
export type WorkerReply =
  | { type: 'entries'; catalog: number; entries: Entry[] }
  | { type: 'listings'; catalog: number; listings: CatalogListing[] }
  | {
      type: 'ready'
      catalog: number
      manifest: Manifest
      issues: string[]
      index: CatalogIndex
    }
  | { type: 'error'; catalog: number; message: string }
  | Pair

export type Pair = {
  type: 'pair'
  start: number
  end: number
  a: Float32Array
  b: Float32Array
  ms: number
} & Generation

export const largeCatalog = (count: number) => count > 60_000
// At 60× the large catalog has 667 ms to deliver two fresh endpoints
// after a seek and the next adjacent one. The 100k trial needed 594 ms.
// Both spans are checked against direct SGP4 and the production shader.
export const pairInterval = (count: number) => (largeCatalog(count) ? 40_000 : 20_000)
export function inside(pair: Pair | null, t: number): pair is Pair {
  return Boolean(pair && t >= pair.start && t <= pair.end)
}
export function current(job: Generation, active: Generation) {
  return job.catalog === active.catalog && job.seek === active.seek
}
export function coefficients(pair: Pick<Pair, 'start' | 'end'>, t: number) {
  const seconds = (pair.end - pair.start) / 1000
  const u = (t - pair.start) / (pair.end - pair.start)
  const u2 = u * u
  const u3 = u2 * u
  return [2 * u3 - 3 * u2 + 1, seconds * (u3 - 2 * u2 + u), 3 * u2 - 2 * u3, seconds * (u3 - u2)]
}
// Same relative cubic as the vertex shader, reused by picks, map and altitude.
export function component(pair: Pair, k: number[], offset: number) {
  const { a, b } = pair
  return k[0] * a[offset] + k[1] * a[offset + 3] + k[2] * b[offset] + k[3] * b[offset + 3]
}

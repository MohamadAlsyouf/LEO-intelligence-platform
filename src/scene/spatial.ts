import { Vector3, type Matrix4 } from 'three'
import type { Pair } from '../core/buffers'
import { coefficients, component } from '../core/buffers'
import type { Membership } from '../core/filters'
import type { Observer, Vec } from '../shared'

export const R = 6378.137
export const POLAR = 6356.752314245 / R
export const DEG = Math.PI / 180
export const world = (p: Vec, v = new Vector3()) => v.set(p.x / R, p.z / R, -p.y / R)
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b))
export const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
export const longitude = (v: Vec) => Math.atan2(-v.z, v.x)
export const latitude = (v: Vec) => Math.atan2(v.y, Math.hypot(v.x, v.z))

// Unit sphere test after scaling the ray along the polar axis. A root outside
// the finite eye-to-point segment never occludes even if the ray hits Earth later.
export function hidden(eye: Vec, p: Vec) {
  const x = p.x - eye.x,
    y = (p.y - eye.y) / POLAR,
    z = p.z - eye.z
  const b = eye.x * x + (eye.y * y) / POLAR + eye.z * z
  const a = x * x + y * y + z * z
  const c = eye.x * eye.x + (eye.y * eye.y) / (POLAR * POLAR) + eye.z * eye.z - 1
  const disc = b * b - a * c
  return disc >= 0 && b < 0 && -b - Math.sqrt(disc) < a - 1e-8
}
export function observerOnEarth(eye: Vec, dir: Vec): Observer | null {
  if (!Number.isFinite(eye.x + eye.y + eye.z + dir.x + dir.y + dir.z)) return null
  const y = dir.y / POLAR
  const a = dir.x * dir.x + y * y + dir.z * dir.z
  const b = eye.x * dir.x + (eye.y * y) / POLAR + eye.z * dir.z
  const c = eye.x * eye.x + (eye.y * eye.y) / (POLAR * POLAR) + eye.z * eye.z - 1
  const disc = b * b - a * c
  if (disc < 0 || b >= 0) return null
  const d = (-b - Math.sqrt(disc)) / a
  const x = eye.x + dir.x * d,
    z = eye.z + dir.z * d
  return {
    longitude: Math.atan2(-z, x) / DEG,
    latitude: Math.atan2((eye.y + dir.y * d) / (POLAR * POLAR), Math.hypot(x, z)) / DEG,
    height: 0,
  }
}

export interface Projection {
  matrix: Matrix4
  eye: Vec
  width: number
  height: number
}
export type Hit = { index: number; distance: number; x: number; y: number }

export function projected(p: Vec, view: Projection, target: Vector3) {
  const m = view.matrix.elements
  const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]
  if (!Number.isFinite(w) || w <= 0) return false
  target.copy(p).applyMatrix4(view.matrix)
  if (Math.abs(target.z) > 1 || Math.abs(target.x) > 1 || Math.abs(target.y) > 1 || hidden(view.eye, p))
    return false
  target.set(((target.x + 1) * view.width) / 2, ((1 - target.y) * view.height) / 2, target.z)
  return true
}

// Rebuilt on demand only for a new rendered instant, matrix, mask or catalog.
// CSS pixels are invariant under DPR. Neighbor tiles are included at all edges.
export class PickIndex {
  private readonly cell = 24
  private xy = new Float32Array(0)
  private next = new Int32Array(0)
  private heads = new Int32Array(0)
  private stride = 0
  private rows = 0
  visible = 0
  rebuild(view: Projection, pair: Pair, t: number, angle: number, members: Membership) {
    const count = members.mask.length
    if (this.next.length !== count) {
      this.xy = new Float32Array(count * 2)
      this.next = new Int32Array(count)
    }
    const stride = Math.ceil(view.width / this.cell) + 1
    this.stride = stride
    this.rows = Math.ceil(view.height / this.cell) + 1
    if (this.heads.length !== stride * this.rows) this.heads = new Int32Array(stride * this.rows)
    this.heads.fill(-1)
    this.visible = 0
    const k = coefficients(pair, t)
    const c = Math.cos(angle) / R,
      s = Math.sin(angle) / R
    const p = new Vector3(),
      pixel = new Vector3()
    for (const i of members.matches) {
      const j = 6 * i
      const x = component(pair, k, j),
        y = component(pair, k, j + 1)
      if (!Number.isFinite(x)) continue
      p.set(c * x + s * y, component(pair, k, j + 2) / R, s * x - c * y)
      if (!projected(p, view, pixel)) continue
      const bin = Math.floor(pixel.y / this.cell) * stride + Math.floor(pixel.x / this.cell)
      this.xy[i * 2] = pixel.x
      this.xy[i * 2 + 1] = pixel.y
      this.next[i] = this.heads[bin]
      this.heads[bin] = i
      this.visible++
    }
  }
  near(x: number, y: number, radius: number) {
    const found: Hit[] = []
    for (
      let r = Math.max(0, Math.floor((y - radius) / this.cell));
      r <= Math.min(this.rows - 1, Math.floor((y + radius) / this.cell));
      r++
    )
      for (
        let c = Math.max(0, Math.floor((x - radius) / this.cell));
        c <= Math.min(this.stride - 1, Math.floor((x + radius) / this.cell));
        c++
      )
        for (let i = this.heads[r * this.stride + c]; i >= 0; i = this.next[i]) {
          const px = this.xy[i * 2],
            py = this.xy[i * 2 + 1]
          const d = (px - x) ** 2 + (py - y) ** 2
          if (d <= radius * radius) found.push({ index: i, distance: Math.sqrt(d), x: px, y: py })
        }
    return found.sort((a, b) => a.distance - b.distance || a.index - b.index).slice(0, 7)
  }
}

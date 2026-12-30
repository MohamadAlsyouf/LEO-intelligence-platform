import type { Atlas } from '../core/atlas'
import { coefficients, component } from '../core/buffers'
import type { Observer, Sample } from '../shared'
import { hardwareSlots } from './hardware'
import { markerStyle } from './markers'
import { DEG, type Hit, R, wrap } from './spatial'
import { paths } from './symbols'

const columns = 128
const outlined = 1 << 24

// Rasterize each shape/tint combination once at the map's display resolution.
// Finish writing the sheet before sampling it to avoid a texture upload per icon.
class MapSymbols {
  readonly canvas = document.createElement('canvas')
  private shapes = paths()
  private colors?: Uint8Array
  private slots?: Uint8Array
  identifiers = new Uint16Array(0)
  pitch = 0

  prepare(slots: Uint8Array, rgba: Uint8Array, pixels: number) {
    const size = Math.max(6, Math.ceil(pixels))
    const pitch = size + 4 // Padding for the outline and bilinear filtering.
    if (this.colors === rgba && this.slots === slots && this.pitch === pitch) return
    this.colors = rgba
    this.slots = slots
    this.pitch = pitch
    if (this.identifiers.length !== slots.length) this.identifiers = new Uint16Array(slots.length)
    // Only retain tiles used by the current palette. An altitude preview may
    // use the same tint for an outlined match and a dim, unoutlined neighbor.
    const tiles = new Map<number, number>()
    for (let i = 0; i < slots.length; i++) {
      const j = i * 4
      const alpha = rgba[j + 3]
      if (!alpha) continue
      const rgb = (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2]
      const key = (slots[i] << 25) | (alpha === 255 ? outlined : 0) | rgb
      let tile = tiles.get(key)
      if (tile === undefined) {
        tile = tiles.size
        tiles.set(key, tile)
      }
      this.identifiers[i] = tile
    }
    this.canvas.width = Math.min(columns, tiles.size) * pitch
    this.canvas.height = Math.ceil(tiles.size / columns) * pitch
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw Error('Map symbol canvas unavailable')
    ctx.strokeStyle = '#040911'
    ctx.lineWidth = 2.6
    ctx.lineJoin = 'round'
    const unit = size / 24
    for (const [key, tile] of tiles) {
      const x = ((tile % columns) + 0.5) * pitch
      const y = (Math.floor(tile / columns) + 0.5) * pitch
      ctx.setTransform(unit, 0, 0, unit, x, y)
      const shape = this.shapes[key >>> 25]
      if (key & outlined) ctx.stroke(shape)
      ctx.fillStyle = `#${(key & 0xffffff).toString(16).padStart(6, '0')}`
      ctx.fill(shape)
    }
  }
}

export class GroundMap {
  private image = new Image()
  private symbols = new MapSymbols()
  private ctx: CanvasRenderingContext2D
  private rect = { x: 0, y: 0, w: 0, h: 0 }
  private central = 0
  private projected = new Float32Array(0)
  ready = false
  constructor(
    private canvas: HTMLCanvasElement,
    private atlas: Atlas,
  ) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Map canvas unavailable')
    this.ctx = ctx
    this.image.onload = () => {
      this.ready = true
      atlas.invalidate()
    }
    this.image.src = '/maps/day.webp'
  }
  private xy(lon: number, lat: number) {
    const { w, h, x, y } = this.rect
    return {
      x: x + w * (0.5 + (wrap(lon - this.central) / Math.PI) * 0.5),
      y: y + h * (0.5 - lat / Math.PI),
    }
  }
  observe(x: number, y: number): Observer | null {
    const r = this.rect
    if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return null
    return {
      longitude: wrap((((x - r.x) / r.w) * 360 - 180) * DEG + this.central) / DEG,
      latitude: 90 - ((y - r.y) / r.h) * 180,
      height: 0,
    }
  }
  position(p: Sample) {
    return this.xy(p.longitude * DEG, p.latitude * DEG)
  }
  near(x: number, y: number, r: number) {
    const list: Hit[] = []
    for (const i of this.atlas.s.members.matches) {
      const px = this.projected[2 * i],
        py = this.projected[2 * i + 1]
      const d = Math.hypot(px - x, py - y)
      if (d <= r) list.push({ index: i, distance: d, x: px, y: py })
    }
    return list.sort((a, b) => a.distance - b.distance).slice(0, 7)
  }
  draw(angle: number) {
    const { rig, analysis, pair, s, t, sample } = this.atlas
    const { left, right, top, bottom, width, height, mobile } = rig.box
    const scale = Math.min(1.5, devicePixelRatio)
    const w = Math.max(80, Math.min((right - left) * 0.95, (bottom - top) * 1.76))
    const h = w / 2
    const x = (left + right - w) * 0.5,
      y = (top + bottom - h) * 0.5
    this.rect = { x, y, w, h }
    this.central = sample && s.following ? sample.longitude * DEG : 0
    const canvas = this.canvas,
      ctx = this.ctx
    if (canvas.width !== Math.floor(width * scale) || canvas.height !== Math.floor(height * scale)) {
      canvas.width = Math.floor(width * scale)
      canvas.height = Math.floor(height * scale)
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.fillStyle = '#05080d'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#0c1b2d'
    ctx.fillRect(x, y, w, h)
    if (this.ready) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.globalAlpha = 0.68
      const offset = (-this.central / (Math.PI * 2)) * w
      ctx.drawImage(this.image, x + offset, y, w, h)
      if (offset) ctx.drawImage(this.image, x + offset - Math.sign(offset) * w, y, w, h)
      ctx.restore()
    }
    ctx.strokeStyle = '#92bce538'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    for (let i = 0; i <= 12; i++) {
      const gx = this.xy((i * 30 - 180) * DEG, 0).x
      ctx.moveTo(gx, y)
      ctx.lineTo(gx, y + h)
      if (i <= 6) {
        ctx.moveTo(x, y + (h * i) / 6)
        ctx.lineTo(x + w, y + (h * i) / 6)
      }
    }
    ctx.stroke()
    ctx.fillStyle = '#acbed5'
    ctx.font = '12px monospace'
    ctx.textAlign = 'center'
    for (let lon = -180; lon < 180; lon += 60) {
      const gx = this.xy(lon * DEG, 0).x
      if (gx > x + 14 && gx < x + w - 14) ctx.fillText(`${lon}°`, gx, y + h + 17)
    }
    if (!mobile)
      for (let lat = -60; lat <= 60; lat += 30)
        ctx.fillText(`${lat}°`, x - 18, y + (0.5 - lat / 180) * h + 3)
    ctx.textAlign = 'left'
    if (pair) {
      const k = coefficients(pair, t)
      const { rgba, baseline, mask } = s.members
      const style = markerStyle(h / 2, 1, s)
      this.symbols.prepare(hardwareSlots(s.entries), rgba, scale * style.span)
      const { canvas: sheet, pitch, identifiers } = this.symbols
      const padding = pitch / (pitch - 4)
      const centerX = x + w / 2,
        centerY = y + h / 2,
        unit = w / (2 * Math.PI)
      let lastAlpha = -1
      if (this.projected.length !== 2 * s.entries.length)
        this.projected = new Float32Array(2 * s.entries.length)
      this.projected.fill(Number.NaN)
      for (const i of baseline) {
        const offset = i * 6
        if (!mask[i]) continue
        const X = component(pair, k, offset),
          Y = component(pair, k, offset + 1),
          Z = component(pair, k, offset + 2)
        if (!Number.isFinite(X)) continue
        const rho = Math.sqrt(X * X + Y * Y)
        let corrected = Z
        const e2 = 0.00669437999
        for (let j = 0; j < 3; j++)
          corrected = Z + (R * e2 * corrected) / Math.sqrt(rho * rho + (1 - e2) * corrected * corrected)
        const px = centerX + unit * wrap(Math.atan2(Y, X) - angle - this.central)
        const py = centerY - unit * Math.atan2(corrected, rho)
        this.projected[i * 2] = px
        this.projected[2 * i + 1] = py
        if (sample && i === this.atlas.selectedIndex) continue
        const alpha = rgba[4 * i + 3]
        if (alpha !== lastAlpha) {
          ctx.globalAlpha = (alpha / 255) * style.opacity
          lastAlpha = alpha
        }
        const tile = identifiers[i]
        const side = (mask[i] === 1 ? 4.5 : style.span) * padding
        ctx.drawImage(
          sheet,
          (tile % columns) * pitch,
          Math.floor(tile / columns) * pitch,
          pitch,
          pitch,
          px - side / 2,
          py - side / 2,
          side,
          side,
        )
      }
      ctx.globalAlpha = 1
    }
    if (sample && s.layers.track) {
      ctx.strokeStyle = '#040911c7'
      ctx.lineWidth = 3.6
      ctx.setLineDash([3, 4])
      ctx.beginPath()
      let last = -Infinity
      for (const p of analysis.samples) {
        const pos = this.position(p)
        if (Math.abs(pos.x - last) > w / 2) ctx.moveTo(pos.x, pos.y)
        else ctx.lineTo(pos.x, pos.y)
        last = pos.x
      }
      ctx.stroke()
      ctx.strokeStyle = '#c5edff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (s.observer && s.panel === 'ground') {
      const p = this.xy(s.observer.longitude * DEG, s.observer.latitude * DEG)
      ctx.fillStyle = '#9aeaff'
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6)
    }
    return this.ready
  }
  dispose() {
    this.image.onload = null
  }
}

import { CanvasTexture } from 'three'
import { hardwareImage, type HardwareKind, hardwareKinds } from './hardware'

// Compact, tintable silhouettes in a 24-unit square centered on the orbital
// position. The map and globe share these paths even when recolored by a layer.
const outlines: Record<HardwareKind, string> = {
  satellite: 'M-4-5H4V-1H5V-4H11V4H5V1H4V5H-4V1H-5V4H-11V-4H-5V-1H-4Z',
  constellation: 'M-9 4H-5L-1-10L7-10L3 4H9L8 9H-10Z',
  station: 'M-10-8H-5V-1H-2V-5H2V-1H5V-8H10V8H5V1H2V5H-2V1H-5V8H-10Z',
  telescope: 'M-9 2L-6-1L-10-5L-6-9L-2-5L3-10L10-3L5 2L9 6L5 10L1 6L-2 9Z',
  rocket: 'M-9 1L2-10Q7-11 10-2L-1 9L-4 6L-6 10L-10 6L-6 4Z',
  debris: 'M-10-2L-3-4L-5-9L1-6L6-10L10 1L4 2L6 8L-1 5L-8 10L-6 3Z',
  unknown: 'M0-11L10-5V5L0 11L-10 5V-5ZM0-6L-5-3V3L0 6L5 3V-3Z',
}
export const paths = () => hardwareKinds.map((kind) => new Path2D(outlines[kind]))

const tile = 128
// One GPU texture for the entire catalog. Row one is always available, row
// two is populated on demand so entering the overview doesn't fetch every photo.
export class HardwareSheet {
  private canvas = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D
  private loading = false
  private disposed = false
  readonly texture: CanvasTexture

  constructor() {
    this.canvas.width = tile * 8
    this.canvas.height = tile * 2
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw Error('Object texture unavailable')
    this.ctx = ctx
    ctx.fillStyle = 'white'
    ctx.strokeStyle = '#040911'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2.6
    paths().forEach((path, i) => {
      ctx.setTransform(tile / 24, 0, 0, tile / 24, (i + 0.5) * tile, tile / 2)
      ctx.stroke(path)
      ctx.fill(path)
    })
    ctx.resetTransform()
    ctx.drawImage(this.canvas, 0, tile)
    this.texture = new CanvasTexture(this.canvas)
    this.texture.flipY = false
    this.texture.premultiplyAlpha = true
  }
  detail(invalidate: () => void) {
    if (this.loading) return
    this.loading = true
    hardwareKinds.forEach((kind, i) => {
      const image = new Image()
      image.onload = () => {
        if (this.disposed) return
        const x = i * tile
        const ctx = this.ctx
        ctx.clearRect(x, tile, tile, tile)
        ctx.shadowColor = '#02060d'
        ctx.shadowBlur = 5
        ctx.drawImage(image, x + 6, tile + 6, tile - 12, tile - 12)
        this.texture.needsUpdate = true
        invalidate()
      }
      image.src = hardwareImage(kind)
    })
  }
  dispose() {
    this.disposed = true
    this.texture.dispose()
  }
}

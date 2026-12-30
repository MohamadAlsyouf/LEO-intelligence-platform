import { useEffect, useRef } from 'react'
import { turn, type modelProjection } from './two-body'

const width = 1024,
  height = 512
async function raster(name: string) {
  const image = new Image()
  image.src = `/maps/${name}.webp`
  await image.decode()
  const surface = document.createElement('canvas')
  surface.width = width
  surface.height = height
  const ctx = surface.getContext('2d')
  if (!ctx) throw Error('Illustration canvas unavailable')
  ctx.drawImage(image, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height).data
}
let textures: Promise<Uint8ClampedArray[]> | undefined
type Projection = ReturnType<typeof modelProjection>

// A small orthographic illustration shares the tracker's local NASA maps.
// Prepare the sphere and light once for each camera. Only the longitude
// index needs to move as the model planet rotates beneath its orbit.
function sphere(canvas: HTMLCanvasElement, { tilt, azimuth, r }: Projection, maps: Uint8ClampedArray[]) {
  const [earth, lights, clouds] = maps
  const size = Math.min(474, Math.ceil(r * 3.5))
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const im = ctx.createImageData(size, size)
  const buffer = im.data
  const indices = new Int32Array(size * size).fill(-1)
  const sun = new Float32Array(indices.length)
  const rim = new Float32Array(indices.length)
  for (let i = 0; i < indices.length; i++) {
    const sx = (((i % size) + 0.5) * 2) / size - 1,
      sy = 1 - ((Math.floor(i / size) + 0.5) * 2) / size
    const d2 = sx * sx + sy * sy
    if (d2 > 1) continue
    const toward = Math.sqrt(1 - d2)
    const z = sy * Math.cos(tilt) + toward * Math.sin(tilt)
    const y = sy * Math.sin(tilt) - toward * Math.cos(tilt)
    const u = 0.5 + (Math.atan2(y, sx) - azimuth) / turn
    const v = 0.5 - Math.asin(Math.min(1, Math.max(-1, z))) / Math.PI
    indices[i] =
      Math.min(height - 1, Math.floor(v * height)) * width + (Math.floor(u * width) & (width - 1))
    const cosine = -0.71 * sx + 0.48 * sy + 0.51 * toward
    sun[i] = Math.sqrt(Math.max(0, Math.min(1, cosine + 0.09)))
    rim[i] = (1 - toward) ** 4
    buffer[i * 4 + 3] = 255
  }
  return (spin: number) => {
    const dx = Math.round((width * spin) / turn)
    for (let i = 0; i < indices.length; i++) {
      const j = indices[i]
      if (j < 0) continue
      const uv = ((j & -width) | ((j - dx) & (width - 1))) * 4
      const lit = sun[i],
        edge = rim[i]
      const haze = clouds[uv] * 0.003
      const land = (0.08 + lit) * (1 - haze)
      const cloud = haze * (18 + lit * 235)
      const night = 1.4 * (1 - lit) ** 3
      buffer[i * 4] = earth[uv] * land + cloud + lights[uv] * night + edge * 58
      buffer[i * 4 + 1] = earth[uv + 1] * land + cloud + lights[uv + 1] * night + edge * 128 + 3
      buffer[i * 4 + 2] = earth[uv + 2] * land + cloud + lights[uv + 2] * night + edge * 209 + 10
    }
    ctx.putImageData(im, 0, 0)
  }
}

export function GlobeIllustration({ projection, spin }: { projection: Projection; spin: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const paint = useRef<((spin: number) => void) | undefined>(undefined)
  const last = useRef(spin)
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let live = true
    textures ??= Promise.all(['day', 'night', 'clouds'].map(raster))
    textures
      .then((maps) => {
        if (!live) return
        paint.current = sphere(element, projection, maps)
        paint.current(last.current)
      })
      .catch(() => {
        textures = undefined
      })
    return () => {
      live = false
      paint.current = undefined
    }
  }, [projection])
  useEffect(() => {
    last.current = spin
    paint.current?.(spin)
  }, [spin])
  const { cx, cy, r } = projection
  return (
    <canvas
      ref={canvas}
      className="lab-earth"
      aria-label="Earth rotating beneath the example orbit"
      style={{
        left: `${(cx - r) / 6.2}%`,
        top: `${(cy - r) / 3.1}%`,
        width: `${r / 3.1}%`,
        height: `${r / 1.55}%`,
      }}
    />
  )
}

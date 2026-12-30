import { useLayoutEffect, useRef, useState } from 'react'
import type { Bucket } from '../core/rank'
import { palettes } from '../core/filters'
import { categories } from '../shared'
import { count } from '../core/policy'
import type { WorkProps } from './Workspace'

// A log scale keeps near-Earth shells visible alongside geosynchronous
// payloads. Points are mean-element properties, independent of display UTC.
export function Distribution({ s, group }: Pick<WorkProps, 's'> & { group: Bucket }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const positions = useRef<Float32Array>(new Float32Array())
  const [active, setActive] = useState(-1)
  const { entries, prefs } = s
  const miles = prefs.units === 'imperial'
  const f = miles ? 0.621371 : 1
  const unit = miles ? 'mi' : 'km'
  useLayoutEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const links = group.indices
    const points = new Float32Array(links.length * 2)
    positions.current = points
    function draw(c: HTMLCanvasElement, g: CanvasRenderingContext2D) {
      const { clientWidth: w, clientHeight: h } = c
      if (w < 90 || h < 80) return
      const d = Math.min(devicePixelRatio || 1, 2)
      c.width = w * d
      c.height = h * d
      g.setTransform(d, 0, 0, d, 0, 0)
      const left = 49,
        top = 9,
        right = w - 16,
        bottom = h - 26
      const min = miles ? 60 : 100
      let highest = 50000
      for (const id of links) {
        const e = entries[id]
        highest = Math.max(highest, (e.perigee + e.apogee) * 0.52 * f)
      }
      const x = (degrees: number) => left + ((right - left) * degrees) / 180
      const y = (altitude: number) =>
        bottom - (Math.log(Math.max(min, altitude) / min) / Math.log(highest / min)) * (bottom - top)
      const line = (a: number, b: number, c: number, d: number) => {
        g.beginPath()
        g.moveTo(a, b)
        g.lineTo(c, d)
        g.stroke()
      }
      g.strokeStyle = '#2a3543'
      g.fillStyle = '#a5b5c6'
      g.textAlign = 'center'
      g.font = '11px "Geist Mono",monospace'
      for (const inc of w > 306 ? [0, 45, 90, 135, 180] : [0, 90, 180]) {
        line(x(inc), top, x(inc), bottom)
        g.fillText(`${inc}°`, x(inc), bottom + 18)
      }
      g.textAlign = 'right'
      const ticks = [min, 500, 2000, 10000, 35786 * f]
      for (let mark = 1e5; mark < highest; mark *= 10) ticks.push(mark)
      let last = bottom + 40
      for (const tick of ticks) {
        const p = y(tick)
        if (last - p < 14) continue
        last = p
        g.setLineDash(tick === min ? [] : [3, 3])
        line(left, p, right, p)
        g.fillText(
          tick >= 1e5 ? `${Math.round(tick / 1000)}k` : count(Math.round(tick)),
          left - 6,
          p + 4,
        )
      }
      g.setLineDash([])
      g.globalAlpha = links.length > 1000 ? 0.55 : 0.88
      const radius = links.length > 1000 ? 1.55 : 2.35
      const colors = palettes[prefs.palette]
      const paint = (i: number, j: number) => {
        const e = entries[i]
        const u = x(e.inclination),
          v = y((e.perigee + e.apogee) * 0.5 * f)
        points[2 * j] = u
        points[2 * j + 1] = v
        g.fillStyle = colors[categories.indexOf(e.category)]
        g.beginPath()
        g.arc(u, v, radius, 0, Math.PI * 2)
        g.fill()
      }
      links.forEach(paint)
      g.globalAlpha = 1
      if (active >= 0 && active < links.length) {
        g.strokeStyle = '#ff884f'
        g.lineWidth = 1.75
        g.beginPath()
        g.arc(points[2 * active], points[2 * active + 1], 6, 0, Math.PI * 2)
        g.stroke()
      }
    }
    draw(el, ctx)
    const observer = new ResizeObserver(() => draw(el, ctx))
    observer.observe(el)
    return () => observer.disconnect()
  }, [entries, group, active, miles, f, prefs.palette])
  const hover = s.entries[group.indices[active]]
  return (
    <figure className="orbit-distribution">
      <figcaption>Orbit distribution</figcaption>
      <span className="small">Mean altitude ({unit}, log) by inclination</span>
      <canvas
        ref={canvas}
        onPointerMove={(event) => {
          const r = event.currentTarget.getBoundingClientRect()
          const px = event.clientX - r.left,
            py = event.clientY - r.top
          const v = positions.current
          let nearest = -1,
            d2 = 121
          for (let i = 0; i < v.length; i += 2) {
            const q = (v[i] - px) ** 2 + (v[i + 1] - py) ** 2
            if (q < d2) {
              d2 = q
              nearest = i / 2
            }
          }
          setActive(nearest)
        }}
        onPointerLeave={() => setActive(-1)}
        aria-label={`Mean orbital altitude and inclination for ${count(group.total)} objects. Individual objects are listed below.`}
      />
      {hover && (
        <output>
          <b>{hover.name}</b> · {count(Math.round((hover.perigee + hover.apogee) * 0.5 * f))} {unit} ·{' '}
          {hover.inclination.toFixed(1)}°
        </output>
      )}
    </figure>
  )
}

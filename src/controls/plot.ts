import type { Sample } from '../shared'
import { fraction } from './time'

type Point = Pick<Sample, 't' | 'height'>

export function altitudeScale(min: number, max: number) {
  const rough = Math.max(0.01, (max - min) / 4)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((n) => n >= rough / power) ?? 10) * power
  const low = Math.floor(min / step) - (max - min < step ? 1 : 0)
  const high = Math.ceil(max / step) + (max - min < step ? 1 : 0)
  const decimals = Math.min(
    3,
    Math.max(0, -Math.floor(Math.log10(step)) + (step / power === 2.5 ? 1 : 0)),
  )
  const ticks = Array.from({ length: high - low + 1 }, (_, index) => ({
    height: (high - index) * step,
    label: ((high - index) * step).toFixed(decimals),
  }))
  return { low: low * step, high: high * step, ticks }
}

export function altitudePlot(points: readonly Point[], factor: number) {
  if (points.length < 2) return null
  const start = points[0].t
  const end = points[points.length - 1].t
  if (!(end > start)) return null
  let min = Infinity
  let max = -Infinity
  let prior = -Infinity
  for (const point of points) {
    if (!Number.isFinite(point.height) || !Number.isFinite(point.t) || point.t <= prior) return null
    min = Math.min(min, point.height * factor)
    max = Math.max(max, point.height * factor)
    prior = point.t
  }
  const scale = altitudeScale(min, max)
  const y = (height: number) => (scale.high - height) / (scale.high - scale.low)
  const line = points
    .map(({ t, height }, i) => {
      const x = fraction({ start, end }, t) * 1000
      return `${(i === 0 ? 'M' : 'L') + x.toFixed(2)} ${(1000 * y(height * factor)).toFixed(2)}`
    })
    .join('')
  return { start, end, line, scale, y }
}

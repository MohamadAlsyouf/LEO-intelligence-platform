import type { Sample } from '../shared'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const spans = [
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  2 * HOUR,
  4 * HOUR,
  8 * HOUR,
  12 * HOUR,
  24 * HOUR,
  48 * HOUR,
]

export type WindowUTC = { start: number; end: number }

export function formatUTC(t: number) {
  return `${new Date(t).toISOString().slice(0, 19).replace('T', ' ')} UTC`
}

export function shortTime(t: number, seconds = false) {
  return new Date(t).toISOString().slice(11, seconds ? 19 : 16)
}

export function parseUTC(input: string): number | null {
  // datetime-local omits seconds when both seconds and milliseconds are zero.
  const value = input.length === 16 ? `${input}:00` : input
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(value)) return null
  const timestamp = Date.parse(`${value}Z`)
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 19) !== value)
    return null
  return timestamp
}

export function viewport(t: number, reference: number, span: number, center?: number) {
  const radius = span / 2
  // At the widest zoom both 24-hour boundaries are reachable in one gesture.
  const preferred = center ?? (span === spans.at(-1) ? reference : t)
  const at = Math.abs(t - preferred) > radius ? t : preferred
  return { start: at - radius, end: at + radius }
}

export function fraction(view: WindowUTC, t: number) {
  return (t - view.start) / (view.end - view.start)
}

export function instant(view: WindowUTC, x: number) {
  return Math.round(view.start + Math.min(1, Math.max(0, x)) * (view.end - view.start))
}

export function keyTarget(view: WindowUTC, t: number, key: string, fine: boolean) {
  const step = fine ? 1000 : MINUTE
  switch (key) {
    case 'Home':
      return view.start
    case 'End':
      return view.end
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(view.start, t - step)
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(view.end, t + step)
    case 'PageDown':
      return Math.max(view.start, t - 10 * MINUTE)
    case 'PageUp':
      return Math.min(view.end, t + 10 * MINUTE)
    default:
      return null
  }
}

const minutes = [1, 2, 3, 5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440, 2880, 4320, 10080]

export function timeTicks(view: WindowUTC, width: number, spacing = 74, labelWidth = 38) {
  const span = view.end - view.start
  const target = (span * spacing) / (Math.max(1, width) * MINUTE)
  const major = (minutes.find((v) => v >= target) ?? Math.ceil(target / 1440) * 1440) * MINUTE
  const px = (major / span) * width
  const count = Math.max(1, Math.min(12, Math.round(px / 11)))
  const ticks: { t: number; x: number; major: boolean; label: string }[] = []
  for (let start = Math.floor(view.start / major) * major; start <= view.end; start += major) {
    for (let i = 0; i < count; i++) {
      const t = start + (i / count) * major
      const x = fraction(view, t) * width
      if (x < 0 || x > width) continue
      const label = i === 0 && x >= labelWidth / 2 && x <= width - labelWidth / 2 ? shortTime(t) : ''
      ticks.push({ t, x, major: i === 0, label })
    }
  }
  return ticks
}

// The worker supplies refined crossing times. Use local path samples until they arrive.
export function sampledEclipses(samples: readonly Pick<Sample, 't' | 'shadow'>[]) {
  const result: [number, number][] = []
  if (!samples.length) return result
  let enter = samples[0].shadow >= 0.5 ? samples[0].t : null
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1]
    const curr = samples[i]
    if (prev.shadow >= 0.5 === curr.shadow >= 0.5) continue
    const t = prev.t + ((0.5 - prev.shadow) * (curr.t - prev.t)) / (curr.shadow - prev.shadow)
    if (enter === null) {
      enter = t
    } else {
      result.push([enter, t])
      enter = null
    }
  }
  if (enter !== null) result.push([enter, samples[samples.length - 1].t])
  return result
}

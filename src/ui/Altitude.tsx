import { useMemo, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import { between, histogram, type Range } from '../core/filters'
import { count } from '../core/policy'
import { clamp } from '../scene/spatial'
import type { BodyProps } from './Panels'

function parseRange(min: string, max: string): Range | null | false {
  if (!min && !max) return null
  const low = Number(min),
    high = max ? Number(max) : 1e8
  if (!Number.isFinite(low + high) || low < 0 || low > high || high > 1e8) return false
  return [low, high]
}
const display = (v: number) => (v === 1e8 ? '' : String(v))
type Gesture = { start: number; side: 0 | 1 | 2; old: Range | null; draft: Range | null }
export function Altitude({ a, s }: BodyProps) {
  const m = s.members,
    f = s.filters
  const [min, setMin] = useState(f.altitude ? String(f.altitude[0]) : '')
  const [max, setMax] = useState(f.altitude ? display(f.altitude[1]) : '')
  const [hover, setHover] = useState<number | null>(null)
  const [full, setFull] = useState(Boolean(f.altitude && f.altitude[1] > 1200))
  const drag = useRef<Gesture | null>(null)
  const draft = parseRange(min, max)
  const invalid = draft === false
  const extent = useMemo<Range>(() => {
    if (!full && f.scope === 'leo') return [200, 1200]
    let end = 2000
    for (const i of m.baseline) end = Math.max(end, m.heights[i])
    return [0, Math.ceil(end / 1000) * 1000]
  }, [m, f.scope, full])
  const n = 50,
    divisions = extent[1] > 9999 ? 2 : 5,
    span = extent[1] - extent[0],
    step = span / n
  const bins = useMemo(() => histogram(m, extent, n), [m, extent])
  const top = Math.max(0, ...bins.map((b) => b.base))
  const toPercent = (x: number) => `${clamp((x - extent[0]) / span, 0, 1) * 100}%`
  function change(lo: string, hi: string) {
    setMin(lo)
    setMax(hi)
    const value = parseRange(lo, hi)
    if (value !== false) a.preview(value)
    setHover(null)
  }
  const coords = (e: ReactPointer<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const fraction = clamp((e.clientX - left) / width, 0, 1)
    const bin = clamp(Math.floor(fraction * n), 0, n - 1)
    return {
      x: Math.round(extent[0] + fraction * span),
      bin,
      threshold: Math.min(span * 0.07, (span * 21) / width),
    }
  }
  function start(e: ReactPointer<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    a.startPreview()
    const { x, bin, threshold } = coords(e)
    const old = draft || null
    const nearLow = old ? Math.abs(old[0] - x) : Infinity
    const nearHigh = old ? Math.abs(old[1] - x) : Infinity
    const side = nearLow < threshold && nearLow <= nearHigh ? 0 : nearHigh < threshold ? 1 : 2
    const selected: Range = side === 2 ? [bins[bin].low, bins[bin].high] : (old ?? extent)
    drag.current = { start: x, old, side, draft: selected }
    change(String(selected[0]), display(selected[1]))
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    const { x, bin } = coords(e)
    const g = drag.current
    if (!g) {
      if (e.pointerType === 'mouse' && bin !== hover) {
        setHover(bin)
        a.preview([bins[bin].low, bin === n - 1 ? bins[bin].high : bins[bin].high - 1e-8])
      }
      return
    }
    const base = g.old ?? extent
    const bounds: Range =
      g.side === 2
        ? [Math.min(x, g.start), Math.max(x, g.start)]
        : g.side === 0
          ? [Math.min(x, base[1]), base[1]]
          : [base[0], Math.max(x, base[0])]
    g.draft = bounds
    change(String(bounds[0]), display(bounds[1]))
  }
  function end(e: ReactPointer<HTMLDivElement>) {
    const gesture = drag.current
    drag.current = null
    if (!gesture) return
    a.endPreview()
    if (e.type === 'pointercancel')
      change(gesture.old ? String(gesture.old[0]) : '', gesture.old ? display(gesture.old[1]) : '')
  }
  function exit() {
    if (!drag.current && hover !== null) {
      setHover(null)
      a.preview(draft === false ? undefined : (draft ?? null))
    }
  }
  function apply() {
    if (draft === false) return
    a.endPreview()
    a.filter({ ...f, altitude: draft ?? undefined })
    a.close()
  }
  function reset() {
    change('', '')
    a.filter({ ...f, altitude: undefined })
  }
  const limiting = Boolean(draft) || hover !== null
  const coverage = bins.reduce((sum, b) => sum + b.base, 0)
  return (
    <div className="brush">
      <div className="brush-count">
        <span>
          {count(m.matches.length)} of {count(m.baseline.length)} objects
        </span>
        <button className="icon text-action" type="button" onClick={reset}>
          Reset
        </button>
      </div>
      <div
        className="distribution"
        role="img"
        aria-label="Altitude histogram in kilometers. Drag to preview altitude range or type the bounds below"
        onPointerDown={start}
        onPointerMove={move}
        onPointerLeave={exit}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <div className="bars" aria-hidden="true">
          {bins.map((b, i) => (
            <div key={b.low} className={`bar${hover === i ? ' hot' : ''}`}>
              <i style={{ height: `${Math.sqrt(b.base / (top || 1)) * 100}%` }} />
              {limiting && <b style={{ height: `${Math.sqrt(b.selected / (top || 1)) * 100}%` }} />}
            </div>
          ))}
          {draft !== false &&
            draft
              ?.filter((x) => between(x, extent))
              .map((x, i) => (
                <span
                  key={i === 0 ? 'left' : 'right'}
                  className="brush-line"
                  style={{ left: toPercent(x) }}
                />
              ))}
        </div>
        <div className="brush-axis" aria-hidden="true">
          {Array.from({ length: divisions + 1 }, (_, i) => extent[0] + (i * span) / divisions).map(
            (v, i) => (
              <span key={v} style={{ left: `${(i * 100) / divisions}%` }}>
                {v >= 10000 ? `${v / 1000}k` : v}
              </span>
            ),
          )}
        </div>
      </div>
      <div className="brush-stamp">
        <span>
          {hover === null
            ? `${new Date(m.instant).toISOString().slice(11, 19)} UTC`
            : `${bins[hover].low}–${bins[hover].high} km · ${count(bins[hover].base)}`}
        </span>
        {f.scope === 'leo' && (
          <button type="button" className="icon text-action" onClick={() => setFull(!full)}>
            {full ? '200–1,200 km' : 'Full range'}
          </button>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <div className="pair">
          <label className="bound">
            Min
            <input
              type="number"
              min="0"
              max="100000000"
              step="any"
              inputMode="decimal"
              aria-label="Minimum altitude in km"
              value={min}
              onChange={(e) => change(e.target.value, max)}
              placeholder="0"
            />
            <span>km</span>
          </label>
          <label className="bound">
            Max
            <input
              type="number"
              min="0"
              max="100000000"
              step="any"
              inputMode="decimal"
              aria-label="Maximum altitude in km"
              value={max}
              onChange={(e) => change(min, e.target.value)}
              placeholder="All"
            />
            <span>km</span>
          </label>
        </div>
        {invalid && (
          <p role="alert" className="warn">
            Use nonnegative heights with the maximum at or above the minimum.
          </p>
        )}
        <button className="primary full" type="submit" disabled={invalid || s.computing}>
          Show {count(m.matches.length)} {m.matches.length === 1 ? 'object' : 'objects'}
        </button>
      </form>
      <div className="brush-foot">
        <button type="button" className="icon text-action" onClick={a.close}>
          Cancel
        </button>
        <button type="button" className="icon text-action" onClick={() => change('500', '600')}>
          500–600 km
        </button>
      </div>
      <details>
        <summary>How to read the chart</summary>
        <p>
          Instantaneous height above WGS84, sampled{' '}
          {new Date(m.instant).toISOString().slice(0, 19).replace('T', ' ')} UTC. Updates about once a
          second. Dragging holds time still.
        </p>
        <p>
          Gray shows other filters. Lime green shows matches. Each {step} km bin includes its lower edge.
          Only the last includes its upper edge. Typed bounds include both ends.
        </p>
        <p>
          Bar height uses the square root of the count. The tallest bin contains {count(top)} objects.
          Counts do not measure collision risk.
        </p>
        {coverage !== m.baseline.length && (
          <p>
            {count(m.baseline.length - coverage)} objects fall beyond the displayed axis. Select Full
            range to include them on the chart.
          </p>
        )}
        <table>
          <caption>Objects per altitude bin</caption>
          <thead>
            <tr>
              <th>km</th>
              <th>Total</th>
              <th>Matches</th>
            </tr>
          </thead>
          <tbody>
            {bins.map((b) => (
              <tr key={b.low}>
                <th>
                  {b.low}–{b.high}
                </th>
                <td>{count(b.base)}</td>
                <td>{count(b.selected)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

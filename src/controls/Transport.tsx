import { ChevronDown, FastForward, Minus, Pause, Play, Plus, Rewind, X } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { FormEvent } from 'react'
import type { TransportProps } from './types'
import { useSeek, useWidth, useClockFrame } from './useSeek'
import {
  fraction,
  MINUTE,
  parseUTC,
  sampledEclipses,
  shortTime,
  spans,
  timeTicks,
  viewport,
  type WindowUTC,
} from './time'
import './transport.css'

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const rates = [1, 10, 60, 120, 600]

function formatRate(rate: number) {
  return `${rate < 0 ? '−' : ''}${Number(Math.abs(rate).toFixed(1))}×`
}

function Rate({ rate, onRate }: Pick<TransportProps, 'rate' | 'onRate'>) {
  const [remembered, setRemembered] = useState(1)
  const current = rate || remembered
  useEffect(() => {
    if (rate !== 0) setRemembered(rates.includes(Math.abs(rate)) ? rate : 1)
  }, [rate])
  return (
    <label className="ap-rate" title="Playback speed and direction">
      <span>{formatRate(current)}</span>
      <ChevronDown size={15} />
      <select
        aria-label="Playback speed and direction"
        value={current}
        onChange={(e) => onRate(Number(e.target.value))}
      >
        {!rates.includes(Math.abs(current)) && <option value={current}>{formatRate(current)}</option>}
        <optgroup label="Forward">
          {rates.map((v) => (
            <option key={v} value={v}>
              {formatRate(v)}
            </option>
          ))}
        </optgroup>
        <optgroup label="Reverse">
          {rates.map((v) => (
            <option key={v} value={-v}>
              {formatRate(-v)}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}

function Step({ forward, action }: { forward: boolean; action: () => void }) {
  const Icon = forward ? FastForward : Rewind
  const label = forward ? 'Step forward one minute' : 'Step back one minute'
  return (
    <button type="button" className="icon ap-step" onClick={action} aria-label={label} title={label}>
      <Icon fill="currentColor" size={19} strokeWidth={1.3} />
    </button>
  )
}

interface RulerProps extends TransportProps {
  level: number
  zoom: (step: number) => void
  intervals: readonly [number, number][]
}

function Ruler(props: RulerProps) {
  const { t, level, reference, intervals, onWindow, onSeek, zoom } = props
  const [origin, setOrigin] = useState<number>()
  const { width, ref, fontSize } = useWidth(720)
  const span = spans[level]
  const { view, input } = useSeek(viewport(t, reference, span, props.rate ? undefined : origin), {
    ...props,
    label: 'Simulation time ruler',
    description: intervals.some(([a, b]) => t >= a && t < b) ? 'In modeled eclipse' : undefined,
    zoom,
    onSeek: (instant) => {
      setOrigin((view.end + view.start) / 2)
      onSeek(instant)
    },
  })
  const { start, end } = view
  const last = useRef<WindowUTC | null>(null)
  const requestWindow = useEffectEvent((a: number, b: number) => onWindow?.(a, b))
  const enabled = Boolean(onWindow)
  useEffect(() => {
    if (!enabled) return
    const old = last.current
    const margin = (end - start) / 8
    if (old && Math.abs(old.end - old.start - (end - start)) < 1 && Math.abs(start - old.start) < margin)
      return
    last.current = { start, end }
    requestWindow(start - margin, end + margin)
  }, [enabled, start, end])

  useEffect(() => {
    if (props.rate !== 0) setOrigin(undefined)
  }, [props.rate])
  const ticks = timeTicks(view, width, Math.max(76, fontSize * 5.5), fontSize * 3.4)
  const cursor = fraction(view, t) * width
  const playhead = useRef<SVGGElement>(null)
  useClockFrame(props.onFrame, (time) => {
    playhead.current?.setAttribute('transform', `translate(${fraction(view, time) * width} 0)`)
  })
  const lines = ticks.map((tick) => `M${Math.round(tick.x) + 0.5} 14v${tick.major ? 12 : 5}`).join('')

  return (
    <div ref={ref} className="ap-ruler">
      <svg
        width="100%"
        height="60"
        viewBox={`0 0 ${width} 60`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {intervals.map(([a, b]) => {
          const left = Math.max(0, fraction(view, a))
          const right = Math.min(1, fraction(view, b))
          if (left >= right) return null
          return (
            <rect
              key={a}
              x={left * width}
              y="6"
              width={(right - left) * width}
              height="3"
              rx="1"
              fill="#86a4c6"
            />
          )
        })}
        <path fill="none" stroke="#c3cfdd" d={lines} />
        {ticks
          .filter((tick) => tick.label)
          .map(({ t: tick, label, x }) => (
            <text key={tick} x={x} y="46" textAnchor="middle" fill="currentColor">
              {label === '00:00' && end - start >= 24 * 60 * MINUTE
                ? shortDate.format(tick).slice(0, -5)
                : label}
            </text>
          ))}
        <g ref={playhead} transform={`translate(${cursor} 0)`} fill="var(--orange)">
          <rect x="-.8" width="1.6" height="32" />
          <path d="M-7 0H7L0 11Z" />
        </g>
      </svg>
      <input {...input} title="Seek UTC · Arrow keys move a minute, Shift moves a second" />
    </div>
  )
}

function TimeEditor({
  t,
  onJump,
  close,
  eclipses,
}: {
  t: number
  onJump: (t: number) => void
  close: () => void
  eclipses: boolean
}) {
  const [edited, setEdited] = useState<string | null>(null)
  const draft = edited ?? new Date(t).toISOString().slice(0, 19)
  const [error, setError] = useState('')
  const date = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (window.matchMedia('(min-width: 761px)').matches) date.current?.focus({ preventScroll: true })
  }, [])
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const date = parseUTC(draft)
    if (date === null) {
      setError('Enter a valid UTC date and time.')
      return
    }
    onJump(date)
    close()
  }
  return (
    <form className="ap-editor" aria-label="Jump to UTC" onSubmit={submit}>
      <label>
        <span>Date and time · UTC</span>
        <input
          type="datetime-local"
          ref={date}
          value={draft}
          onChange={(e) => {
            setEdited(e.target.value)
            setError('')
          }}
          step={1}
          min="1957-01-01T00:00:00"
          max="2199-12-31T23:59:59"
          aria-invalid={Boolean(error)}
          required
        />
      </label>
      <button type="submit" className="primary">
        Jump
      </button>
      <button type="button" className="icon" aria-label="Close time controls" onClick={close}>
        <X size={18} />
      </button>
      {error && <span role="alert">{error}</span>}
      {eclipses && <span className="ap-eclipse-key">Modeled eclipse · at least 50% shadow</span>}
    </form>
  )
}

export function Transport(props: TransportProps) {
  const {
    t,
    rate,
    reference,
    resetLabel,
    onSeek,
    onToggle,
    onReset,
    onExpand,
    samples,
    eclipses,
    orbit,
    onReturn,
  } = props
  const [level, setLevel] = useState(3)
  const [expanded, setExpanded] = useState(false)
  const deck = useRef<HTMLElement>(null)
  const clock = useRef<HTMLButtonElement>(null)
  const stamp = useRef<HTMLSpanElement>(null)
  const day = useRef<HTMLElement>(null)
  const displayed = useRef(t)
  const controlsId = useId()
  const jump = (direction: number) => onSeek(Math.round(displayed.current + direction * MINUTE))
  const zoom = (step: number) => setLevel((v) => Math.max(0, Math.min(spans.length - 1, v + step)))
  const intervals = useMemo(() => eclipses ?? sampledEclipses(samples ?? []), [eclipses, samples])
  const status = Math.abs(t - reference) <= 1500 ? '' : t < reference ? 'Past' : 'Forecast'
  useClockFrame(props.onFrame, (time) => {
    const last = displayed.current
    displayed.current = time
    if (stamp.current && Math.floor(time / 1000) !== Math.floor(last / 1000))
      stamp.current.textContent = `${shortTime(time, true)} UTC`
    if (day.current && Math.floor(time / 86_400_000) !== Math.floor(last / 86_400_000))
      day.current.textContent = shortDate.format(time) + (status ? ` · ${status}` : '')
  })
  const playLabel = rate ? 'Pause' : 'Play'

  const close = useCallback(() => {
    setExpanded(false)
    clock.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => onExpand?.(expanded), [expanded, onExpand])
  useEffect(() => {
    if (!expanded) return
    function outside(event: Event) {
      if (!deck.current?.contains(event.target as Node)) setExpanded(false)
    }
    function dismissOnEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    document.addEventListener('keydown', dismissOnEscape, true)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('keydown', dismissOnEscape, true)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [expanded, close])

  return (
    <section
      ref={deck}
      className="ap-deck"
      aria-label="Simulation time"
      data-leo-to-geo-deck=""
      data-expanded={expanded}
    >
      <div className="ap-playback">
        <Step forward={false} action={() => jump(-1)} />
        <button
          type="button"
          className="icon ap-play"
          onClick={onToggle}
          aria-label={playLabel}
          title={`${playLabel} (Space)`}
        >
          {rate ? <Pause fill="currentColor" size={20} /> : <Play fill="currentColor" size={20} />}
        </button>
        <Step forward action={() => jump(1)} />
      </div>
      <Rate rate={rate} onRate={props.onRate} />
      <div id={controlsId} className="ap-timeline">
        <Ruler {...props} level={level} zoom={zoom} intervals={intervals} />
        <div className="ap-ruler-zoom">
          <Step forward={false} action={() => jump(-1)} />
          <button
            type="button"
            className="icon"
            aria-label="Zoom in timeline"
            title="Zoom in timeline"
            disabled={level === 0}
            onClick={() => zoom(-1)}
          >
            <Plus size={16} />
          </button>
          <span>
            {spans[level] < 60 * MINUTE
              ? `${spans[level] / MINUTE} min`
              : `${spans[level] / (60 * MINUTE)} h`}
          </span>
          <button
            type="button"
            className="icon"
            aria-label="Zoom out timeline"
            title="Zoom out timeline"
            disabled={level === spans.length - 1}
            onClick={() => zoom(1)}
          >
            <Minus size={16} />
          </button>
          <Step forward action={() => jump(1)} />
        </div>
        {expanded && <TimeEditor t={t} close={close} onJump={onSeek} eclipses={intervals.length > 0} />}
      </div>
      {orbit === 'ended' && onReturn && (
        <button type="button" className="ap-return" onClick={onReturn}>
          Return to start
        </button>
      )}
      <button
        type="button"
        className="icon ap-clock"
        ref={clock}
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={controlsId}
        title="Edit date and time in UTC"
      >
        <span ref={stamp}>{`${shortTime(t, true)} UTC`}</span>
        <small ref={day}>{shortDate.format(t) + (status ? ` · ${status}` : '')}</small>
      </button>
      <button
        type="button"
        className="ap-reset"
        onClick={() => {
          onReset()
          setExpanded(false)
        }}
      >
        {resetLabel}
      </button>
    </section>
  )
}

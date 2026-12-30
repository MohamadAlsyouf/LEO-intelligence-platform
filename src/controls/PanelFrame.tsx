import { ChevronDown, ChevronUp, Crosshair, X } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { SheetSize } from '../shared'
import type { PanelFrameProps } from './types'
import './panel.css'

const stops: SheetSize[] = ['peek', 'half', 'full']

export function sheetTarget(size: SheetSize, delta: number, height: number) {
  const shift = Math.abs(delta) > height * 0.34 ? 2 : Math.abs(delta) > 28 ? 1 : 0
  return stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(size) - Math.sign(delta) * shift))]
}

export function PanelFrame(props: PanelFrameProps) {
  const { panel, title, children, onClose, onSize, onReveal } = props
  const id = useId()
  const frame = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [localSize, setLocalSize] = useState<SheetSize>('half')
  const size = props.size ?? localSize
  const touch = useRef<{ pointerId: number; y: number; h: number } | null>(null)

  function resize(next: SheetSize) {
    if (!props.size) setLocalSize(next)
    onSize?.(next)
    if (body.current && next === 'peek') body.current.scrollTop = 0
  }

  useLayoutEffect(() => {
    const original = document.activeElement
    const opened = frame.current
    return () => {
      if (opened?.contains(document.activeElement) || document.activeElement === document.body) {
        queueMicrotask(() => {
          if (document.activeElement !== document.body) return
          if (
            original instanceof HTMLElement &&
            original.isConnected &&
            original.offsetWidth &&
            original !== document.body
          ) {
            original.focus({ preventScroll: true })
          } else {
            const triggers = document.querySelectorAll<HTMLButtonElement>(
              `[data-opens="${opened?.dataset.leoToGeoPanel}"]`,
            )
            const restore =
              [...triggers].find((button) => button.offsetWidth > 0) ??
              document.querySelector<HTMLButtonElement>('button.ap-brand')
            restore?.focus({ preventScroll: true })
          }
        })
      }
    }
  }, [])

  useLayoutEffect(() => {
    if (frame.current?.dataset.leoToGeoPanel !== panel) return
    if (body.current) body.current.scrollTop = 0
    heading.current?.focus({ preventScroll: true })
  }, [panel])

  const closeCurrent = useEffectEvent(() => onClose())
  useEffect(() => {
    function dismissKey(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      closeCurrent()
    }
    document.addEventListener('keydown', dismissKey)
    return () => document.removeEventListener('keydown', dismissKey)
  }, [])

  useLayoutEffect(() => {
    const deck = document.querySelector<HTMLElement>('[data-leo-to-geo-deck]')
    if (!deck) return
    const observer = new ResizeObserver(() => {
      if (deck.dataset.expanded === 'false')
        frame.current?.style.setProperty('--ap-strip', `${deck.offsetHeight}px`)
    })
    observer.observe(deck)
    return () => observer.disconnect()
  }, [])

  // Some mobile browsers resize only the visual viewport when a keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    function keyboard() {
      if (!viewport || !frame.current) return
      const overlap =
        viewport.scale === 1 ? window.innerHeight - viewport.height - viewport.offsetTop : 0
      frame.current.style.setProperty('--ap-keyboard', `${Math.max(0, Math.round(overlap))}px`)
    }
    keyboard()
    viewport.addEventListener('resize', keyboard)
    viewport.addEventListener('scroll', keyboard)
    return () => {
      viewport.removeEventListener('resize', keyboard)
      viewport.removeEventListener('scroll', keyboard)
    }
  }, [])

  function down(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0 || !frame.current || !matchMedia('(max-width: 760px)').matches)
      return
    if ((e.target as Element).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    touch.current = { pointerId: e.pointerId, y: e.clientY, h: frame.current.offsetHeight }
    frame.current.dataset.dragging = 'true'
  }

  function move(e: PointerEvent<HTMLElement>) {
    const drag = touch.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const height = Math.max(90, drag.h + drag.y - e.clientY)
    frame.current?.style.setProperty('--ap-drag', `${height}px`)
  }

  function end(e: PointerEvent<HTMLElement>) {
    const drag = touch.current
    if (!drag || drag.pointerId !== e.pointerId || !frame.current) return
    touch.current = null
    delete frame.current.dataset.dragging
    frame.current.style.removeProperty('--ap-drag')
    if (e.type === 'pointerup') resize(sheetTarget(size, e.clientY - drag.y, window.innerHeight))
  }

  return (
    <aside
      ref={frame}
      aria-labelledby={id}
      className="ap-frame"
      data-leo-to-geo-panel={panel}
      data-size={size}
    >
      <header
        className="ap-frame-head"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <h2 id={id} ref={heading} tabIndex={-1} className={onReveal ? 'sr-only' : undefined}>
          {title}
        </h2>
        {onReveal && (
          <button
            type="button"
            className="ap-frame-reveal"
            onClick={() => {
              heading.current?.focus({ preventScroll: true })
              onReveal()
            }}
          >
            <Crosshair size={16} />
            Reveal object
          </button>
        )}
        <div className="ap-frame-actions">
          <button
            type="button"
            aria-label="Expand sheet"
            disabled={size === 'full'}
            onClick={() => resize(size === 'peek' ? 'half' : 'full')}
            className="icon ap-size"
          >
            <ChevronUp size={19} />
          </button>
          <button
            type="button"
            aria-label="Collapse sheet"
            disabled={size === 'peek'}
            onClick={() => resize(size === 'full' ? 'half' : 'peek')}
            className="icon ap-size"
          >
            <ChevronDown size={19} />
          </button>
          <button
            type="button"
            aria-label={`Close ${title}`}
            title="Close (Esc)"
            className="icon"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
      </header>
      <div ref={body} className="panel-body">
        {children}
      </div>
    </aside>
  )
}

const shortcuts = [
  ['Find an object', '/', 'Ctrl + K', '⌘ + K'],
  ['Move through search results', '↑', '↓'],
  ['Select a result', 'Enter'],
  ['Close the current panel', 'Esc'],
  ['Play or pause', 'Space'],
  ['Fit the globe', 'Home'],
  ['Show shortcuts', '?'],
  ['Rotate a focused globe', '←', '↑', '→', '↓'],
  ['Select near the center', 'Enter'],
  ['Zoom globe or timeline', '+', '−'],
  ['Seek a minute on a chart', '←', '→'],
  ['Seek one second', 'Shift + ←', 'Shift + →'],
  ['Seek ten minutes', 'PgUp', 'PgDn'],
  ['Go to chart boundary', 'Home', 'End'],
]

export function Shortcuts() {
  return (
    <>
      <p className="ap-help-text">
        Use Tab to reach the globe, time ruler or altitude chart. Shortcuts apply to the focused control.
      </p>
      <dl className="ap-help">
        {shortcuts.map(([action, ...keys]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

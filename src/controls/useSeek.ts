import type { ChangeEvent, KeyboardEvent, PointerEvent } from 'react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { formatUTC, instant, keyTarget, type WindowUTC } from './time'
import type { SeekProps } from './types'

type Subscribe = NonNullable<SeekProps['onFrame']>
export function useClockFrame(subscribe: Subscribe | undefined, paint: Parameters<Subscribe>[0]) {
  // Also paint the latest instant immediately after a React commit. A delayed
  // resize, for example, can otherwise put a cursor back one UI sample.
  useLayoutEffect(() => subscribe?.(paint), [subscribe, paint])
}

export function useWidth(initialWidth: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(initialWidth)
  const [fontSize, setFontSize] = useState(12)
  useLayoutEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(([size]) => {
      const value = Math.round(size.contentRect.width)
      if (value > 0) setWidth(value)
      setFontSize(Number.parseFloat(getComputedStyle(size.target).fontSize))
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return { ref, width, fontSize }
}

interface SeekOptions extends SeekProps {
  label: string
  t: number
  description?: string
  zoom?: (step: number) => void
}

type Touch = PointerEvent<HTMLInputElement>

// A native range exposes the exact bounds and current value to assistive tech.
// We map captured pointer positions ourselves to avoid the browser thumb inset.
export function useSeek<T extends WindowUTC>(domain: T, options: SeekOptions) {
  const [held, setHeld] = useState<T | null>(null)
  const pointer = useRef<{ id: number; left: number; width: number; view: T; t?: number } | null>(null)
  const { t, label, description, onSeek, onSeekStart, onSeekEnd, zoom } = options
  const view = held ?? domain
  const inputRef = useRef<HTMLInputElement>(null)
  useClockFrame(options.onFrame, (time) => {
    const node = inputRef.current
    if (node && time >= view.start && time <= view.end) node.valueAsNumber = Math.round(time)
  })

  const end = useEffectEvent(() => {
    if (pointer.current) onSeekEnd?.()
    pointer.current = null
  })
  useEffect(() => () => end(), [])

  function move(e: Touch) {
    const drag = pointer.current
    if (drag?.id !== e.pointerId) return
    const next = instant(drag.view, (e.clientX - drag.left) / drag.width)
    if (drag.t !== next) {
      drag.t = next
      onSeek(next)
    }
  }

  function down(e: Touch) {
    if (e.button !== 0 || !e.isPrimary || pointer.current) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    const { left, width } = e.currentTarget.getBoundingClientRect()
    pointer.current = { id: e.pointerId, left, width: Math.max(width, 1), view }
    setHeld(view)
    onSeekStart?.()
    move(e)
  }

  function finish(e: Touch) {
    if (pointer.current?.id !== e.pointerId) return
    if (e.type === 'pointerup') move(e)
    pointer.current = null
    setHeld(null)
    onSeekEnd?.()
  }

  function keyboard(e: KeyboardEvent<HTMLInputElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
    const target = keyTarget(view, e.currentTarget.valueAsNumber, e.key, e.shiftKey)
    if (target !== null) {
      e.preventDefault()
      e.stopPropagation()
      onSeek(Math.round(target))
    } else if (zoom && ['=', '+', '-'].includes(e.key)) {
      e.preventDefault()
      e.stopPropagation()
      zoom(e.key === '-' ? 1 : -1)
    }
  }

  return {
    view,
    input: {
      ref: inputRef,
      type: 'range',
      className: 'ap-seek',
      'aria-label': label,
      'aria-valuetext': [formatUTC(t), description].filter(Boolean).join(', '),
      min: Math.round(view.start),
      max: Math.round(view.end),
      step: 1,
      ...(options.onFrame ? { defaultValue: Math.round(t) } : { value: Math.round(t) }),
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
      onKeyDown: keyboard,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        if (!pointer.current) onSeek(e.currentTarget.valueAsNumber)
      },
    },
  }
}

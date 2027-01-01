import { Vector3 } from 'three'
import { stationById } from '../catalog/stations'
import type { Atlas } from '../core/atlas'
import type { Entry } from '../shared'
import { fixed, gmst, surface } from '../physics'
import { Globe } from './globe'
import { orbitTags } from '../physics/orbit-tags'
import { hardwareImage, hardwareKind, hardwareLabel } from './hardware'
import { GroundMap } from './map'
import { pickRadius, selectedRadius } from './markers'
import { clamp, observerOnEarth, PickIndex, projected, world } from './spatial'

type Pointer = { x: number; y: number }
type Tap = Pointer & { time: number }
const distance = (a: Pointer, b: Pointer) => Math.hypot(a.x - b.x, a.y - b.y)
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, host: HTMLElement) => {
  const el = document.createElement(tag)
  el.className = cls
  host.append(el)
  return el
}

export class Display {
  private controller = new AbortController()
  private canvas: HTMLCanvasElement
  private backup: HTMLCanvasElement
  private globe?: Globe
  private map?: GroundMap
  private marker: HTMLDivElement
  private markerImage: HTMLImageElement
  private label: HTMLDivElement
  private observer: HTMLDivElement
  private tooltip: HTMLDivElement
  private hoverImage: HTMLImageElement
  private hoverName: HTMLElement
  private hoverType: HTMLElement
  private hoverEntry?: Entry
  private hoverRing: HTMLDivElement
  private hover?: Pointer
  private lastHover = 0
  private touches = new Map<number, Pointer>()
  private tap?: Tap
  private previousTap?: Tap
  private drag = false
  private lastMove = 0
  private pinch = 0
  private observerSize: ResizeObserver
  private layout = true
  private headerBottom = 0
  private closeUp = false
  private lastFrame = 0
  private raf = 0
  private idle?: number
  private stopped = false
  private degraded = false
  private pickIndex = new PickIndex()
  private indexValid = false
  private angle = 0
  private focus = new Vector3()
  private pixel = new Vector3()
  private location = new Vector3()
  private labelId = ''
  private lastMask?: Uint8Array
  private drawnSelection?: string
  private lastRatio = devicePixelRatio
  private watcher?: MutationObserver
  private lastPoint?: Pointer
  private selectedReady = false
  private metrics = { frames: 0 }
  constructor(
    private host: HTMLElement,
    private a: Atlas,
  ) {
    this.canvas = node('canvas', 'world', host)
    this.backup = node('canvas', 'world ground-map', host)
    this.backup.hidden = true
    this.marker = node('div', 'target', host)
    this.marker.hidden = true
    this.markerImage = node('img', 'target-art', this.marker)
    this.markerImage.alt = ''
    this.label = node('div', 'target-label', this.marker)
    this.observer = node('div', 'observer-pin', host)
    this.observer.hidden = true
    this.tooltip = node('div', 'hover-label', host)
    this.tooltip.hidden = true
    this.hoverImage = node('img', '', this.tooltip)
    this.hoverImage.alt = ''
    this.hoverName = node('strong', '', this.tooltip)
    this.hoverType = node('span', '', this.tooltip)
    this.hoverRing = node('div', 'hover-ring', host)
    this.hoverRing.hidden = true
    for (const el of [
      this.canvas,
      this.backup,
      this.marker,
      this.tooltip,
      this.hoverRing,
      this.observer,
    ])
      el.setAttribute('aria-hidden', 'true')
    this.a.invalidate = this.invalidate
    const signal = this.controller.signal
    const forceMap = new URLSearchParams(location.search).get('graphics') === 'map'
    try {
      const gl = forceMap
        ? null
        : this.canvas.getContext('webgl2', {
            alpha: false,
            // The atlas and orbit line shaders supply their own edge coverage.
            // Multisampling the entire drawing buffer is costly on integrated GPUs.
            antialias: false,
            powerPreference: 'high-performance',
          })
      if (!gl) throw Error('No WebGL 2')
      this.globe = new Globe(this.canvas, a, gl)
    } catch {
      this.fallback(false)
    }
    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault()
        this.fallback(true)
      },
      { signal },
    )
    this.canvas.addEventListener(
      'webglcontextrestored',
      () => {
        if (!this.globe) return
        this.map?.dispose()
        this.map = undefined
        this.backup.hidden = true
        this.canvas.hidden = false
        this.degraded = false
        this.layout = true
        this.a.setContext('globe')
        this.invalidate()
      },
      { signal },
    )
    this.observerSize = new ResizeObserver((entries) => {
      const rect = entries.find((entry) => entry.target === this.host)?.contentRect
      const { width, height } = this.a.rig.box
      if (
        rect &&
        this.lastFrame &&
        !document.hidden &&
        (Math.abs(width - rect.width) >= 0.5 || Math.abs(height - rect.height) >= 0.5)
      ) {
        // Some engines deliver the new CSS viewport here after animation
        // callbacks. Draw before paint so the previous buffer cannot stretch.
        this.layout = true
        clearTimeout(this.idle)
        cancelAnimationFrame(this.raf)
        const now = document.timeline.currentTime
        this.render(typeof now === 'number' ? now : performance.now())
      } else this.remeasure()
    })
    this.watchPanels()
    this.watcher = new MutationObserver((records) => {
      if (
        records.some((r) =>
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n instanceof Element &&
              n.matches('[data-leo-to-geo-panel],[data-leo-to-geo-deck],.ap-header,.hud'),
          ),
        )
      )
        this.watchPanels()
    })
    this.watcher.observe(document.getElementById('root') ?? document.body, {
      childList: true,
      subtree: true,
    })
    window.addEventListener('resize', this.remeasure, { signal })
    document.addEventListener('visibilitychange', this.visibility, { signal })
    host.addEventListener('pointerdown', this.down, { signal })
    host.addEventListener('pointermove', this.move, { signal })
    host.addEventListener('pointerup', this.up, { signal })
    host.addEventListener('pointercancel', this.up, { signal })
    host.addEventListener('lostpointercapture', this.up, { signal })
    host.addEventListener('pointerleave', this.clearHover, { signal })
    host.addEventListener('wheel', this.wheel, { passive: false, signal })
    host.addEventListener('keydown', this.key, { signal })
    this.invalidate()
  }
  private watchPanels() {
    this.observerSize.disconnect()
    this.observerSize.observe(this.host)
    for (const box of document.querySelectorAll(
      '[data-leo-to-geo-panel],[data-leo-to-geo-deck],.ap-header,.hud',
    ))
      this.observerSize.observe(box)
    this.remeasure()
  }
  private fallback(lost: boolean) {
    this.degraded = true
    this.layout = true
    this.canvas.hidden = true
    this.backup.hidden = false
    this.map ??= new GroundMap(this.backup, this.a)
    this.a.setContext(lost ? 'lost' : 'map')
    this.invalidate()
  }
  private visibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      clearTimeout(this.idle)
    } else {
      this.a.clock.restore()
      this.lastFrame = 0
      this.invalidate()
    }
  }
  private remeasure = () => {
    this.layout = true
    this.invalidate()
  }
  private measure() {
    this.layout = false
    const { width, height } = this.host.getBoundingClientRect()
    const panel = document.querySelector('[data-leo-to-geo-panel]')?.getBoundingClientRect()
    const deck = document.querySelector('[data-leo-to-geo-deck]')?.getBoundingClientRect()
    const bar = document.querySelector('.ap-header')?.getBoundingClientRect()
    const mobile = width <= 760
    const drawer = Boolean(panel && (!mobile || (width >= 560 && height <= 500)))
    const header = bar?.bottom ?? (mobile ? 52 : 58)
    this.headerBottom = header
    const deckY = deck?.top ?? height - (mobile ? 58 : 72)
    // On short phones the two rows of actions sit beside the source.
    // In landscape they flank the globe, leaving its full height available.
    const controls = height > 570 ? 120 : height >= width ? 100 : 0
    const bottom = panel && !drawer ? panel.top : deckY - (mobile && !drawer ? controls : 0)
    const right = drawer && panel ? panel.left - 7 : width
    const hud = document.querySelector('.hud')?.getBoundingClientRect()
    // The desktop HUD can shrink or disappear with a drawer open. Leave
    // space for the map's latitude labels outside the plotted rectangle.
    const left = mobile ? 0 : (hud?.right ?? 0) + (this.map ? 32 : 0)
    // The selected label extends 44px from its object, plus a 4px halo.
    this.label.style.maxWidth = mobile ? '' : `${Math.max(0, (right - left) / 2 - 48)}px`
    const controlsBottom = mobile && !drawer ? hud?.bottom || header : header
    const stations = panel && document.querySelector('.station-shortcuts')?.getBoundingClientRect()
    // A full-height phone sheet and landscape drawers can leave just the
    // fixed station switcher above the globe. Keep the marker clear of it.
    const stationEdge =
      stations && stations.right > left && (mobile || stations.left < (left + right) / 2)
        ? stations.bottom
        : header
    const top = Math.min(Math.max(controlsBottom, stationEdge), Math.max(header, bottom - 60))
    this.a.rig.fit({
      width: Math.max(1, width),
      height: Math.max(1, height),
      left,
      top,
      bottom,
      right,
      mobile,
    })
  }
  invalidate = () => {
    if (!this.stopped && !this.raf && !document.hidden) {
      clearTimeout(this.idle)
      this.raf = requestAnimationFrame(this.render)
    }
  }
  private render = (now: number) => {
    this.raf = 0
    if (this.stopped || document.hidden) return
    // A modal workspace covers the entire surface. The shared clock keeps
    // its anchor, while the GPU and picking loop rest until the next reveal.
    if (this.a.s.workspace && this.a.s.manifest && !this.a.s.busy && !this.a.s.computing) {
      this.lastFrame = 0
      return
    }
    const a = this.a,
      rig = a.rig
    if (this.layout || this.lastRatio !== devicePixelRatio) {
      this.measure()
      this.lastRatio = devicePixelRatio
    }
    const dt = this.lastFrame ? now - this.lastFrame : 0
    this.lastFrame = now
    a.tick(now)
    this.angle = gmst(a.t)
    const { s, sample } = a
    if (sample) {
      world(fixed(sample.position, a.t), this.focus)
      if (a.reveal) {
        rig.reveal(this.focus, s.following || s.outside)
        a.reveal = false
      }
    }
    rig.update(
      now,
      this.angle,
      s.prefs.frame === 'inertial',
      sample && s.following ? this.focus : null,
      this.touches.size > 0,
    )
    // Bright terrain at high zoom and transfer orbits crossing behind the
    // controls both need a shaded edge for the labels to remain legible.
    const closeUp =
      !this.map &&
      (rig.state.zoom > 1.28 ||
        (s.manifest?.catalog !== undefined && s.filters.scope === 'all' && rig.state.zoom > 0.16))
    if (closeUp !== this.closeUp) {
      this.closeUp = closeUp
      this.host.classList.toggle('close-up', closeUp)
    }
    this.indexValid = false
    let textured = false
    if (this.map) textured = this.map.draw(this.angle)
    else if (this.globe) {
      try {
        textured = this.globe.draw(this.angle, now, dt)
      } catch {
        this.fallback(false)
        a.notice('The 3D renderer stopped. Switched to ground map.')
      }
    }
    this.overlays()
    if (this.hover && (now - this.lastHover > 50 || !a.clock.rate)) this.showHover(now)
    // When manual motion clips the ring, keep the center at its true projected
    // location. Let Reveal recenter it without changing the clock or following.
    const p = this.lastPoint
    const clipped =
      !p ||
      p.x < rig.box.left + selectedRadius ||
      p.x > rig.box.right - selectedRadius ||
      p.y < this.headerBottom + selectedRadius ||
      p.y > rig.box.bottom - selectedRadius
    a.markOutside(
      Boolean(clipped && sample && !rig.moving && !a.scrubbing && !this.touches.size && !this.map),
    )
    a.rendered(textured)
    if (s.members.mask !== this.lastMask) {
      this.lastMask = s.members.mask
      performance.clearMarks('leo-to-geo.filter.draw')
      performance.mark('leo-to-geo.filter.draw')
    }
    if (this.drawnSelection !== s.selected?.id) {
      this.drawnSelection = s.selected?.id
      this.selectedReady = false
      performance.clearMarks('leo-to-geo.selection.draw')
      performance.mark('leo-to-geo.selection.draw')
    }
    if (!this.selectedReady && this.lastPoint) {
      performance.clearMarks('leo-to-geo.selection.visible')
      performance.mark('leo-to-geo.selection.visible')
      this.selectedReady = true
    }
    this.metrics.frames++
    if (
      a.clock.rate ||
      rig.moving ||
      this.touches.size ||
      a.scrubbing ||
      (!textured && !this.degraded)
    ) {
      this.invalidate()
    } else {
      this.idle = window.setTimeout(this.invalidate, 1000)
    }
  }
  private overlays() {
    const { rig, s, sample } = this.a
    const { box } = rig
    const selected = s.selected
    this.lastPoint = undefined
    const mask = Boolean(s.observer && s.panel === 'ground' && !this.map)
    this.observer.hidden = true
    if (
      mask &&
      s.observer &&
      projected(world(surface({ ...s.observer, height: 0.6 }), this.location), rig.view, this.pixel)
    ) {
      this.observer.hidden = false
      this.observer.style.transform = `translate(${this.pixel.x}px,${this.pixel.y}px)`
    }
    const observerX = this.pixel.x
    const observerY = this.pixel.y
    if (!selected || !sample || (!this.map && !projected(this.focus, rig.view, this.pixel))) {
      this.observer.classList.remove('overlap')
      this.marker.hidden = true
      return
    }
    const { x, y } = this.map ? this.map.position(sample) : this.pixel
    if (x < 0 || x > box.right || y < this.headerBottom || y > box.bottom) {
      this.observer.classList.remove('overlap')
      this.marker.hidden = true
      return
    }
    this.lastPoint = { x, y }
    this.observer.classList.toggle(
      'overlap',
      !this.observer.hidden && Math.hypot(x - observerX, y - observerY) < selectedRadius + 7,
    )
    const labelId = selected.id + selected.name + selected.category
    if (this.labelId !== labelId) {
      this.labelId = labelId
      const kind = hardwareKind(selected)
      this.markerImage.src = hardwareImage(kind)
      this.markerImage.dataset.kind = kind
      const station = kind === 'station' ? stationById.get(selected.id) : undefined
      this.label.replaceChildren()
      node('strong', '', this.label).textContent = station?.name ?? selected.name
      node('span', '', this.label).textContent = selected.id
    }
    this.marker.hidden = false
    this.marker.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`
    this.label.hidden = !s.prefs.labels || box.bottom - box.top < 135
    if (!this.label.hidden) {
      // Align just the lettering to physical pixels. Preserve the subpixel SGP4 marker.
      const r = this.lastRatio
      this.label.style.transform = `translate3d(${(Math.round(x * r) / r - x).toFixed(2)}px,${(Math.round(y * r) / r - y).toFixed(2)}px,0)`
    }
    const labelRoom = box.mobile ? 149 : Math.min(181, (box.right - box.left) / 2)
    this.marker.classList.toggle('left', x > box.right - labelRoom)
    this.marker.classList.toggle('below', y < box.top + 62 && y < box.bottom - 62)
  }
  private buildIndex() {
    const { rig, pair, t, s } = this.a
    if (!pair || this.indexValid || this.map) return
    this.pickIndex.rebuild(rig.view, pair, t, this.angle, s.members)
    this.indexValid = true
  }
  private pick(x: number, y: number, radius: number) {
    if (!this.a.pair) return []
    this.buildIndex()
    return this.map ? this.map.near(x, y, radius) : this.pickIndex.near(x, y, radius)
  }
  private hitRadius(touch: boolean) {
    const minimum = touch ? pickRadius.touch : pickRadius.mouse
    const span = this.map ? 0 : (this.globe?.markerSpan ?? 0)
    return Math.max(minimum, span / 2 + (touch ? 6 : 1))
  }
  private clearHover = () => {
    this.hover = undefined
    this.tooltip.hidden = this.hoverRing.hidden = true
    this.host.classList.remove('over-object')
  }
  private showHover(now: number) {
    this.lastHover = now
    const cursor = this.hover
    if (!cursor) return
    if (this.a.s.locating) return this.clearHover()
    const target = this.lastPoint
    const hit =
      target && distance(target, cursor) <= selectedRadius
        ? { ...target, index: this.a.selectedIndex }
        : this.pick(cursor.x, cursor.y, this.hitRadius(false))[0]
    if (!hit) return this.clearHover()
    this.host.classList.add('over-object')
    this.hoverRing.hidden = hit.index === this.a.selectedIndex
    this.hoverRing.style.transform = `translate(${hit.x}px,${hit.y}px)`
    const radius = Math.max(10, this.hitRadius(false) - 2)
    this.hoverRing.style.setProperty('--ring', `${2 * radius + 4}px`)
    this.tooltip.hidden = this.hoverRing.hidden && !this.label.hidden
    if (this.tooltip.hidden) return
    const { top, left, right } = this.a.rig.box
    const entry = this.a.s.entries[hit.index]
    const kind = hardwareKind(entry)
    if (this.hoverImage.dataset.kind !== kind) {
      this.hoverImage.dataset.kind = kind
      this.hoverImage.src = hardwareImage(kind)
    }
    if (this.hoverEntry !== entry) {
      this.hoverEntry = entry
      this.hoverType.textContent = [hardwareLabel(kind), ...orbitTags(entry).slice(0, 2)].join(' · ')
    }
    if (this.hoverName.textContent !== entry.name) this.hoverName.textContent = entry.name
    const y = hit.y < top + radius + 70 ? hit.y + radius + 4 : hit.y - radius - 68
    const x = hit.x + radius + 246 > right ? hit.x - radius - 240 : hit.x + radius + 6
    this.tooltip.style.transform = `translate(${clamp(x, left + 6, right - 240)}px,${y}px)`
  }
  private choose(x: number, y: number, touch = false) {
    if (this.a.s.locating) {
      const { rig } = this.a
      const place = this.map
        ? this.map.observe(x, y)
        : observerOnEarth(rig.camera.position, rig.ray(x, y))
      if (place) this.a.acceptPoint(place)
      else this.a.notice('Choose a point on the Earth’s surface.')
      return
    }
    if (this.lastPoint && distance(this.lastPoint, { x, y }) <= selectedRadius) {
      this.a.open('inspect')
      return
    }
    const hits = this.pick(x, y, this.hitRadius(touch))
    if (hits.length) {
      const threshold = hits[0].distance + (touch ? 5 : 2)
      this.a.candidates(hits.filter((h) => h.distance <= threshold).map((i) => i.index))
    } else if (this.a.s.panel && !touch) this.a.close()
  }
  private down = (e: PointerEvent) => {
    if (e.button !== 0) return
    this.host.setPointerCapture(e.pointerId)
    this.a.interrupt(false)
    this.clearHover()
    const p = { x: e.clientX, y: e.clientY }
    this.touches.set(e.pointerId, p)
    this.lastMove = e.timeStamp
    this.tap = { ...p, time: e.timeStamp }
    this.drag = this.touches.size > 1
    if (this.drag) {
      const [a, b] = this.touches.values()
      this.pinch = distance(a, b)
    }
    this.host.classList.add('holding')
  }
  private move = (e: PointerEvent) => {
    const p = { x: e.clientX, y: e.clientY }
    const prev = this.touches.get(e.pointerId)
    if (!prev) {
      if (!this.touches.size && e.pointerType === 'mouse' && !this.a.s.locating) {
        this.hover = p
        this.invalidate()
      }
      return
    }
    this.touches.set(e.pointerId, p)
    if (!this.drag && this.tap && distance(this.tap, p) > 4) {
      this.drag = true
      this.a.interrupt()
    }
    if (!this.map && this.drag) {
      if (this.touches.size > 1) {
        const [a, b] = this.touches.values()
        const d = distance(a, b)
        if (this.pinch > 1 && d > 1) this.a.zoom(d / this.pinch)
        this.pinch = d
      } else {
        const dt = Math.max(6, e.timeStamp - this.lastMove)
        this.a.rig.drag(p.x - prev.x, p.y - prev.y, dt)
      }
      this.invalidate()
    }
    this.lastMove = e.timeStamp
  }
  private up = (e: PointerEvent) => {
    if (!this.touches.delete(e.pointerId)) return
    if (this.touches.size) return
    this.host.classList.remove('holding')
    if (e.type === 'pointerup' && !this.drag && this.tap) {
      const p = this.tap
      if (
        !this.map &&
        this.previousTap &&
        p.time - this.previousTap.time < 310 &&
        distance(this.previousTap, p) < 24
      ) {
        this.a.zoom(1.5)
        this.previousTap = undefined
      } else {
        this.choose(p.x, p.y, e.pointerType !== 'mouse')
        this.previousTap = p
      }
    } else if (e.timeStamp - this.lastMove > 65) this.a.rig.stop()
    this.drag = false
    this.tap = undefined
    this.invalidate()
  }
  private wheel = (e: WheelEvent) => {
    if (this.map) return
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1)
    this.a.zoom(Math.exp(-clamp(delta * (e.ctrlKey ? 0.009 : 0.0017), -0.45, 0.45)))
  }
  private key = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    const r = this.a.rig
    if (e.key === 'Enter') this.choose(this.map ? (r.box.left + r.box.right) / 2 : r.cx, r.cy, true)
    else if (this.map) return
    else if (e.key === '+' || e.key === '=') this.a.zoom(1.18)
    else if (e.key === '-') this.a.zoom(1 / 1.18)
    else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      this.a.interrupt()
      const n = 0.12 * Math.max(95, r.radius * 0.86) * (e.shiftKey ? 0.2 : 1)
      r.drag(
        e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0,
        e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0,
      )
    } else return
    e.preventDefault()
    this.invalidate()
  }
  stats(countVisible = false) {
    if (countVisible) this.buildIndex()
    return {
      ...this.globe?.stats,
      ...this.metrics,
      visible: countVisible && !this.map ? (this.a.pair ? this.pickIndex.visible : 0) : undefined,
      point: this.lastPoint,
      moving: this.layout || this.a.rig.moving,
      center: [this.a.rig.cx, this.a.rig.cy],
      radius: this.a.rig.radius,
    }
  }
  dispose() {
    this.stopped = true
    this.controller.abort()
    cancelAnimationFrame(this.raf)
    clearTimeout(this.idle)
    this.watcher?.disconnect()
    this.observerSize.disconnect()
    this.globe?.dispose()
    this.map?.dispose()
    this.host.replaceChildren()
  }
}

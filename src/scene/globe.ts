import { Scene, Vector3, WebGLRenderer } from 'three'
import type { Atlas } from '../core/atlas'
import type { Quality } from '../core/preferences'
import { fixed, sunAt } from '../physics'
import { Planet, stars } from './earth'
import { hardwareSlots } from './hardware'
import { markerStyle } from './markers'
import { world } from './spatial'
import { Track, Traffic } from './traffic'

export class Globe {
  markerSpan = 0
  private scene = new Scene()
  readonly renderer: WebGLRenderer
  private traffic = new Traffic(() => this.atlas.invalidate())
  private path = new Track()
  private trace = new Track(true)
  private stars = stars()
  private earth: Planet
  private light = new Vector3()
  private dpr = 0
  private w = 0
  private h = 0
  private quality?: Quality
  private auto = 1
  private lastAdapt = 0
  private samples = 0
  private slow = 0
  private fast = 0
  private refinedAt = 0
  private disposed = false
  constructor(
    readonly canvas: HTMLCanvasElement,
    private atlas: Atlas,
    gl: WebGL2RenderingContext,
  ) {
    this.renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false })
    this.renderer.setClearColor(0x05080d)
    this.earth = new Planet(() => atlas.invalidate(), atlas.notice)
    this.scene.add(
      this.earth.body,
      this.earth.rim,
      this.stars,
      this.traffic.points,
      this.path.line,
      this.trace.line,
    )
    if (gl.getExtension('KHR_parallel_shader_compile')) {
      void this.renderer
        .compileAsync(this.scene, atlas.rig.camera)
        .then(() => {
          if (!this.disposed) atlas.invalidate()
        })
        .catch(() => {})
    }
  }
  private resize() {
    const { width, height, mobile } = this.atlas.rig.box
    const quality = this.atlas.s.prefs.quality
    const cap = quality === 'battery' ? 1 : quality === 'quality' ? 2.5 : mobile ? 1.8 : 1.65
    const dpr = Math.max(
      0.65,
      Math.min(
        Math.sqrt(5e6 / width / height),
        Math.min(cap, window.devicePixelRatio) *
          (quality === 'auto' ? this.auto : quality === 'battery' ? 0.92 : 1),
      ),
    )
    if (width !== this.w || height !== this.h || this.dpr !== dpr || quality !== this.quality) {
      this.dpr = dpr
      this.w = width
      this.h = height
      this.quality = quality
      this.renderer.setDrawingBufferSize(width, height, dpr)
      this.stars.material.uniforms.ratio.value = dpr
    }
  }
  private adapt(now: number, dt: number) {
    if (this.quality !== 'auto' || dt <= 0 || dt > 250 || now < this.lastAdapt + 1200) return
    this.samples++
    const phone = this.atlas.rig.box.mobile
    if (dt > (phone ? 38 : 24)) this.slow++
    else if (dt < (phone ? 29 : 18.6)) this.fast++
    if (this.samples < 90) return
    const prev = this.auto
    if (this.slow / this.samples > 0.28) this.auto = Math.max(0.7, this.auto - 0.15)
    else if (this.fast / this.samples > 0.94) this.auto = Math.min(1, this.auto + 0.1)
    if (this.auto !== prev) this.lastAdapt = now
    this.samples = this.slow = this.fast = 0
  }
  draw(angle: number, now: number, dt: number) {
    this.resize()
    this.earth.uploadNext()
    const { t, rig, pair, s, analysis, sample, selectedIndex } = this.atlas
    const { layers } = s
    const { sun, uniforms } = this.earth
    sun.copy(world(fixed(sunAt(t), t), this.light).normalize())
    const simplified = this.quality === 'battery' || (this.quality === 'auto' && this.auto < 0.8)
    uniforms.cloudAmount.value = layers.clouds ? (simplified ? 0.7 : 0.94) : 0
    this.earth.rim.visible = layers.atmosphere && !simplified
    uniforms.atmosphere.value = layers.atmosphere ? (simplified ? 0.75 : 1) : 0
    this.stars.visible = layers.stars
    const style = markerStyle(rig.radius, rig.state.zoom, s)
    this.markerSpan = style.span
    this.traffic.set(pair, s.members, t, angle, this.dpr, selectedIndex, style, hardwareSlots(s.entries))
    this.path.set(Boolean(sample && layers.path), analysis.samples, t, angle, this.w, this.h)
    this.trace.set(Boolean(sample && layers.track), analysis.samples, t, angle, this.w, this.h)
    this.renderer.render(this.scene, rig.camera)
    if (this.earth.ready && this.quality !== 'battery') {
      if (!this.refinedAt) this.refinedAt = now + 260
      // Give an in-flight snapshot the full five-second entry budget. A slow
      // or unavailable source must not prevent eventual texture refinement.
      if (now >= this.refinedAt && ((pair && !s.busy) || now >= this.refinedAt + 5000))
        this.earth.refine()
    }
    this.adapt(now, dt)
    return this.earth.ready
  }
  get stats() {
    const { memory, render } = this.renderer.info
    return {
      draws: render.calls,
      submitted: this.traffic.points.visible ? this.atlas.s.entries.length : 0,
      geometries: memory.geometries,
      textures: memory.textures,
      dpr: this.dpr,
      auto: this.auto,
      textured: this.earth.ready,
    }
  }
  dispose() {
    this.disposed = true
    this.traffic.dispose()
    this.path.dispose()
    this.trace.dispose()
    this.earth.dispose()
    this.stars.geometry.dispose()
    this.stars.material.dispose()
    this.renderer.dispose()
  }
}

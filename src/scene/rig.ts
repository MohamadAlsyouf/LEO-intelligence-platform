import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import type { Camera } from '../core/preferences'
import { fixed, sunAt } from '../physics'
import { clamp, DEG, latitude, longitude, type Projection, wrap } from './spatial'

export type SafeBox = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  mobile: boolean
}
type Flight = { from: Camera; to: Camera; start: number; axis: Vector3; origin: Vector3; angle: number }
const direction = (lon: number, lat: number, target: Vector3) =>
  target.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
export function sunView(t: number, zoom = 1): Camera {
  const s = fixed(sunAt(t), t)
  return { lon: wrap(Math.atan2(s.y, s.x) + 61 * DEG), lat: 23 * DEG, zoom }
}
export class Rig {
  readonly camera = new PerspectiveCamera(31, 1, 0.001, 200)
  readonly matrix = new Matrix4()
  readonly state: Camera = { lon: 0, lat: 0, zoom: 1 }
  box: SafeBox = { left: 0, top: 0, right: 1, bottom: 1, width: 1, height: 1, mobile: false }
  cx = 0
  cy = 0
  radius = 1
  private flight?: Flight
  private along = new Vector3()
  private lastTime = 0
  private lastAngle?: number
  private vx = 0
  private vy = 0
  private baseRadius = 0
  private targetRadius = 0
  private targetX = 0
  private targetY = 0
  reduced = false
  private get fitting() {
    return (
      Math.abs(this.cx - this.targetX) +
        Math.abs(this.cy - this.targetY) +
        Math.abs(this.baseRadius - this.targetRadius) >
      0.1
    )
  }
  get moving() {
    return Boolean(this.flight || Math.abs(this.vx) + Math.abs(this.vy) > 0.00001 || this.fitting)
  }
  get view(): Projection {
    return {
      matrix: this.matrix,
      eye: this.camera.position,
      width: this.box.width,
      height: this.box.height,
    }
  }
  get snapshot() {
    return { ...this.state }
  }
  fit(box: SafeBox) {
    const resized = this.box.width !== box.width || this.box.height !== box.height
    this.box = box
    const { left, right, top, bottom, width, mobile } = box
    const w = Math.max(60, right - left),
      h = Math.max(60, bottom - top)
    this.targetRadius = mobile ? Math.min(w * 0.385, h * 0.39) : Math.min(w * 0.37, h * 0.367)
    // Keep the normal window center when possible. The outer LEO shell at
    // 2,000 km sits about 1.32 Earth radii from the center at overview zoom.
    const edge = this.targetRadius * 1.32
    const preferred = right === width ? width / 2 : clamp(width * 0.44, left + w * 0.4, left + w * 0.52)
    this.targetX = mobile ? left + w * 0.5 : clamp(preferred, left + edge, right - edge)
    this.targetY = top + h * 0.5
    // Interpolate panel changes in the same viewport. Old screen coordinates
    // can be completely outside a resized window or a rotated phone.
    if (!this.baseRadius || this.reduced || resized) {
      this.baseRadius = this.targetRadius
      this.cx = this.targetX
      this.cy = this.targetY
    }
  }
  go(to: Camera, immediate = false) {
    this.stop()
    this.lastAngle = undefined
    const target = { ...to, lon: wrap(to.lon), lat: clamp(to.lat, -1.567, 1.567) }
    if (immediate || this.reduced) Object.assign(this.state, target)
    else {
      const origin = direction(this.state.lon, this.state.lat, new Vector3())
      const dest = direction(target.lon, target.lat, new Vector3())
      const axis = origin.clone().cross(dest)
      const angle = Math.atan2(axis.length(), origin.dot(dest))
      if (axis.lengthSq() < 1e-16) axis.set(0, 1, 0).cross(origin)
      this.flight = {
        from: this.snapshot,
        to: target,
        start: performance.now(),
        origin,
        axis: axis.normalize(),
        angle,
      }
    }
  }
  home(t: number, scale: number, immediate = false) {
    this.go(sunView(t, scale), immediate)
  }
  reveal(p: Vector3, follow = false) {
    const dir = direction(this.state.lon, this.state.lat, new Vector3())
    const dot = dir.dot(p) / p.length()
    const subject = p.clone().normalize()
    // A limb reveal can clip the selection ring between two open panels.
    const center = follow || (!this.box.mobile && this.box.right - this.box.left < 256)
    if (!center && p.length() < 1.35 && dot < 0.54) {
      // Approach along the shortest great-circle arc and retain the
      // foreground geography when the spacecraft clears the limb.
      const tangent = dir.addScaledVector(subject, -dot)
      if (tangent.lengthSq() > 0.0001)
        subject.addScaledVector(tangent.normalize(), Math.tan(47 * DEG)).normalize()
    }
    const subjectLat = latitude(subject)
    const subjectLon = longitude(subject)
    if (center || dot < 0.54 || this.state.zoom > 1.1 || p.length() > 1.23) {
      // Fit high orbits too, so zooming to a GEO spacecraft cannot put the eye inside it.
      this.go({
        lon: subjectLon,
        lat: subjectLat,
        zoom: Math.min(follow ? 1.25 : 1.105, 1.3 / p.length()),
      })
    } else this.go({ ...this.state, zoom: Math.max(this.state.zoom, 1.085) })
  }
  stop() {
    this.flight = undefined
    this.vx = this.vy = 0
  }
  drag(dx: number, dy: number, dt = 0) {
    this.stop()
    const angle = 1 / Math.max(95, this.radius * 0.86)
    this.state.lon = wrap(this.state.lon - dx * angle)
    this.state.lat = clamp(this.state.lat + dy * angle, -1.567, 1.567)
    if (dt > 0 && !this.reduced) {
      this.vx = clamp((-dx * angle) / dt, -0.004, 0.004)
      this.vy = clamp((dy * angle) / dt, -0.004, 0.004)
    }
  }
  zoom(factor: number) {
    this.stop()
    this.state.zoom = clamp(this.state.zoom * factor, 0.025, 10)
  }
  update(now: number, angle: number, inertial: boolean, follow: Vector3 | null, dragging: boolean) {
    const dt = Math.min(64, Math.max(0, now - this.lastTime))
    this.lastTime = now
    const s = this.state
    if (this.flight) {
      const { start, from, to, origin, axis, angle: arc } = this.flight
      const f = this.reduced ? 1 : clamp((now - start) / 480, 0, 1)
      const k = f * f * (3 - 2 * f)
      this.along.copy(origin).applyAxisAngle(axis, arc * k)
      s.lat = clamp(latitude(this.along), -1.567, 1.567)
      s.lon = longitude(this.along)
      s.zoom = from.zoom + (to.zoom - from.zoom) * k
      if (f === 1) {
        Object.assign(s, to)
        this.flight = undefined
      }
    } else if (follow) {
      s.lon = longitude(follow)
      s.lat = clamp(latitude(follow), -1.567, 1.567)
    } else {
      if (inertial && this.lastAngle !== undefined) s.lon = wrap(s.lon + this.lastAngle - angle)
      if (!dragging && !this.reduced && Math.abs(this.vx) + Math.abs(this.vy) > 0.00001) {
        const decay = Math.exp(-dt / 145)
        s.lon = wrap(s.lon + this.vx * 145 * (1 - decay))
        s.lat = clamp(s.lat + this.vy * 145 * (1 - decay), -1.567, 1.567)
        this.vx *= decay
        this.vy *= decay
      }
    }
    this.lastAngle = angle
    const k = this.reduced ? 1 : 1 - Math.exp(-dt / 76)
    this.cx += (this.targetX - this.cx) * k
    this.cy += (this.targetY - this.cy) * k
    this.baseRadius += (this.targetRadius - this.baseRadius) * k
    // Finish the panel transition before recording Follow's effective zoom.
    // Otherwise the next frame can still change the radius after Follow stops.
    if (!this.fitting) {
      this.cx = this.targetX
      this.cy = this.targetY
      this.baseRadius = this.targetRadius
    }
    const { width: w, height: h } = this.box
    const camera = this.camera
    const f = (h * 0.5) / Math.tan((camera.fov * DEG) / 2)
    this.radius = Math.max(1, s.zoom * this.baseRadius)
    let d = Math.sqrt(1 + (f / this.radius) ** 2)
    if (follow && d < follow.length() + 0.125) {
      d = follow.length() + 0.125
      // Retain the actual projection when Follow ends or the user shares it.
      this.radius = f / Math.sqrt(d * d - 1)
      s.zoom = this.radius / this.baseRadius
    }
    camera.far = Math.max(200, d + 150)
    camera.near = Math.min(0.1, Math.max(0.001, (d - 1) * 0.08))
    camera.setViewOffset(w, h, w / 2 - this.cx, h / 2 - this.cy, w, h)
    direction(s.lon, s.lat, camera.position).multiplyScalar(d)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  }
  ray(x: number, y: number) {
    const { width, height } = this.box
    return new Vector3((x * 2) / width - 1, 1 - (y * 2) / height, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize()
  }
}

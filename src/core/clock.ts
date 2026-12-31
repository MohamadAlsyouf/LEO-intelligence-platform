// Wall time is only an input when entering Now or restoring an untouched live clock.
export class OrbitClock {
  private anchor: number
  private elapsed: number
  private resumeRate = 1
  get selectedRate() {
    return this.rate || this.resumeRate
  }
  rate = 1
  live = false
  orbit: { start: number; end: number; status: 'playing' | 'ended' } | null = null

  constructor(t: number, now = performance.now()) {
    this.anchor = t
    this.elapsed = now
  }

  at(now = performance.now()) {
    const t = this.anchor + Math.max(0, now - this.elapsed) * this.rate
    const bounded = Math.min(Date.UTC(2200, 0, 1), Math.max(Date.UTC(1957, 0, 1), t))
    if (t !== bounded) {
      this.set(bounded, 0, now)
      this.resumeRate = 1
      return bounded
    }
    if (this.orbit?.status === 'playing' && t >= this.orbit.end) {
      this.rate = 0
      this.anchor = this.orbit.end
      this.elapsed = now
      this.orbit.status = 'ended'
      this.resumeRate = 1
      return this.anchor
    }
    return t
  }

  reset(t: number, live: boolean, now = performance.now()) {
    this.set(t, 1, now)
    this.live = live
  }

  set(t: number, rate = 0, now = performance.now()) {
    if (!Number.isFinite(t) || !Number.isFinite(rate)) return
    this.anchor = t
    this.elapsed = now
    this.rate = Math.max(-600, Math.min(600, rate))
    if (this.rate) this.resumeRate = this.rate
    else if (this.orbit) this.resumeRate = 1
    this.live = false
    this.orbit = null
  }

  speed(rate: number, now = performance.now()) {
    this.set(this.at(now), rate, now)
  }

  // An automatic rate reduction may lengthen an orbit preview. Preserve its
  // exact simulated endpoint and Return to start action.
  limit(rate: number, now = performance.now()) {
    const t = this.at(now)
    if (!this.rate || Math.abs(rate) >= Math.abs(this.rate)) return
    const orbit = this.orbit
    this.set(t, rate, now)
    this.orbit = orbit
  }

  // A brush gesture pauses elapsed time without cancelling an orbit preview.
  hold(now = performance.now()) {
    this.anchor = this.at(now)
    this.elapsed = now
    const rate = this.rate
    this.rate = 0
    this.live = false
    return rate
  }

  release(rate: number, now = performance.now()) {
    this.elapsed = now
    this.rate = rate
  }

  toggle(now = performance.now()) {
    this.speed(this.rate === 0 ? this.resumeRate : 0, now)
  }

  playOrbit(minutes: number, now = performance.now()) {
    const start = this.at(now)
    this.set(start, (minutes * 60) / 90, now)
    this.orbit = { start, end: start + minutes * 60_000, status: 'playing' }
  }

  restore(wall = Date.now(), now = performance.now()) {
    if (this.live) this.reset(wall, true, now)
  }
}

// Only the drawing buffer changes. Projection, hit testing, the simulation
// clock and the number of objects are independent of this controller.
export class AutoResolution {
  scale = 1
  private sampleCount = 0
  private missed = 0
  private fast = 0
  private cleanWindows = 0
  private nextWindow = 1200

  frame(now: number, dt: number, mobile: boolean) {
    if (dt <= 0 || dt > 250 || now < this.nextWindow) return
    if (dt > (mobile ? 38 : 20)) this.missed++
    else if (dt < (mobile ? 29 : 18.6)) this.fast++
    if (++this.sampleCount < 90) return

    const previous = this.scale
    // A few late callbacks can be startup or scheduling noise. Sustained
    // pressure reduces fill cost. Recovery needs two consecutive clean windows
    // to avoid paying for a canvas resize every time a view gets briefly easier.
    if (this.missed >= 6) {
      this.scale = this.missed >= 27 || previous < 1 ? 0.7 : 0.85
      this.cleanWindows = 0
    } else if (previous < 1 && this.fast >= 86 && this.missed <= 1) {
      if (++this.cleanWindows >= 2) {
        this.scale = previous === 0.7 ? 0.85 : 1
        this.cleanWindows = 0
      }
    } else {
      this.cleanWindows = 0
    }
    if (this.scale !== previous) this.nextWindow = now + 1200
    this.sampleCount = this.missed = this.fast = 0
  }
}

import { trajectory, type SatRec } from '../physics'
import type { Entry, Observer, Pass, Sample } from '../shared'
import { DAY, SPAN } from './policy'

export type Request =
  | { type: 'select'; generation: number; entry: Entry }
  | { type: 'track'; generation: number; start: number; end: number }
  | { type: 'eclipses'; generation: number; start: number; end: number }
  | { type: 'passes'; generation: number; start: number; observer: Observer; threshold: number }

export type Answer = {
  generation: number
  error?: string
} & (
  | { type: 'track'; samples: Sample[] }
  | { type: 'eclipses'; intervals: [number, number][] }
  | { type: 'passes'; passes: Pass[]; incomplete: boolean }
  | { type: 'error' }
)
type Job = Exclude<Request, { type: 'select' }>
export class Analysis {
  private worker?: Worker
  private generation = 0
  private pending = new Map<string, Job>()
  private active?: Job
  private center = Number.NaN
  private horizon?: [number, number]
  private entry?: Entry
  private sat?: SatRec
  samples: Sample[] = []
  intervals: [number, number][] = []
  passes: Pass[] | null = null
  incomplete = false
  error = ''
  constructor(private invalidate: () => void) {}
  select(entry?: Entry, sat?: SatRec) {
    this.generation++
    this.worker?.terminate()
    this.worker = undefined
    this.pending.clear()
    this.active = undefined
    this.entry = entry
    this.sat = sat
    this.center = Number.NaN
    this.samples = []
    this.intervals = []
    this.passes = null
    this.incomplete = false
    this.error = ''
    if (!entry || !sat) return
    this.worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.generation !== this.generation) return
      this.active = undefined
      if (!this.pending.has(data.type)) {
        if (data.type === 'track') this.samples = data.samples
        if (data.type === 'eclipses') this.intervals = data.intervals
        if (data.type === 'passes' && !this.error) {
          this.passes = data.passes
          this.incomplete = data.incomplete
        }
        if (data.type === 'error') this.error = data.error || 'Analysis unavailable.'
        this.invalidate()
      }
      this.dispatch()
    }
    this.worker.onerror = () => {
      this.error = 'The analysis worker is unavailable.'
      this.invalidate()
    }
    this.worker.postMessage({ type: 'select', generation: this.generation, entry } satisfies Request)
    if (this.horizon) this.eclipseWindow(...this.horizon)
  }
  private request(job: Job) {
    this.pending.set(job.type, job)
    this.dispatch()
  }
  private dispatch() {
    if (!this.worker || this.active) return
    const next = this.pending.get('track') ?? this.pending.values().next().value
    if (!next) return
    this.pending.delete(next.type)
    this.active = next
    this.worker.postMessage(next)
  }
  update(t: number, scrubbing: boolean) {
    if (!this.sat || !this.entry) return
    const period = this.entry.period * 60000
    if (Math.abs(this.center - t) < period * 0.12) return
    // Quantization holds the time axis steady while the orange cursor moves.
    this.center = Math.round(t / (period * 0.125)) * period * 0.125
    const start = Math.max(this.center - 0.5 * period, this.entry.epoch - SPAN)
    const end = Math.min(this.center + 0.5 * period, this.entry.epoch + SPAN)
    if (!this.samples.length || t < this.samples[0].t || t > (this.samples.at(-1)?.t ?? 0)) {
      this.samples = trajectory(this.sat, start, end, scrubbing ? 36 : 72)
    }
    this.request({ type: 'track', generation: this.generation, start, end })
  }
  eclipseWindow = (start: number, end: number) => {
    this.horizon = [start, end]
    if (!this.entry) return
    start = Math.max(this.entry.epoch - SPAN, start)
    end = Math.min(this.entry.epoch + SPAN, end)
    if (end > start) this.request({ type: 'eclipses', generation: this.generation, start, end })
  }
  predict(start: number, observer: Observer, threshold: number) {
    this.passes = null
    this.incomplete = false
    this.pending.delete('passes')
    this.error = ''
    if (!this.entry || start < this.entry.epoch - SPAN || start + DAY > this.entry.epoch + SPAN) {
      this.error = 'The prediction window extends outside the 14-day model limit.'
      return
    }
    this.request({ type: 'passes', generation: this.generation, start, observer, threshold })
  }
  get depth() {
    return this.pending.size + Number(Boolean(this.active))
  }
  dispose() {
    this.select()
  }
}

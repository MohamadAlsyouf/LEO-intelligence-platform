import type { CatalogListing, Entry, Manifest } from '../shared'
import type { CatalogIndex } from './catalog-index'
import workerUrl from './population.worker.ts?worker&url'
import {
  current,
  inside,
  largeCatalog,
  pairInterval,
  type Pair,
  type Source,
  type WorkerReply,
  type WorkerRequest,
} from './buffers'

type Result = [Manifest, string[]] | string
let next = 0
export class Population {
  readonly catalog = ++next
  seek = 0
  readonly entries: Entry[] = []
  directory: CatalogListing[] = []
  readonly indices = new Map<string, number>()
  index?: CatalogIndex
  worker!: Worker
  private pair: Pair | null = null
  private neighbor: Pair | null = null
  private unseenNeighbor = false
  private request: 'playing' | 'paused' | null = null
  private direction = 0
  private forecastRate = 0
  private sentAt = 0
  private ready = false
  private interval = pairInterval(0)
  private latePairs = 0
  private catchUpBudget = 0
  received = 0
  lastCompute = 0
  lastLatency = 0
  dropped = 0
  onPair = () => {}
  // When a public load overlaps demo startup, the worker may finish first.
  // Only hold its result. Entries and directory batches are still consumed
  // incrementally, and propagation waits for the controller to take over.
  private held?: Result
  private report: (result: Result) => void = (result) => {
    this.held = result
  }
  listen(commit: (m: Manifest, issues: string[]) => void, fail: (msg: string) => void) {
    this.report = (result) => (typeof result === 'string' ? fail(result) : commit(...result))
    const result = this.held
    this.held = undefined
    if (result !== undefined) this.report(result)
  }
  constructor(source: Source) {
    this.startWorker(source, false)
  }
  private startWorker(source: Source, retry: boolean) {
    const directory: CatalogListing[] = []
    // An edge or browser can have cached an HTML fallback at the hashed URL.
    // Retry once with a fresh cache key before any data has been accepted.
    const url = retry ? `${workerUrl}${workerUrl.includes('?') ? '&' : '?'}retry=${Date.now()}` : workerUrl
    this.worker = new Worker(url, { type: 'module' })
    this.worker.onerror = (event) => {
      if (!retry && !this.ready && !this.entries.length) {
        event.preventDefault()
        this.worker.terminate()
        this.startWorker(source, true)
        return
      }
      this.report('The orbit calculator could not run.')
    }
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.catalog !== this.catalog) return
      switch (data.type) {
        case 'error':
          this.report(data.message)
          break
        case 'entries':
          for (const entry of data.entries) {
            this.indices.set(entry.id, this.entries.length)
            this.entries.push(entry)
          }
          break
        case 'listings':
          if (!this.ready) directory.push(...data.listings)
          break
        case 'ready': {
          const coverage = data.manifest.catalog
          const expected = coverage ? coverage.unplaced + coverage.decayed + coverage.other : 0
          if (data.index.byName.length !== this.entries.length || directory.length !== expected) {
            this.report('Catalog index is incomplete. Load the source again.')
            return
          }
          this.index = data.index
          this.directory = directory
          this.interval = pairInterval(this.entries.length)
          this.ready = true
          this.report([data.manifest, data.issues])
          break
        }
        case 'pair':
          if (!current(data, this)) {
            this.dropped++
            this.release(data)
            return
          }
          // The playback budget includes worker scheduling and message delivery.
          // Only count replies for the active seek and catalog generation.
          this.received++
          this.lastCompute = data.ms
          this.lastLatency = performance.now() - this.sentAt
          // A paused seek has no playback deadline. Its interval remains
          // usable, but a missed edge is not evidence of a slow worker.
          this.unseenNeighbor = this.request === 'playing'
          this.request = null
          this.release(this.neighbor)
          this.neighbor = data
          this.onPair()
          break
      }
    }
    this.post({ type: 'load', catalog: this.catalog, source })
  }
  private post(message: WorkerRequest, transfer: Transferable[] = []) {
    this.worker.postMessage(message, transfer)
  }
  private release(pair: Pair | null) {
    if (!pair) return
    for (const data of [pair.a, pair.b]) this.post({ type: 'release', data }, [data.buffer])
  }
  get depth() {
    return Number(this.request !== null)
  }
  cancel() {
    this.direction = 0
    this.forecastRate = 0
    this.latePairs = 0
    this.request = null
    this.unseenNeighbor = false
    this.seek++
    this.post({ type: 'cancel', seek: this.seek })
  }
  // Invalidate the old prefetch before it can replace a useful previous
  // interval. A frozen request can point away from either playback direction
  // at a grid edge. Replace unfinished ones with a full interval on resume.
  setDirection(rate: number) {
    // A shifted interval is only useful if the clock keeps its original rate.
    if (this.forecastRate && rate !== this.forecastRate) this.cancel()
    if (!rate) {
      this.latePairs = 0
      return
    }
    const sign = Math.sign(rate)
    if (this.request === 'paused' || (this.direction && sign !== this.direction)) this.cancel()
    this.direction = sign
  }
  private advance(start: number, rate: number) {
    this.request = rate ? 'playing' : 'paused'
    this.sentAt = performance.now()
    this.post({
      type: 'advance',
      catalog: this.catalog,
      seek: this.seek,
      start,
      end: start + this.interval,
      reverse: rate < 0,
    })
  }
  // Only for an incoming, not-yet-displayed catalog. A pair arriving at
  // its inclusive end is already too late for the next paint. Reserve one
  // second of live playback and rebase late replies on the new wall time.
  prepareLive(t: number) {
    if (!this.ready) return false
    if (inside(this.neighbor, t) && this.neighbor.end - t >= 1000) return true
    if (this.request === null) this.advance(Math.floor(t), 1)
    return false
  }
  // Never extrapolate. Hold at most one current and one adjacent pair, with
  // a single request in flight. On reversal the previous pair is reusable.
  at(t: number, rate: number) {
    if (!this.ready) return null
    this.setDirection(rate)
    // A short seek can re-enter the displayed pair before a forecast
    // arrives. Use the incoming pair as soon as it extends coverage, so
    // the worker can keep reusing its far endpoint.
    if (
      inside(this.neighbor, t) &&
      (!inside(this.pair, t) ||
        (this.unseenNeighbor && this.forecastRate * (this.neighbor.start - this.pair.start) > 0))
    ) {
      const previous = this.pair
      this.pair = this.neighbor
      this.neighbor = previous
      this.unseenNeighbor = false
    }
    // Keep a covering interval while waiting for an early forecast.
    // Never extrapolate backward from it or repeat the same request.
    if (
      this.forecastRate &&
      this.unseenNeighbor &&
      this.neighbor &&
      (rate < 0 ? t > this.neighbor.end : t < this.neighbor.start)
    )
      return inside(this.pair, t) ? this.pair : null
    if (!this.request) this.forecastRate = 0
    if (inside(this.pair, t)) {
      this.latePairs = 0
      const desired = rate < 0 ? this.pair.start - this.interval : this.pair.end
      if (rate && this.request === null && this.neighbor?.start !== desired) this.advance(desired, rate)
      return this.pair
    }
    if (this.request === null) {
      // A previously displayed pair kept for reverse playback is not a late
      // reply. A canceled prefetch or a change of direction isn't one either.
      const reverse = rate < 0
      const edge = reverse ? this.neighbor?.start : this.neighbor?.end
      const past = edge === undefined ? 0 : reverse ? edge - t : t - edge
      if (rate && this.unseenNeighbor && past > 0) this.latePairs++
      // UTC grid alignment can waste nearly the entire interval after a seek.
      // Retain a reusable boundary if at least half the interval is left.
      // Otherwise start a full interval at the current clock reading.
      const span = this.interval
      let start = reverse ? Math.ceil(t) - span : Math.floor(t)
      this.catchUpBudget = 0
      if (!rate) start = Math.floor(t / span) * span
      else if (this.unseenNeighbor && edge !== undefined && past > 0 && past <= span / 2) {
        start = reverse ? edge - span : edge
        this.catchUpBudget = span - past
      } else if (!this.unseenNeighbor && largeCatalog(this.entries.length)) {
        // A seek needs two endpoints and a third for the next interval.
        // At 60× or 120× that may exceed the budget. Lead only if the
        // last work plus margin costs over a quarter of the interval.
        const lead = Math.floor(Math.min(200, 1.25 * this.lastCompute) * Math.abs(rate))
        if (lead > span / 4) {
          start += reverse ? -lead : lead
          this.forecastRate = rate
        }
      }
      this.advance(start, rate)
    }
    return null
  }
  // A slow worker can miss every 33 ms interval at 600×. After two expired
  // deliveries, keep the signed direction and allow headroom for the next pair.
  sustainableRate(rate: number) {
    if (this.latePairs < 2 || Math.abs(rate) <= 1) return rate
    // A cold two-endpoint calculation can delay the next, cheaper adjacent
    // request. Allow one more only when its last timing fits with 25% margin.
    if (this.latePairs === 2 && 1.25 * this.lastLatency * Math.abs(rate) < this.catchUpBudget)
      return rate
    this.latePairs = 0
    const ceiling = this.interval / Math.max(1, 1.6 * this.lastLatency)
    const next = [120, 60, 10].find((r) => r < Math.abs(rate) && r <= ceiling) ?? 1
    return Math.sign(rate) * next
  }
  dispose() {
    this.worker.onmessage = null
    this.worker.onerror = null
    this.worker.terminate()
    this.held = undefined
    this.neighbor = null
    this.pair = null
    this.indices.clear()
    this.index = undefined
  }
}

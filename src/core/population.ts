import type { Entry, Manifest } from '../shared'
import type { CatalogIndex } from './catalog-index'
import {
  current,
  inside,
  INTERVAL,
  type Pair,
  type Source,
  type WorkerReply,
  type WorkerRequest,
} from './buffers'

let next = 0
export class Population {
  readonly catalog = ++next
  seek = 0
  readonly entries: Entry[] = []
  readonly indices = new Map<string, number>()
  index?: CatalogIndex
  readonly worker = new Worker(new URL('./population.worker.ts', import.meta.url), { type: 'module' })
  private pair: Pair | null = null
  private neighbor: Pair | null = null
  private unseenNeighbor = false
  private request: number | null = null
  private direction = 0
  private sentAt = 0
  private ready = false
  private latePairs = 0
  private catchUpBudget = 0
  received = 0
  lastCompute = 0
  lastLatency = 0
  dropped = 0
  onPair = () => {}
  constructor(
    source: Source,
    commit: (m: Manifest, issues: string[]) => void,
    fail: (msg: string) => void,
  ) {
    this.worker.onerror = () => fail('The catalog worker stopped. Reopen the data menu to try again.')
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.catalog !== this.catalog) return
      switch (data.type) {
        case 'error':
          fail(data.message)
          break
        case 'entries':
          for (const entry of data.entries) {
            this.indices.set(entry.id, this.entries.length)
            this.entries.push(entry)
          }
          break
        case 'ready':
          if (data.index.byName.length !== this.entries.length) {
            fail('Catalog index is incomplete. Load the source again.')
            return
          }
          this.index = data.index
          this.ready = true
          commit(data.manifest, data.issues)
          break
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
          this.request = null
          this.release(this.neighbor)
          this.neighbor = data
          this.unseenNeighbor = true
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
    this.latePairs = 0
    this.request = null
    this.unseenNeighbor = false
    this.seek++
    this.post({ type: 'cancel', seek: this.seek })
  }
  // Invalidate the old prefetch before it can replace a useful previous
  // interval. A pause keeps that history until playback actually resumes.
  setDirection(rate: number) {
    if (!rate) return
    const sign = Math.sign(rate)
    if (this.direction && sign !== this.direction) this.cancel()
    this.direction = sign
  }
  private advance(start: number, reverse: boolean) {
    this.request = start
    this.sentAt = performance.now()
    this.post({
      type: 'advance',
      catalog: this.catalog,
      seek: this.seek,
      start,
      end: start + INTERVAL,
      reverse,
    })
  }
  // Never extrapolate. Hold at most one current and one adjacent pair, with
  // a single request in flight. On reversal the previous pair is reusable.
  at(t: number, rate: number) {
    if (!this.ready) return null
    this.setDirection(rate)
    if (!inside(this.pair, t) && inside(this.neighbor, t)) {
      const previous = this.pair
      this.pair = this.neighbor
      this.neighbor = previous
      this.unseenNeighbor = false
    }
    if (inside(this.pair, t)) {
      this.latePairs = 0
      const desired = rate < 0 ? this.pair.start - INTERVAL : this.pair.end
      if (rate && this.request === null && this.neighbor?.start !== desired)
        this.advance(desired, rate < 0)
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
      let start = reverse ? Math.ceil(t) - INTERVAL : Math.floor(t)
      this.catchUpBudget = 0
      if (!rate) start = Math.floor(t / INTERVAL) * INTERVAL
      else if (this.unseenNeighbor && edge !== undefined && past > 0 && past <= INTERVAL / 2) {
        start = reverse ? edge - INTERVAL : edge
        this.catchUpBudget = INTERVAL - past
      }
      this.advance(start, reverse)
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
    const ceiling = INTERVAL / Math.max(1, 1.6 * this.lastLatency)
    const next = [120, 60, 10].find((r) => r < Math.abs(rate) && r <= ceiling) ?? 1
    return Math.sign(rate) * next
  }
  dispose() {
    this.worker.terminate()
    this.neighbor = null
    this.pair = null
    this.indices.clear()
    this.index = undefined
  }
}

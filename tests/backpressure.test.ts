import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkerReply, WorkerRequest } from '../src/core/buffers'
import { Population } from '../src/core/population'
import { OrbitClock } from '../src/core/clock'
import { catalogIndex } from '../src/core/catalog-index'
import { meanOrbit } from '../src/physics'
import { generated, DEMO_UTC } from '../src/core/generate'

// Emulate a device whose job takes longer than a 20 simulated second interval.
// The real worker contract and scheduler are exercised without relying on CPU load.
class SlowWorker {
  queue: WorkerRequest[] = []
  onmessage?: (e: { data: WorkerReply }) => void
  postMessage(m: WorkerRequest) {
    this.queue.push(m)
  }
  send(data: WorkerReply) {
    this.onmessage?.({ data })
  }
  take() {
    const jobs = this.queue.filter((q) => q.type === 'advance')
    this.queue = []
    expect(jobs).toHaveLength(1)
    return jobs[0]
  }
  reply(job: Extract<WorkerRequest, { type: 'advance' }>, ms = 75) {
    this.send({ ...job, type: 'pair', a: new Float32Array(6), b: new Float32Array(6), ms })
  }
  terminate() {}
}
function open(size = 1) {
  vi.stubGlobal('Worker', SlowWorker)
  const p = new Population({ kind: 'demo' })
  p.listen(
    () => {},
    () => {
      throw Error('Unexpected worker error')
    },
  )
  const w = p.worker as unknown as SlowWorker
  const { records, manifest } = generated(1)
  // Scheduler timing depends only on the accepted row count. Reuse one
  // fixture for the synthetic worker's sizing test.
  const entry = { ...records[0], ...meanOrbit(records[0]) }
  const entries = Array.from({ length: size }, () => entry)
  w.send({ type: 'entries', catalog: p.catalog, entries })
  w.send({ type: 'ready', catalog: p.catalog, manifest, issues: [], index: catalogIndex(entries) })
  return { p, w }
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('worker backpressure', () => {
  it.each(['ready', 'error', 'discard'])('holds an early %s until activation or disposal', (result) => {
    vi.stubGlobal('Worker', SlowWorker)
    const commit = vi.fn()
    const fail = vi.fn()
    const p = new Population({ kind: 'demo' })
    const w = p.worker as unknown as SlowWorker
    const { manifest, records } = generated(1)
    const entries = records.map((r) => ({ ...r, ...meanOrbit(r) }))
    const catalog = p.catalog
    w.send({ type: 'entries', catalog, entries })
    if (result === 'error') w.send({ type: 'error', catalog, message: 'Stored copy missing' })
    else w.send({ type: 'ready', catalog, manifest, issues: ['test'], index: catalogIndex(entries) })
    expect(w.queue.map((x) => x.type)).toEqual(['load'])
    if (result === 'discard') p.dispose()
    p.listen(commit, fail)
    expect(commit).toHaveBeenCalledTimes(result === 'ready' ? 1 : 0)
    expect(fail).toHaveBeenCalledTimes(result === 'error' ? 1 : 0)
    if (result === 'ready') expect(commit).toHaveBeenCalledWith(manifest, ['test'])
    if (result === 'error') expect(fail).toHaveBeenCalledWith('Stored copy missing')
    if (result !== 'discard') p.dispose()
  })
  it.each([0, 1, 999])('replaces a live interval with just %i ms remaining', (remaining) => {
    const { p, w } = open()
    expect(p.prepareLive(DEMO_UTC)).toBe(false)
    const first = w.take()
    w.reply(first)
    const now = first.end - remaining
    expect(p.prepareLive(now)).toBe(false)
    expect(p.prepareLive(now)).toBe(false)
    const replacement = w.take()
    expect(replacement.start).toBe(now)
    w.reply(replacement)
    expect(p.prepareLive(now + 100)).toBe(true)
    expect(p.at(now + 116, 1)?.start).toBe(now)
    p.dispose()
  })
  it('keeps the initial pair when it has a full second available for the handoff', () => {
    const { p, w } = open()
    expect(p.prepareLive(DEMO_UTC)).toBe(false)
    const first = w.take()
    w.reply(first)
    expect(p.prepareLive(first.end - 1000)).toBe(true)
    expect(p.depth).toBe(0)
    expect(p.at(first.end - 975, 1)?.start).toBe(first.start)
    p.dispose()
  })
  it.each([1, 2, 3])('commits only a complete, ordered directory with %i rows received', (size) => {
    vi.stubGlobal('Worker', SlowWorker)
    const commit = vi.fn()
    const fail = vi.fn()
    const p = new Population({ kind: 'demo' })
    p.listen(commit, fail)
    const w = p.worker as unknown as SlowWorker
    const { records, manifest } = generated(1)
    const entries = records.map((r) => ({ ...r, ...meanOrbit(r) }))
    const coverage = { satcatRows: 3, unplaced: 2, decayed: 0, other: 0, merged: 0, retired: 0 }
    const catalog = p.catalog
    const row = {
      name: 'Listed',
      state: 'unplaced',
      category: 'Unknown',
      designator: null,
      owner: null,
    } as const
    w.send({ type: 'entries', catalog, entries })
    w.send({ type: 'listings', catalog: catalog - 1, listings: [{ ...row, id: '99' }] })
    for (let i = 1; i <= size; i++) {
      w.send({ type: 'listings', catalog, listings: [{ ...row, id: String(i) }] })
      expect(p.directory).toEqual([])
    }
    w.send({
      type: 'ready',
      catalog,
      manifest: { ...manifest, kind: 'public', catalog: coverage },
      issues: [],
      index: catalogIndex(entries),
    })
    if (size === 2) {
      expect(commit).toHaveBeenCalledOnce()
      expect(fail).not.toHaveBeenCalled()
      w.send({ type: 'listings', catalog, listings: [{ ...row, id: '3' }] })
      expect(p.directory.map((r) => r.id)).toEqual(['1', '2'])
    } else {
      expect(commit).not.toHaveBeenCalled()
      expect(fail).toHaveBeenCalledWith(expect.stringContaining('incomplete'))
      expect(p.directory).toEqual([])
    }
    p.dispose()
  })
  it('rejects an incomplete name index before committing the active population', () => {
    vi.stubGlobal('Worker', SlowWorker)
    const commit = vi.fn()
    const fail = vi.fn()
    const p = new Population({ kind: 'demo' })
    p.listen(commit, fail)
    const w = p.worker as unknown as SlowWorker
    const { records, manifest } = generated(1)
    const entries = records.map((r) => ({ ...r, ...meanOrbit(r) }))
    w.send({ type: 'entries', catalog: p.catalog, entries })
    w.send({ type: 'ready', catalog: p.catalog, manifest, issues: [], index: catalogIndex([]) })
    expect(fail).toHaveBeenCalledWith(expect.stringContaining('incomplete'))
    expect(commit).not.toHaveBeenCalled()
    expect(p.index).toBeUndefined()
    p.dispose()
  })
  it.each([1, -1])('preserves direction %i and recovers from consecutive late pairs', (sign) => {
    const { p, w } = open()
    const clock = new OrbitClock(DEMO_UTC, 0)
    clock.speed(600 * sign, 0)
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    let pair = p.at(clock.at(wall), clock.rate)
    for (let i = 0; i < 9; i++) {
      const job = w.take()
      wall += 75
      w.reply(job)
      const before = clock.at(wall)
      pair = p.at(before, clock.rate)
      if (!pair) clock.limit(p.sustainableRate(clock.rate), wall)
      expect(clock.at(wall)).toEqual(before)
      expect(p.depth).toBeLessThanOrEqual(1)
      if (pair) break
    }
    if (!pair) throw Error('New pair still unavailable')
    expect(clock.rate).toBe(120 * sign)
    expect(clock.at(wall)).toBeGreaterThanOrEqual(pair.start)
    expect(clock.at(wall)).toBeLessThanOrEqual(pair.end)
    p.dispose()
  })
  it('includes queue and delivery time when setting a sustainable playback rate', () => {
    const { p, w } = open()
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    expect(p.at(DEMO_UTC, 600)).toBeNull()
    for (let i = 1; i <= 2; i++) {
      const job = w.take()
      wall += 180
      w.reply(job)
      expect(p.received).toBe(i)
      expect(p.lastCompute).toBe(75)
      expect(p.lastLatency).toBe(180)
      expect(p.at(DEMO_UTC + 600 * wall, 600)).toBeNull()
      expect(p.sustainableRate(600)).toBe(i === 1 ? 600 : 60)
    }
    p.dispose()
  })
  it.each([1, -1])('gives a fresh request a full interval at 60× in direction %i', (sign) => {
    const { p, w } = open()
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    // Start 2.5 simulated seconds before a UTC grid line. Both replies are
    // faster than one 333 ms interval but the old grid missed both of them.
    const start = DEMO_UTC + sign * 17_500
    const rate = 60 * sign
    expect(p.at(start, rate)).toBeNull()
    const first = w.take()
    wall = 230
    w.reply(first)
    expect(p.at(start + wall * rate, rate)).not.toBeNull()
    const next = w.take()
    expect(sign > 0 ? next.start : next.end).toBe(sign > 0 ? first.end : first.start)
    wall += 170
    w.reply(next)
    expect(p.at(start + wall * rate, rate)).not.toBeNull()
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(p.depth).toBe(1)
    p.dispose()
  })
  it.each([-1, 1])('prefetches through a large seek at 60× in direction %i', (sign) => {
    const { p, w } = open(100_000)
    const rate = sign * 60
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    const read = () => p.at(DEMO_UTC + rate * wall, rate)
    expect(read()).toBeNull()
    const first = w.take()
    wall = 280
    w.reply(first)
    const current = read()
    expect(current).not.toBeNull()
    const next = w.take()
    wall += 145
    // On a 20s interval the previous buffer was already gone at 334ms.
    expect(read()).toBe(current)
    w.reply(next)
    expect(read()).toBe(current)
    wall = (first.end - first.start) / Math.abs(rate) + 5
    const following = read()
    expect(following?.start).toBe(next.start)
    expect(sign > 0 ? next.start : next.end).toBe(sign > 0 ? first.end : first.start)
    expect(p.depth).toBe(1)
    expect(p.sustainableRate(rate)).toBe(rate)
    p.dispose()
  })
  it.each([-120, -60, 60, 120])('keeps the first large pair until the next delivery at %i×', (rate) => {
    const { p, w } = open(100_000)
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    const read = () => p.at(DEMO_UTC + rate * wall, rate)
    p.cancel()
    expect(read()).toBeNull()
    const initial = w.take()
    // The 60× trial needed 594 ms to deliver two new endpoints and the
    // adjacent one. The 120× case exercises two faster deliveries.
    const scale = 60 / Math.abs(rate)
    wall = 383 * scale
    w.reply(initial)
    const pair = read()
    expect(pair).not.toBeNull()
    const adjacent = w.take()
    for (const ms of [425, 505, 594]) {
      wall = ms * scale
      expect(read()).toBe(pair)
      expect(p.depth).toBe(1)
    }
    w.reply(adjacent)
    expect(read()).toBe(pair)
    wall = 667 * scale
    expect(read()?.start).toBe(adjacent.start)
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(p.depth).toBe(1)
    p.dispose()
  })
  it.each([-60, 60])('covers a measured 716 ms rebuild at %i× after a seek', (rate) => {
    const { p, w } = open(100_000)
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.at(DEMO_UTC, 0)
    w.reply(w.take(), 160.5)
    p.cancel()
    const target = DEMO_UTC + 2400000
    const read = () => p.at(target + wall * rate, rate)
    expect(read()).toBeNull()
    const first = w.take()
    wall = 530
    w.reply(first, 527.9)
    const pair = read()
    expect(pair).not.toBeNull()
    const next = w.take()
    wall += 186
    expect(read()).toBe(pair)
    w.reply(next, 185.6)
    wall = 870
    expect(read()?.start).toBe(next.start)
    expect(p.sustainableRate(rate)).toBe(rate)
    p.dispose()
  })
  it.each([-120, 120])('covers three endpoint calculations after a fast seek at %i×', (rate) => {
    const { p, w } = open(100_000)
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.at(DEMO_UTC, 0)
    w.reply(w.take(), 155)
    p.cancel()
    const target = DEMO_UTC + 2400000
    const read = () => p.at(target + wall * rate, rate)
    expect(read()).toBeNull()
    const first = w.take()
    wall = 300
    w.reply(first, 300)
    const pair = read()
    expect(pair).not.toBeNull()
    const adjacent = w.take()
    wall += 160
    expect(read()).toBe(pair)
    w.reply(adjacent, 160)
    wall = 545
    expect(read()?.start).toBe(adjacent.start)
    expect(p.depth).toBe(1)
    expect(p.sustainableRate(rate)).toBe(rate)
    p.dispose()
  })
  it.each([-120, -60, 60, 120])(
    'never extrapolates an early delivery or blocks a pause at %i×',
    (rate) => {
      const { p, w } = open(100_000)
      p.at(DEMO_UTC, 0)
      w.reply(w.take(), 320)
      const target = DEMO_UTC + 2400000
      p.cancel()
      p.at(target, rate)
      const fresh = w.take()
      w.reply(fresh, 100)
      const early = target + rate * 100
      expect(p.at(early, rate)).toBeNull()
      expect(p.depth).toBe(0)
      expect(p.at(early, 0)).toBeNull()
      const paused = w.take()
      expect(paused.start).toBeLessThanOrEqual(early)
      expect(paused.end).toBeGreaterThanOrEqual(early)
      w.reply(paused)
      expect(p.at(early, 0)?.start).toBe(paused.start)
      p.dispose()
    },
  )
  it.each([
    [-120, 300],
    [120, 300],
    [-120, 75],
    [120, 75],
  ])('reuses the forecast after a short seek at %i× and a %i ms reply', (rate, latency) => {
    const { p, w } = open(100_000)
    const sign = Math.sign(rate)
    // Pause inside an interval and seek just beyond its rear boundary.
    p.at(DEMO_UTC + 10000, 0)
    const cached = w.take()
    w.reply(cached, 250)
    const prior = p.at(DEMO_UTC + 10000, 0)
    const target = (rate > 0 ? cached.start : cached.end) - sign * 1000
    p.cancel()
    expect(p.at(target, rate)).toBeNull()
    const incoming = w.take()
    expect(p.at(target + rate * 10, rate)).toBe(prior)
    w.reply(incoming, latency)
    if (latency < 200) {
      expect(p.at(target + rate * latency, rate)).toBe(prior)
      expect(p.depth).toBe(0)
    }
    // Both intervals now cover the clock. The later calculation retains
    // its far endpoint in the worker for a cheaper adjacent request.
    const pair = p.at(target + rate * 300, rate)
    expect(pair?.start).toBe(incoming.start)
    const adjacent = w.take()
    expect(rate > 0 ? adjacent.start : adjacent.end).toBe(rate > 0 ? incoming.end : incoming.start)
    w.reply(adjacent, 150)
    expect(p.at(target + rate * 540, rate)?.start).toBe(adjacent.start)
    expect(p.depth).toBe(1)
    p.dispose()
  })
  it.each([-120, 120])('activates a fast interval at its first usable instant at %i×', (rate) => {
    const { p, w } = open(100_000)
    p.at(DEMO_UTC, 0)
    w.reply(w.take(), 320)
    p.cancel()
    const target = DEMO_UTC + 2400000
    p.at(target, rate)
    const fresh = w.take()
    w.reply(fresh, 50)
    const sign = Math.sign(rate)
    const edge = sign > 0 ? fresh.start : fresh.end
    expect((edge - target) / rate).toBe(200)
    expect(p.at(edge - sign, rate)).toBeNull()
    expect(p.depth).toBe(0)
    expect(p.at(edge, rate)?.start).toBe(fresh.start)
    expect(p.depth).toBe(1)
    expect(w.take().seek).toBe(fresh.seek)
    p.dispose()
  })
  it.each([-60, 0, 60])('cancels a pending forecast on a change to %i×', (rate) => {
    const { p, w } = open(100_000)
    p.at(DEMO_UTC, 0)
    w.reply(w.take(), 320)
    const target = DEMO_UTC + 2400000
    p.cancel()
    p.at(target, 120)
    const pending = w.take()
    expect(p.at(target, rate)).toBeNull()
    const replacement = w.take()
    expect(replacement.seek).toBeGreaterThan(pending.seek)
    w.reply(pending)
    expect(p.dropped).toBe(1)
    w.reply(replacement)
    if (rate) expect(p.at(target, rate)).toBeNull()
    expect(p.at(target + rate * 200, rate)?.start).toBe(replacement.start)
    p.dispose()
  })
  it('does not count a previously displayed pair as a missed reply after pausing', () => {
    const { p, w } = open()
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.at(DEMO_UTC, 60)
    w.reply(w.take())
    expect(p.at(DEMO_UTC + 1, 60)).not.toBeNull()
    w.reply(w.take())
    expect(p.at(DEMO_UTC + 25_000, 0)).not.toBeNull()
    // The clock resumes and jumps beyond the previous and current pair during
    // a blocked frame. There has been no outstanding worker request yet.
    expect(p.at(DEMO_UTC + 42_000, 60)).toBeNull()
    const job = w.take()
    wall += 400
    w.reply(job)
    expect(p.at(DEMO_UTC + 66_000, 60)).toBeNull()
    expect(p.sustainableRate(60)).toBe(60)
    p.dispose()
  })
  it.each([-1, 1])('replaces an unfinished paused seek when resuming in direction %i', (sign) => {
    const { p, w } = open()
    const start = DEMO_UTC + (sign > 0 ? 19_900 : 0)
    const rate = 60 * sign
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.cancel()
    p.at(start, 0)
    const paused = w.take()
    p.setDirection(rate)
    expect(p.at(start, rate)).toBeNull()
    // The paused reply arrives 150 ms after resuming, already 9 simulated
    // seconds past the grid edge. The next worker job takes another 250 ms.
    wall = 150
    w.reply(paused)
    p.at(start + rate * wall, rate)
    const playing = w.take()
    wall += 250
    w.reply(playing)
    p.at(start + rate * wall, rate)
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(p.dropped).toBe(1)
    expect(playing.seek).toBeGreaterThan(paused.seek)
    expect(sign > 0 ? playing.start : playing.end).toBe(start)
    const next = w.take()
    wall += 125
    w.reply(next)
    expect(p.at(start + rate * wall, rate)).not.toBeNull()
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(p.depth).toBe(1)
    p.dispose()
  })
  it.each([-1, 1])('accepts a paused reply before resuming the clock in direction %i', (sign) => {
    const { p, w } = open()
    const start = DEMO_UTC + (sign > 0 ? 19_900 : 0)
    const rate = 60 * sign
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.at(start, 0)
    w.reply(w.take())
    // Resume between receipt of the frozen pair and the next animation frame.
    p.setDirection(rate)
    wall = 150
    expect(p.at(start + rate * wall, rate)).toBeNull()
    const next = w.take()
    wall += 250
    w.reply(next)
    const pair = p.at(start + rate * wall, rate)
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(pair).not.toBeNull()
    expect(p.dropped).toBe(0)
    p.dispose()
  })
  it('uses a completed paused seek immediately when the new time is still in range', () => {
    const { p, w } = open()
    const start = DEMO_UTC + 10_000
    p.at(start, 0)
    const job = w.take()
    w.reply(job)
    const pair = p.at(start - 50, -60)
    expect(pair?.start).toBe(job.start)
    expect(w.take().end).toBe(job.start)
    expect(p.dropped).toBe(0)
    p.dispose()
  })
  it.each([1, -1])(
    'retains the last interval when reversing direction %i before a prefetch arrives',
    (sign) => {
      const { p, w } = open()
      const t = (seconds: number) => DEMO_UTC + sign * seconds * 1000
      const rate = 60 * sign
      p.at(t(0), rate)
      w.reply(w.take())
      const prior = p.at(t(1), rate)
      w.reply(w.take())
      const current = p.at(t(21), rate)
      const obsolete = w.take()
      expect(current).not.toBeNull()
      expect(p.at(t(21), 0)).toBe(current)
      expect(p.at(t(20.5), -rate)).toBe(current)
      w.reply(obsolete)
      expect(p.dropped).toBe(1)
      expect(p.at(t(19), -rate)).toBe(prior)
      const next = w.take()
      expect(next.reverse).toBe(sign > 0)
      expect(next.seek).toBeGreaterThan(obsolete.seek)
      p.dispose()
    },
  )
  it('discards old replies after reversing across the interval edge', () => {
    const { p, w } = open()
    p.at(DEMO_UTC, 60)
    const obsolete = w.take()
    expect(p.at(DEMO_UTC - 100, -60)).toBeNull()
    const next = w.take()
    expect(next.reverse).toBe(true)
    w.reply(obsolete)
    expect(p.dropped).toBe(1)
    expect(p.depth).toBe(1)
    w.reply(next)
    expect(p.at(DEMO_UTC - 230, -60)).not.toBeNull()
    expect(p.sustainableRate(-60)).toBe(-60)
    p.dispose()
  })
  it.each([1, -1])('allows one adjacent interval to catch up at 60× in direction %i', (sign) => {
    const { p, w } = open()
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    const rate = sign * 60
    const step = (ms: number) => {
      const request = w.take()
      wall += ms
      w.reply(request)
      return p.at(DEMO_UTC + wall * rate, rate)
    }
    p.at(DEMO_UTC, rate)
    expect(step(446)).toBeNull()
    expect(p.sustainableRate(rate)).toBe(rate)
    // The second frame pair is 260 simulated ms late, but its warm worker
    // time of 225 ms fits comfortably in the next 329 ms of wall time.
    expect(step(225)).toBeNull()
    expect(p.sustainableRate(rate)).toBe(rate)
    expect(step(230)).not.toBeNull()
    expect(p.sustainableRate(rate)).toBe(rate)
    p.dispose()
  })
  it('caps the extra catch-up attempt even if the worker slows again', () => {
    const { p, w } = open()
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => wall)
    p.at(DEMO_UTC, 60)
    for (const duration of [446, 225, 350]) {
      const request = w.take()
      wall += duration
      w.reply(request)
      expect(p.at(DEMO_UTC + wall * 60, 60)).toBeNull()
      expect(p.sustainableRate(60)).toBe(duration === 350 ? 10 : 60)
    }
    p.dispose()
  })
  it('returns old buffers, never treats cancelled jobs as evidence of a slow device', () => {
    const { p, w } = open()
    for (let step = 0; step < 15; step++) {
      expect(p.at(DEMO_UTC + step * 1000, 600)).toBeNull()
      const job = w.take()
      p.cancel()
      w.reply(job)
      expect(w.queue.filter((m) => m.type === 'release')).toHaveLength(2)
      expect(p.sustainableRate(600)).toBe(600)
    }
    expect(p.dropped).toBe(15)
    expect(p.received).toBe(0)
    expect(p.lastLatency).toBe(0)
  })
  it('keeps an exact preview endpoint and resume point when slowing down', () => {
    const c = new OrbitClock(DEMO_UTC, 0)
    c.playOrbit(96, 0)
    c.limit(10, 1000)
    expect(c.at(1000)).toBe(DEMO_UTC + 64_000)
    expect(c.at(570_600)).toBe(DEMO_UTC + 96 * 60_000)
    expect(c.orbit).toEqual({ status: 'ended', start: DEMO_UTC, end: DEMO_UTC + 96 * 60_000 })
    expect(c.rate).toBe(0)
  })
})

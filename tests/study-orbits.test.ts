import { expect, it } from 'vitest'
import {
  bands,
  examples,
  idealState,
  mapPoint,
  modelProjection,
  modelTrack,
  mu,
  radius,
  sidereal,
} from '../src/study/two-body'
import { restoreProgress, startStudy } from '../src/study/progress'
it.each(bands)('keeps %s on a closed two-body ellipse and inside its diagram', (code) => {
  const start = idealState(code, 0)
  const { a, e } = examples[code]
  const view = modelProjection(code)
  expect(start.r).toBeCloseTo(a * (1 - e), 6)
  expect(idealState(code, 0.5).r).toBeCloseTo(a * (1 + e), 6)
  const last = idealState(code, 1)
  expect(Math.hypot(last.x - start.x, last.y - start.y, last.z - start.z)).toBeLessThan(1e-8)
  for (let i = 0; i <= 120; i++) {
    const p = idealState(code, i / 120)
    const { x, y, z, speed } = p
    const r = Math.hypot(x, y, z)
    expect(r).toBeGreaterThan(radius)
    expect((speed * speed) / 2 - mu / r).toBeCloseTo(-mu / (2 * a), 9)
    // Estimate angular momentum independently using the time derivative.
    const delta = 1e-6
    const plus = idealState(code, i / 120 + delta),
      minus = idealState(code, i / 120 - delta)
    const vx = (plus.x - minus.x) / (p.period * 2 * delta)
    const vy = (plus.y - minus.y) / (p.period * 2 * delta)
    const vz = (plus.z - minus.z) / (p.period * 2 * delta)
    expect(Math.hypot(vx, vy, vz)).toBeCloseTo(speed, 6)
    const h = Math.hypot(y * vz - z * vy, z * vx - x * vz, x * vy - y * vx)
    expect(Math.abs(h / Math.sqrt(mu * a * (1 - e * e)) - 1)).toBeLessThan(1e-7)
    const pos = view.place(p)
    expect(pos.x).toBeGreaterThan(13)
    expect(pos.x).toBeLessThan(605)
    expect(pos.y).toBeGreaterThan(13)
    expect(pos.y).toBeLessThan(295)
    const m = mapPoint(p)
    expect(m.x >= 0 && m.x <= 620 && m.y >= 0 && m.y <= 310).toBe(true)
  }
  expect(modelTrack(code)).not.toMatch(/NaN|Infinity/)
})
it('matches reference magnitudes for LEO, GPS and geostationary orbit', () => {
  // NASA, Catalog of Earth Satellite Orbits. JPL, mean sidereal day.
  expect(idealState('LEO', 0).period / 60).toBeCloseTo(93, 0)
  expect(idealState('MEO', 0).period / 60).toBeCloseTo(719, 0)
  expect(idealState('GEO', 0).height).toBeCloseTo(35786, 0)
  expect(idealState('GEO', 0).period).toBeCloseTo(86164.09054, 5)
  expect(idealState('HEO', 0.5).period).toBeCloseTo(sidereal / 2, 4)
  expect(idealState('HEO', 0).speed).toBeGreaterThan(idealState('HEO', 0.5).speed * 6)
})
it('distinguishes a fixed GEO subpoint from a tilted, repeating GSO and a polar crossing', () => {
  for (let i = 0; i <= 100; i++) {
    const s = idealState('GEO', i / 100)
    expect(s.longitude).toBeCloseTo(36, 6)
    expect(s.latitude).toBeCloseTo(0, 6)
  }
  expect(idealState('GSO', 0).longitude).toBeCloseTo(idealState('GSO', 1).longitude, 6)
  expect(idealState('GSO', 0).latitude).toBeGreaterThan(10)
  expect(idealState('GSO', 0.5).latitude).toBeLessThan(-10)
  expect(idealState('Polar', 0.25).latitude).toBeCloseTo(90, 6)
  expect(idealState('Polar', 0.75).latitude).toBeCloseTo(-90, 6)
  expect(modelTrack('Polar').split('M').length).toBeGreaterThan(3)
})
it('persists only known lessons and valid answer indices', () => {
  const progress = restoreProgress(
    JSON.stringify({
      current: 'orbit',
      saved: ['not a lesson', 'orbit', 'orbit'],
      answers: { orbit: 1, leo: 4, sso: -1, unrelated: 2 },
      observer: [40, -80],
      catalog: 'ignored',
    }),
  )
  expect(progress).toEqual({ current: 'orbit', saved: ['orbit'], answers: { orbit: 1 } })
  for (const raw of ['{}', 'null', '[object]', 'x'.repeat(5000)])
    expect(restoreProgress(raw)).toEqual(startStudy())
})

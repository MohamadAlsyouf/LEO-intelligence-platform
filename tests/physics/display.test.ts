import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { pairInterval } from '../../src/core/buffers'
import { generated, randomSource } from '../../src/core/generate'
import { SPAN } from '../../src/core/policy'
import { surface } from '../../src/physics/index'
import { hidden, observerOnEarth, POLAR, world } from '../../src/scene/spatial'
import { displayReport, publicDisplayReport } from './display'

describe('Production buffers, display rotation and camera projection', () => {
  it('includes both sides of LEO, distinguishes expired records from a boundary and replays their epochs', () => {
    const fixture = generated(101, true, true)
    for (const [i, age] of [
      [1, SPAN + 1],
      [2, SPAN - 1],
    ]) {
      const record = fixture.records[i]
      record.epoch = fixture.manifest.generated - age
      record.omm.EPOCH = new Date(record.epoch).toISOString().slice(0, -1)
    }
    const report = publicDisplayReport(fixture)
    expect(report).toMatchObject({
      loaded: 101,
      validAtEpoch: 101,
      outside: 1,
      boundary: 1,
      unavailable: 0,
    })
    expect([report.leo.records, report.deep.records]).toEqual([79, 20])
    for (const group of [report.leo, report.deep]) {
      expect(group.shaderMetres.count).toBe(group.records * 8)
      expect(group.visibilityMismatches + group.filterMismatches).toBe(0)
    }
  })

  it('keeps the ordinary LEO population within 100 m at p99 and subpixel on screen', () => {
    const { leo, deep, intervalMs, large } = displayReport()
    expect([intervalMs, large.intervalMs]).toEqual([20_000, 40_000])
    expect([pairInterval(60_000), pairInterval(60_001)]).toEqual([intervalMs, large.intervalMs])
    for (const group of [leo, large.leo]) expect(group.shaderMetres.count).toBe(34_816)
    for (const group of [deep, large.deep]) expect(group.shaderMetres.count).toBe(2048)
    for (const group of [leo, deep, large.leo, large.deep]) {
      expect(group.shaderMetres.p99).toBeLessThan(100)
      expect(group.over100m).toBe(0)
      expect(group.cpuMetres.max).toBeLessThan(10)
      expect(group.altitudeMetres.max).toBeLessThan(5)
      expect(group.visiblePixels.max).toBeLessThan(1)
      expect(group.visiblePixels.count).toBeGreaterThan(1000)
      expect(group.visibilityMismatches).toBe(0)
      expect(group.filterMismatches).toBe(0)
    }
  })
})

describe('Finite rays against an oblate Earth', () => {
  it('distinguishes an occluded point from a near endpoint on the same ray', () => {
    const eye = new Vector3(3, 0, 0)
    expect(hidden(eye, new Vector3(-1.07, 0, 0))).toBe(true)
    expect(hidden(eye, new Vector3(1.07, 0, 0))).toBe(false)
    expect(hidden(eye, new Vector3(1, 0, 0))).toBe(false)
    expect(hidden(eye, new Vector3(3.1, 0, 0))).toBe(false)
    expect(hidden(eye, eye)).toBe(false)
    expect(hidden(eye, new Vector3(0, 0, 0))).toBe(true)
  })

  it('resolves near-tangent rays, including the polar flattening', () => {
    const eye = new Vector3(3, 0, 0)
    const tangent = 3 / Math.sqrt(8)
    expect(hidden(eye, new Vector3(0, 0, tangent - 1e-7))).toBe(true)
    expect(hidden(eye, new Vector3(0, 0, tangent + 1e-7))).toBe(false)
    expect(hidden(eye, new Vector3(0, POLAR * tangent - 1e-7, 0))).toBe(true)
    expect(hidden(eye, new Vector3(0, POLAR * tangent + 1e-7, 0))).toBe(false)
    expect(hidden(eye, new Vector3(0, tangent * 0.999, 0))).toBe(false)
    expect(hidden(eye, new Vector3(0, 0, tangent * 0.999))).toBe(true)
    expect(observerOnEarth(eye, new Vector3(-3, 0, tangent + 1e-7))).toBeNull()
    expect(observerOnEarth(eye, new Vector3(-3, 0, tangent - 1e-7))).not.toBeNull()
    expect(observerOnEarth(eye, new Vector3(1, 0, 0))).toBeNull()
    expect(observerOnEarth(eye, new Vector3(0, 0, 0))).toBeNull()
  })

  it('agrees with independent closest-approach distances over 10,000 finite segments', () => {
    const random = randomSource(90211)
    const point = (range: number) =>
      new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
        .normalize()
        .multiplyScalar(1.003 + random() ** 2 * range)
    const scale = new Vector3(1, 1 / POLAR, 1)
    let disagreements = 0
    for (let i = 0; i < 10_000; i++) {
      const eye = point(60)
      const target = point(7)
      const e = eye.clone().multiply(scale)
      const d = target.clone().multiply(scale).sub(e)
      const t = Math.max(0, Math.min(1, -e.dot(d) / d.lengthSq()))
      const closest = e.addScaledVector(d, t)
      if (hidden(eye, target) !== closest.lengthSq() < 1) disagreements++
    }
    expect(disagreements).toBe(0)
  })

  it('recovers geodetic latitudes and east-positive longitudes from observer picks', () => {
    const sites = [
      [51.4779, 0],
      [0, 90],
      [0, -90],
      [35.45, 139.65],
      [37.81, -122.48],
      [55.6, 179.999],
      [-23.4, -179.999],
      [89.999, -2.3],
      [-89.999, 170.1],
    ]
    for (const [latitude, longitude] of sites) {
      const point = world(surface({ latitude, longitude, height: 0 }))
      const eye = point.clone().multiplyScalar(4.5)
      const dir = point.clone().sub(eye).normalize()
      const site = observerOnEarth(eye, dir)
      expect(site?.latitude).toBeCloseTo(latitude, 8)
      expect(site?.longitude).toBeCloseTo(longitude, 8)
      expect(site?.height).toBe(0)
    }
    const north = observerOnEarth(new Vector3(0, 2, 0), new Vector3(0, -1, 0))
    expect(north?.latitude).toBe(90)
    const south = observerOnEarth(new Vector3(0, -2, 0), new Vector3(0, 1, 0))
    expect(south?.latitude).toBe(-90)
  })
})

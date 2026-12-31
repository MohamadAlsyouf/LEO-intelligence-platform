import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3, Matrix4 } from 'three'
import { OrbitClock } from '../src/core/clock'
import {
  clean,
  colorMembers,
  histogram,
  labelsFor,
  leo,
  membership,
  resampleStatic,
} from '../src/core/filters'
import { catalogIndex } from '../src/core/catalog-index'
import { current, inside, type Pair } from '../src/core/buffers'
import { generated, DEMO_ID, DEMO_UTC } from '../src/core/generate'
import { date, inSpan, SPAN, stale } from '../src/core/policy'
import {
  defaultLayers,
  defaults,
  decodeScene,
  encodeScene,
  preferencesFrom,
  type SceneSpec,
} from '../src/core/preferences'
import { meanOrbit } from '../src/physics'
import { PickIndex, projected, R } from '../src/scene/spatial'
import { Rig } from '../src/scene/rig'

describe('simulation clock', () => {
  const midnight = Date.UTC(2026, 0, 2)
  it('rebases at rate changes, crosses midnight backwards and handles suspension', () => {
    const clock = new OrbitClock(midnight, 0)
    expect(clock.at(400)).toEqual(midnight + 400)
    clock.speed(-10, 400)
    expect(date(clock.at(500))).toBe('2026-01-01')
    clock.toggle(500)
    expect(clock.at(8000)).toBe(midnight - 600)
    clock.restore(midnight + 2000, 8200)
    clock.toggle(8400)
    expect(clock.at(8500)).toBe(midnight - 1600)
    clock.reset(midnight, true, 8600)
    clock.restore(midnight + 3600000, 9000)
    expect(clock.at(9010)).toBe(midnight + 3600010)
    clock.set(midnight + 7, 0, 9100)
    clock.restore(midnight, 9200)
    expect(clock.at(9500)).toBe(midnight + 7)
  })
  it('finishes one orbit at exactly one period, with interruption', () => {
    const c = new OrbitClock(midnight, 0)
    c.playOrbit(93, 0)
    expect(c.at(45000)).toEqual(midnight + 93 * 30000)
    expect(c.at(92000)).toEqual(midnight + 93 * 60000)
    expect(c.orbit?.status).toBe('ended')
    expect(c.rate).toBe(0)
    c.playOrbit(96, 93000)
    c.speed(1, 100000)
    expect(c.orbit).toBeNull()
    expect(c.rate).toBe(1)
  })
  it('keeps wall age apart from simulation limits', () => {
    expect(stale(midnight, midnight + 21_600_001)).toBe(true)
    expect(inSpan(midnight, midnight - SPAN)).toBe(true)
    expect(inSpan(midnight, midnight + SPAN + 1)).toBe(false)
  })
  it('holds a timed orbit through a long brush, respects both date limits and delayed frames', () => {
    const c = new OrbitClock(midnight, 0)
    c.playOrbit(90, 0)
    const rate = c.hold(30000)
    expect(c.at(210000)).toBe(midnight + 1800000)
    c.release(rate, 210000)
    expect(c.at(209999)).toBe(midnight + 1800000)
    expect(c.at(270000)).toBe(midnight + 5400000)
    expect(c.orbit?.status).toBe('ended')
    c.set(Date.UTC(1957, 0, 1) + 1, -600, 300000)
    expect(c.at(300005)).toBe(Date.UTC(1957, 0, 1))
    expect(c.rate).toBe(0)
    c.set(Date.UTC(2200, 0, 1) - 1, 600, 310000)
    expect(c.at(310005)).toBe(Date.UTC(2200, 0, 1))
    expect(c.rate).toBe(0)
  })
})
describe('catalog to display', () => {
  const entries = generated(7).records.map((r) => ({ ...r, ...meanOrbit(r) }))
  const heights = new Float64Array([500, 550, 600, 499.99, 600.01, 575, Number.NaN])
  it('indexes only the accepted order, including equal names and unknown owners', () => {
    const rows = entries.map((entry, i) => ({
      ...entry,
      name: 'BAACBBA'[i],
      owner: i % 2 ? 'Test' : null,
      groups: [i < 5 ? 'One' : 'Two'],
    }))
    const index = catalogIndex(rows)
    expect([...index.byName]).toEqual([1, 2, 6, 0, 4, 5, 3])
    expect([...index.owner.keys()]).toEqual(['Unknown', 'Test'])
    expect([...index.group.keys()]).toEqual(['One', 'Two'])
  })
  it('can recolor an existing membership without altering visibility or source order', () => {
    const filters = clean()
    const original = membership(entries, heights, DEMO_UTC, filters)
    for (const mode of [
      'category',
      'altitude',
      'inclination',
      'perigee',
      'period',
      'owner',
      'group',
    ] as const) {
      const names = mode === 'owner' || mode === 'group' ? labelsFor(entries, mode) : undefined
      const next = colorMembers(entries, original, mode, true, names)
      expect(next.mask).toBe(original.mask)
      expect(next.rgba).not.toBe(original.rgba)
      expect(next).toEqual(membership(entries, heights, DEMO_UTC, filters, mode, true, undefined, names))
    }
  })
  it('updates all heights while matching a fresh build of every time-independent color mode', () => {
    const next = heights.map((height, i) => height + 15 - i * 7)
    const t = DEMO_UTC + 31500
    for (const mode of ['category', 'inclination', 'perigee', 'period', 'owner', 'group'] as const) {
      const names = mode === 'owner' || mode === 'group' ? labelsFor(entries, mode) : undefined
      const f = clean()
      f.categories.pop()
      f.inclination = [20, 96]
      const first = membership(entries, heights, DEMO_UTC, f, mode, true, undefined, names)
      const second = resampleStatic(first, next, t)
      expect(second?.rgba).toBe(first.rgba)
      expect(second?.mask).toBe(first.mask)
      expect(second?.matches).toBe(first.matches)
      expect(second).toEqual(membership(entries, next, t, f, mode, true, undefined, names))
      expect(first.instant).toBe(DEMO_UTC)
      expect(first.heights).toBe(heights)
    }
  })
  it('rebuilds masks across epoch cutoffs, size changes, model failures and recoveries', () => {
    const m = membership(entries, heights, DEMO_UTC, clean())
    const t = DEMO_UTC + 100
    for (const direction of [-1, 1]) {
      expect(resampleStatic(m, heights, DEMO_UTC + direction * SPAN)).toBeNull()
      expect(resampleStatic(m, heights, DEMO_UTC + direction * (SPAN + 1))).toBeNull()
    }
    expect(resampleStatic(m, heights.subarray(1), t)).toBeNull()
    for (const invalid of [0, -1, Infinity, Number.NaN]) {
      const next = heights.slice()
      next[1] = invalid
      expect(resampleStatic(m, next, t)).toBeNull()
    }
    const recovered = heights.slice()
    recovered[6] = 501
    expect(resampleStatic(m, recovered, t)).toBeNull()
  })
  it('retains the other-filter baseline, inclusive bounds, ghost members and unique bin edges', () => {
    const m = membership(entries, heights, DEMO_UTC, clean(), 'category', false, [500, 600])
    expect(m.matches).toEqual([0, 1, 2, 5])
    expect(m.mask).toEqual(Uint8Array.from([2, 2, 2, 1, 1, 2, 0]))
    expect(m.baseline).toHaveLength(6)
    expect(histogram(m, [500, 600], 2).map((b) => b.selected)).toEqual([1, 3])
    const names = membership(entries, heights, DEMO_UTC, { ...clean(), owner: 'Unknown' })
    expect(names.matches.every((i) => !entries[i].owner)).toBe(true)
    expect(membership(entries, heights, DEMO_UTC, { ...clean(), categories: [] }).matches).toHaveLength(
      0,
    )
  })
  it('rejects old replies and forbids extrapolation', () => {
    expect(current({ catalog: 1, seek: 2 }, { catalog: 2, seek: 2 })).toBe(false)
    expect(current({ catalog: 2, seek: 3 }, { catalog: 2, seek: 4 })).toBe(false)
    expect(inside({ start: 1, end: 10 } as Pair, 11)).toBe(false)
    expect(inside({ start: 1, end: 10 } as Pair, 10)).toBe(true)
  })
  it('tracks the nearest validity boundary independently of the height refresh cadence', () => {
    const t = DEMO_UTC + SPAN
    const before = membership(entries, heights, t - 1, clean())
    expect(before.safeBefore).toBe(t)
    expect(membership(entries, heights, t, clean()).matches).toHaveLength(6)
    const after = membership(entries, heights, t + 1, clean())
    expect(after.safeAfter).toBe(t)
    expect(after.matches).toHaveLength(0)
  })
  it('generates deterministic physically valid low and mixed shells without merging feeds', () => {
    const a = generated(2000, true, false),
      b = generated(2000, true, true)
    expect(a.manifest.kind).toBe('benchmark')
    expect(new Set(a.records.map((r) => r.id)).size).toBe(2000)
    expect(a.records.every((r) => leo({ ...r, ...meanOrbit(r) }))).toBe(true)
    expect(b.records.some((r) => meanOrbit(r).apogee > 35000)).toBe(true)
    expect(b.records.every((r) => meanOrbit(r).perigee > 0)).toBe(true)
    expect(generated(2, true).records).toEqual(a.records.slice(0, 2))
  })
  it('ranks overlapping tile-boundary points, excluding masked, hidden and clipped positions', () => {
    const camera = new PerspectiveCamera(30, 1, 0.01, 30)
    camera.position.set(0, 0, 4)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const view = {
      width: 480,
      height: 480,
      matrix: new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      eye: camera.position,
    }
    const xy = [
      [-0.003, 1.06],
      [0.002, 1.06],
      [0, -1.06],
      [0, 4.3],
      [0, 3.998],
      [0, 1.06],
    ]
    const a = new Float32Array(xy.flatMap(([x, z]) => [x * R, -z * R, 0, 0, 0, 0]))
    const pair: Pair = { type: 'pair', catalog: 1, seek: 1, a, b: a, start: 0, end: 20000, ms: 4 }
    const members = membership(
      entries.slice(0, 6),
      new Float64Array([400, 400, 400, 400, 400, 700]),
      DEMO_UTC,
      { ...clean(), altitude: [300, 500] },
    )
    const index = new PickIndex()
    index.rebuild(view, pair, 2345, 0, members)
    expect(index.near(240, 240, 3).map((v) => v.index)).toEqual([1, 0])
    expect(projected(new Vector3(Number.NaN, 0, 0), view, new Vector3())).toBe(false)
  })
  it('keeps Earth fixed or applies the sidereal change exactly once', () => {
    const rig = new Rig()
    rig.fit({ width: 1440, height: 900, left: 0, right: 1440, top: 58, bottom: 828, mobile: false })
    rig.update(1, 6.2, false, null, false)
    const x = rig.snapshot.lon
    rig.update(17, 6.25, false, null, false)
    expect(rig.snapshot.lon).toBe(x)
    rig.update(34, 0.01, true, null, false)
    expect(rig.snapshot.lon).toBeCloseTo(6.25 - 0.01 - 2 * Math.PI, 8)
    expect((rig.radius * 2) / 770).toBeGreaterThan(0.65)
    expect((rig.radius * 2) / 770).toBeLessThan(0.75)
  })
  it('keeps the LEO overview between desktop controls and preserves wide-screen centering', () => {
    const rig = new Rig()
    rig.reduced = true
    for (const [width, left, right] of [
      [761, 252, 761],
      [761, 0, 386],
      [1050, 268, 675],
      [1050, 268, 1050],
      [1280, 270, 1280],
    ]) {
      rig.fit({ width, height: 800, left, right, top: 58, bottom: 728, mobile: false })
      rig.update(1, 0, false, null, false)
      const shell = rig.radius * (1 + 2000 / R)
      expect(rig.cx - shell).toBeGreaterThan(left)
      expect(rig.cx + shell).toBeLessThan(right)
      if (width === 1280) expect(rig.cx).toBe(width / 2)
    }
  })
  it('refits follow in the first frame after resizing and still eases opening a panel', () => {
    const rig = new Rig()
    const desktop = {
      width: 1280,
      height: 720,
      left: 0,
      right: 1280,
      top: 58,
      bottom: 656,
      mobile: false,
    }
    const phone = { width: 390, height: 844, left: 0, right: 390, top: 116, bottom: 432, mobile: true }
    const p = new Vector3(1.04, 0.22, 0.11)
    const target = new Vector3()
    rig.fit(desktop)
    rig.update(100, 0, false, p, false)
    rig.fit({ ...desktop, left: 192, right: 928 })
    expect(rig.moving).toBe(true)
    for (const box of [phone, desktop, phone]) {
      rig.fit(box)
      rig.update(101, 0, false, p, false)
      expect(rig.moving).toBe(false)
      expect(projected(p, rig.view, target)).toBe(true)
      expect(target.x).toBeCloseTo(box.width / 2, 4)
      expect(target.y).toBeCloseTo((box.top + box.bottom) / 2, 4)
    }
  })
  it('fits high orbits in follow at maximum zoom and reveals over the inspector and time strip', () => {
    const target = new Vector3()
    for (const box of [
      { width: 761, height: 800, left: 252, right: 386, top: 58, bottom: 728, mobile: false },
      { width: 1050, height: 800, left: 268, right: 675, top: 58, bottom: 728, mobile: false },
      { width: 1440, height: 900, left: 210, right: 1080, top: 58, bottom: 828, mobile: false },
      { width: 390, height: 844, left: 0, right: 390, top: 107, bottom: 413, mobile: true },
      { width: 1280, height: 720, left: 193, right: 923, top: 58, bottom: 648, mobile: false },
    ]) {
      const rig = new Rig()
      rig.reduced = true
      rig.fit(box)
      for (const radius of [1.07, 1.22, 1.31, 4.15, 6.61]) {
        for (let lat = -87; lat <= 87; lat += 6)
          for (let lon = -180; lon <= 180; lon += 12) {
            const p = new Vector3().setFromSphericalCoords(
              radius,
              ((90 - lat) * Math.PI) / 180,
              ((lon + 90) * Math.PI) / 180,
            )
            rig.go({ lon: 0, lat: 0, zoom: 1.44 }, true)
            rig.reveal(p, false)
            rig.update(0, 0, false, null, false)
            if (
              !projected(p, rig.view, target) ||
              target.y <= box.top ||
              target.y >= box.bottom ||
              target.x <= box.left + 24 ||
              target.x >= box.right - 24
            )
              throw Error(`Obscured reveal ${JSON.stringify({ radius, lat, lon, target, box })}`)
            rig.zoom(100)
            rig.update(20, 0, false, p, false)
            if (!projected(p, rig.view, target))
              throw Error(`Clipped in follow ${JSON.stringify({ radius, lat, lon, target, box })}`)
            const distance = rig.camera.position.length()
            rig.go(rig.snapshot, true)
            rig.update(40, 0, false, null, false)
            if (
              !projected(p, rig.view, target) ||
              Math.abs(distance - rig.camera.position.length()) > 1e-8
            )
              throw Error(`Follow exit or shared camera moved at ${radius} radii`)
          }
      }
    }
  })
})
describe('bounded public links and preferences', () => {
  const scene: SceneSpec = {
    v: 1,
    snapshot: DEMO_ID,
    t: DEMO_UTC,
    selection: '25544',
    filters: { ...clean(), group: 'Polar' },
    layers: defaultLayers(),
    frame: 'fixed',
    units: 'metric',
  }
  it('round trips strictly whitelisted fields', () => {
    expect(decodeScene(encodeScene(scene))).toEqual(scene)
    expect(
      preferencesFrom({ ...defaults(), scenes: [{ name: 'My view', value: scene }] }).scenes[0].value,
    ).toEqual(scene)
    expect(() => preferencesFrom({ ...defaults(), quality: 'ultra' })).toThrow()
    expect(() => preferencesFrom({ ...defaults(), watch: ['-1'] })).toThrow()
    expect(() => encodeScene({ ...scene, snapshot: 'local-abc' })).toThrow()
    expect(() => encodeScene({ ...scene, observer: { height: 0 } } as SceneSpec)).toThrow()
    expect(() => encodeScene({ ...scene, t: Infinity })).toThrow()
    expect(() => decodeScene(`#leo-to-geo1=${'a'.repeat(5000)}`)).toThrow()
    expect(() => decodeScene('#leo-to-geo2=abc')).toThrow()
  })
})

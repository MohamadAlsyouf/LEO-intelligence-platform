import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { generated, ORIGINAL_DEMO_ID, ORBITS_DEMO_ID } from '../src/core/generate'
import { meanOrbit } from '../src/physics/orbit'
import { orbitTags } from '../src/physics/regimes'
import { restoreProgress, startStudy } from '../src/study/progress'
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

it('preserves both previous demos and both benchmark distributions byte for byte', () => {
  // A prefix that includes the first synthetic transfer and both low and deep shells.
  const samples = [
    generated(240, false, true, ORIGINAL_DEMO_ID),
    generated(240, false, true, ORBITS_DEMO_ID),
    generated(240, true),
    generated(240, true, true),
  ]
  const fingerprints = samples.map((sample) =>
    createHash('sha256').update(JSON.stringify(sample)).digest('hex'),
  )
  expect(fingerprints).toEqual([
    'e83d61d0a90b1892220a8f78f33f650277063369cce2197f345b0d78b902f917',
    '14138c29276dd8536d787fb8675dd35ffc3303964e3bd2ab62899a9d5eb95c28',
    '3f49afd5ff58affcab5c5655560120e0cda1749258691cf1c773e2c1f7d2761b',
    '6a59a9ee13dc71de86e333127c7123be8a63d091d4e3ace5dcf48092f8c6f31a',
  ])
})

it('models both stations in the same size demo without shifting other objects', () => {
  const { records } = generated()
  expect(new Set(records.map((row) => row.id)).size).toBe(4800)
  expect(records.filter((r) => r.groups.includes('Crewed analogue'))).toMatchObject([
    { id: '25544', name: 'ISS (demo)', category: 'Payload' },
    {
      id: '48274',
      name: 'Tiangong (demo)',
      designator: '2021-035A',
      owner: null,
      category: 'Payload',
      omm: { NORAD_CAT_ID: '48274', OBJECT_ID: '2021-035A', INCLINATION: 41.47 },
    },
  ])
  const old = generated(4800, false, true, ORBITS_DEMO_ID).records
  expect(
    records.filter((r, i) => JSON.stringify(r) !== JSON.stringify(old[i])).map((r) => r.id),
  ).toEqual(['48274'])
})

it('names demo objects consistently with their orbit tags', () => {
  const seen = new Set<string>()
  const mismatched: string[] = []
  const lowerGroups = ['Crewed analogue', 'Inclined shells', 'Other LEO']
  for (const record of generated().records) {
    const entry = { ...record, ...meanOrbit(record) }
    const tags = orbitTags(entry)
    const [group] = record.groups
    seen.add(group)
    const expected = lowerGroups.includes(group) ? 'LEO' : group
    if (
      record.omm.OBJECT_NAME !== record.name ||
      (group !== 'Crewed analogue' && !record.name.startsWith(`SIM ${group.toUpperCase()} `)) ||
      (group === 'Polar') !== tags.includes('Polar') ||
      !tags.some((tag) => tag === expected)
    )
      mismatched.push(record.name)
  }
  expect(mismatched).toEqual([])
  for (const name of ['MEO', 'GSO', 'GEO', 'GTO', 'Polar']) expect(seen.has(name)).toBe(true)
})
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
  expect(idealState('GSO', 0).longitude).toBeCloseTo(idealState('GSO', 1).mapLongitude, 6)
  expect(idealState('GSO', 0).latitude).toBeGreaterThan(10)
  expect(idealState('GSO', 0.5).latitude).toBeLessThan(-10)
  expect(idealState('Polar', 0.25).latitude).toBeCloseTo(90, 6)
  expect(idealState('Polar', 0.75).latitude).toBeCloseTo(-90, 6)
  expect(modelTrack('Polar').split('M').length).toBeGreaterThan(3)
})
it('splits polar tracks at both poles without drawing a lateral line or inventing a longitude', () => {
  for (const phase of [0.25, 0.75]) {
    const pole = idealState('Polar', phase)
    const incoming = idealState('Polar', phase - 1e-6)
    const outgoing = idealState('Polar', phase + 1e-6)
    expect(pole.longitude).toBeNull()
    expect(incoming.longitude).not.toBeNull()
    expect(outgoing.longitude).not.toBeNull()
    expect(mapPoint(pole).x).toBeCloseTo(mapPoint(incoming).x, 3)
    expect(Math.abs(mapPoint(pole).x - mapPoint(outgoing).x)).toBeCloseTo(310, 3)
  }
  const points = [...modelTrack('Polar').matchAll(/([ML])([\d.]+) ([\d.]+)/g)]
  const splits: number[] = []
  for (let i = 1; i < points.length; i++) {
    const [, command, x, y] = points[i]
    const delta = Math.abs(Number(x) - Number(points[i - 1][2]))
    if (command === 'L') expect(delta).toBeLessThan(1)
    else {
      expect(delta).toBeCloseTo(310, 2)
      expect(y).toBe(points[i - 1][3])
      splits.push(Number(y))
    }
  }
  expect(splits).toEqual([0, 310])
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

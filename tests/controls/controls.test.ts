import { describe, expect, test } from 'vitest'
import { sheetTarget } from '../../src/controls/PanelFrame'
import { altitudePlot } from '../../src/controls/plot'
import { searchIndex, searchMatches } from '../../src/controls/search'
import {
  HOUR,
  MINUTE,
  formatUTC,
  fraction,
  instant,
  keyTarget,
  parseUTC,
  sampledEclipses,
  spans,
  timeTicks,
  viewport,
} from '../../src/controls/time'

describe('catalog search', () => {
  const catalog = [
    { id: '900000003', name: 'MISSION 25544', designator: null },
    { id: '900000002', name: 'ISS SUPPLY', designator: '2012-011B' },
    { id: '900000001', name: '1998-067A', designator: null },
    { id: '25544', name: 'INTERNATIONAL SPACE STATION', designator: '1998-067A' },
    { id: '100000', name: 'ISS', designator: '2025-004A' },
  ]
  const index = searchIndex(catalog)
  const ids = (text: string) => searchMatches(index, text).map((match) => catalog[match.index].id)
  test('an alias resolves the station even with exact-name, prefix and substring decoys', () => {
    expect(ids('  iss ')).toEqual(['25544', '100000', '900000002', '900000003'])
    expect(ids('space   station')).toEqual(['25544'])
    expect(ids('Zarya')).toEqual(['25544'])
  })
  test('exact ID and designator precede matching names', () => {
    expect(ids('25544')).toEqual(['25544', '900000003'])
    expect(ids('NORAD 025544')).toEqual(['25544'])
    expect(ids('1998-067a')).toEqual(['25544', '900000001'])
    expect(ids('900000003')).toEqual(['900000003'])
    expect(ids('100000')).toEqual(['100000'])
    expect(ids(' ')).toEqual([])
    expect(ids('missing')).toEqual([])
  })
  test('the result cap does not exclude late exact matches', () => {
    expect(searchMatches(index, 'iss', 1)).toEqual([{ index: 3, context: 'Alias' }])
  })
  test('a station ID on a local fragment is searchable without a station alias', () => {
    const rows = searchIndex([
      { id: '48274', name: 'TEST FRAGMENT', designator: null, category: 'Debris' },
    ])
    expect(searchMatches(rows, 'Tiangong')).toEqual([])
    expect(searchMatches(rows, '48274')).toEqual([{ index: 0, context: 'NORAD ID' }])
  })
  test('station aliases resolve both reference objects ahead of similarly named modules', () => {
    const rows = [
      { id: '53239', name: 'CSS (WENTIAN)', designator: '2022-085A' },
      ...catalog,
      { id: '48274', name: 'CSS (TIANHE)', designator: '2021-035A' },
    ]
    const stations = searchIndex(rows)
    const matches = (query: string) => searchMatches(stations, query).map(({ index }) => rows[index].id)
    for (const query of [
      'Tiangong',
      'Tianhe',
      'CSS',
      'China space station',
      'Chinese space station',
      '天宫',
    ]) {
      expect(matches(query)[0]).toBe('48274')
    }
    expect(matches('space stations')).toEqual(['25544', '48274'])
    expect(matches('space station')).toEqual(['25544', '48274'])
  })
})

describe('shared UTC scale', () => {
  const t = Date.UTC(2024, 1, 29)
  const view = viewport(t, t, 2 * HOUR)
  test('civil-time forms always mean UTC and reject invalid rollovers', () => {
    expect(parseUTC('2024-02-29T00:00')).toBe(t)
    expect(parseUTC('2024-03-10T02:30:05')).toBe(Date.UTC(2024, 2, 10, 2, 30, 5))
    expect(parseUTC('2023-02-29T00:00')).toBeNull()
    expect(parseUTC('2024-02-29T24:00:00')).toBeNull()
    expect(parseUTC('2024-01-01T00:00-08:00')).toBeNull()
    expect(formatUTC(t - 1000)).toBe('2024-02-28 23:59:59 UTC')
  })
  test('display, pointer and UTC agree over midnight', () => {
    expect(instant(view, 0.5)).toBe(t)
    expect(instant(view, 0.25)).toBe(t - 30 * MINUTE)
    expect(fraction(view, instant(view, 0.81))).toBeCloseTo(0.81, 7)
    expect(instant(view, -10)).toBe(view.start)
    expect(instant(view, 4)).toBe(view.end)
    const ticks = timeTicks(view, 960)
    expect(ticks.find((tick) => tick.label === '00:00')?.x).toBeCloseTo(480)
    expect(ticks.every((tick) => tick.x >= 0 && tick.x <= 960)).toBe(true)
  })
  test('zoom and screen size preserve useful label spacing', () => {
    for (const span of spans) {
      for (const width of [220, 338, 790]) {
        const labels = timeTicks(viewport(t, t, span), width, 50).filter((v) => v.label)
        expect(labels.length).toBeGreaterThan(0)
        for (let i = 1; i < labels.length; i++) {
          expect(labels[i].x - labels[i - 1].x).toBeGreaterThanOrEqual(49.99)
        }
      }
    }
  })
  test('wide view keeps both day boundaries accessible, including after a seek', () => {
    expect(viewport(t + HOUR, t, 48 * HOUR)).toEqual({ start: t - 24 * HOUR, end: t + 24 * HOUR })
    expect(viewport(t + 49 * HOUR, t, 48 * HOUR).end).toBe(t + 73 * HOUR)
  })
  test('arrows, fine step and paging preserve bounds', () => {
    expect(keyTarget(view, t, 'ArrowLeft', false)).toBe(t - MINUTE)
    expect(keyTarget(view, t, 'ArrowUp', true)).toBe(t + 1000)
    expect(keyTarget(view, t, 'PageUp', false)).toBe(t + 10 * MINUTE)
    expect(keyTarget(view, view.start, 'ArrowDown', false)).toBe(view.start)
    expect(keyTarget(view, t, 'End', false)).toBe(view.end)
    expect(keyTarget(view, t, 'Enter', false)).toBeNull()
  })
  test('eclipse preview interpolates 50% crossings and preserves partial intervals', () => {
    const samples = [1, 1, 0, 0, 1, 0.75, 1].map((shadow, i) => ({ t: t + i * MINUTE, shadow }))
    expect(sampledEclipses(samples)).toEqual([
      [t, t + 1.5 * MINUTE],
      [t + 3.5 * MINUTE, t + 6 * MINUTE],
    ])
    expect(sampledEclipses([])).toEqual([])
  })
})

describe('inspector', () => {
  const points = [
    { t: 0, height: 420 },
    { t: 1000, height: 417 },
    { t: 4000, height: 424 },
  ]
  test('line uses sample times rather than sample index', () => {
    const curve = altitudePlot(points, 1)
    expect(curve?.line).toContain('L250.00 ')
    expect(curve?.line).toContain('L1000.00 ')
    expect(curve?.scale.low).toBeLessThanOrEqual(417)
    expect(curve?.scale.high).toBeGreaterThanOrEqual(424)
    expect(altitudePlot(points, 1 / 1.609344)?.scale.high).toBeLessThan(270)
  })
  test('flat heights remain drawable while bad states suppress the chart', () => {
    const flat = altitudePlot(
      [
        { t: 0, height: 1 },
        { t: 1, height: 1 },
      ],
      1,
    )
    expect(flat?.line).not.toContain('NaN')
    expect(flat?.y(1)).toBeCloseTo(0.5)
    expect(altitudePlot([], 1)).toBeNull()
    expect(altitudePlot([...points, { t: 5000, height: NaN }], 1)).toBeNull()
    expect(altitudePlot([...points, points[0]], 1)).toBeNull()
  })
  test('sheet ignores jitter and caps overshoot at the end stops', () => {
    expect(sheetTarget('half', 5, 800)).toBe('half')
    expect(sheetTarget('half', -50, 800)).toBe('full')
    expect(sheetTarget('half', 50, 800)).toBe('peek')
    expect(sheetTarget('full', 700, 800)).toBe('peek')
    expect(sheetTarget('full', -700, 800)).toBe('full')
  })
})

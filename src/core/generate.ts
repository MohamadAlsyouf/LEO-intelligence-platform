import { iss, tiangong } from '../catalog/stations'
import { gmst, historicalISS } from '../physics'
import type { Category, GPRecord, Manifest, Snapshot } from '../shared'

export const DEMO_UTC = Date.UTC(2026, 6, 12, 14, 36)
export const HISTORICAL_UTC = Date.UTC(2014, 0, 23)
export const ORIGINAL_DEMO_ID = 'demo-20260712-v1'
export const ORBITS_DEMO_ID = 'demo-20260712-v2'
export const DEMO_ID = 'demo-20260712-v3'
export type DemoId = typeof ORIGINAL_DEMO_ID | typeof ORBITS_DEMO_ID | typeof DEMO_ID
export const isDemoId = (id: string): id is DemoId =>
  id === ORIGINAL_DEMO_ID || id === ORBITS_DEMO_ID || id === DEMO_ID
export const HISTORY_ID = 'iss-20140123-v1'
export const BENCH_SEED = 0xa94e93

export function randomSource(seed: number) {
  let s = seed >>> 0
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

export function fromRecords(
  records: GPRecord[],
  meta: Pick<Manifest, 'kind' | 'id' | 'source' | 'coverage' | 'fetched'>,
  rejected = 0,
  bytes = 0,
): Snapshot {
  let min = Infinity
  let max = -Infinity
  for (const { epoch } of records) {
    min = Math.min(min, epoch)
    max = Math.max(max, epoch)
  }
  return {
    records,
    manifest: {
      version: 1,
      ...meta,
      generated: meta.fetched,
      epochs: [min, max],
      valid: records.length,
      rejected,
      retain: false,
      bytes,
    },
  }
}

export function historySample() {
  const record = historicalISS()
  return fromRecords([record], {
    kind: 'historical',
    id: HISTORY_ID,
    source: 'Skyfield example',
    coverage: 'ISS only · January 2014',
    fetched: record.epoch,
  })
}

// Deliberately separate from all received catalogs. These are seeded illustrative
// elements, never corrections or additions to public data.
export function generated(
  n = 4800,
  benchmark = false,
  mixed = !benchmark,
  demoId: DemoId = DEMO_ID,
): Snapshot {
  const rng = randomSource(benchmark ? BENCH_SEED : 254938)
  const epoch = DEMO_UTC
  const stamp = new Date(epoch).toISOString().slice(0, -1)
  const records: GPRecord[] = []
  const owners = ['NORTH', 'EAST', 'WEST', null, 'SOUTH']
  const shells = [330, 378, 460, 530, 550, 570, 625, 720, 830, 985, 1210, 1500]
  const currentDemo = !benchmark && demoId !== ORIGINAL_DEMO_ID
  const deepGroups = ['GSO', 'GEO', 'MEO']
  for (let i = 0; i < n; i++) {
    const station = i === 0
    const id = station ? iss.id : String((benchmark ? 800000000 : 900000000) + i)
    const deep = mixed && i > 0 && i % (benchmark ? 5 : 24) === 0
    const transfer = deep && i % 7 === 0
    const shell = shells[Math.floor(rng() * shells.length)]
    const train = !deep && i % 5 < 2
    // Preserve v1 shared links and both benchmark distributions. The old
    // every-24th-object branch always had i % 3 === 0.
    const teaching = deep && currentDemo
    const band = teaching ? (i / 24) % 3 : i % 3
    const stationary = teaching && !transfer && band === 1
    const high = transfer ? 20500 : band === 0 || stationary ? 35786 : 20200
    const h = deep ? high : (train ? 550 : shell) + (rng() + rng() - 1) * (train ? 16 : 85)
    const ecc = station
      ? 0.00039
      : transfer
        ? 0.708
        : rng() * (stationary ? 0.0006 : train ? 0.0009 : 0.003)
    const inc = station
      ? 51.64
      : deep
        ? stationary
          ? 0.08
          : band === 0
            ? 1.2
            : 55.2
        : train
          ? 53.1
          : 12 + rng() * 100
    const raan = station
      ? ((gmst(epoch) * 180) / Math.PI + 30) % 360
      : train
        ? ((Math.floor(i / 24) % 46) * 360) / 46
        : rng() * 360
    const typeRoll = rng()
    const category: Category =
      station || train || typeRoll < 0.57
        ? 'Payload'
        : typeRoll < 0.73
          ? 'Rocket body'
          : typeRoll < 0.95
            ? 'Debris'
            : 'Unknown'
    // Keep legacy names for shared v1 links and benchmark comparisons.
    const polar = currentDemo ? Math.abs(inc - 90) <= 10 : inc > 80
    let group = 'Other LEO'
    if (station) group = 'Crewed analogue'
    else if (teaching) group = transfer ? 'GTO' : deepGroups[band]
    else if (deep) group = 'High orbits'
    else if (train) group = 'Inclined shells'
    else if (polar) group = 'Polar'
    const name = station ? 'ISS (demo)' : `${(benchmark ? 'TEST ' : 'SIM ') + group.toUpperCase()} ${i}`
    const designator = station ? iss.designator : null
    const motion = station ? 15.493 : (86400 / (2 * Math.PI)) * Math.sqrt(398600.8 / (6378.135 + h) ** 3)
    records.push({
      id,
      name,
      designator,
      epoch,
      category,
      groups: [group],
      owner: station ? null : owners[i % owners.length],
      omm: {
        OBJECT_NAME: name,
        OBJECT_ID: designator ?? '',
        NORAD_CAT_ID: id,
        CENTER_NAME: 'EARTH',
        REF_FRAME: 'TEME',
        TIME_SYSTEM: 'UTC',
        MEAN_ELEMENT_THEORY: 'SGP4',
        EPOCH: stamp,
        INCLINATION: inc,
        RA_OF_ASC_NODE: raan,
        ECCENTRICITY: ecc,
        ARG_OF_PERICENTER: station ? 25 : rng() * 360,
        MEAN_ANOMALY: station ? 29 : rng() * 360,
        MEAN_MOTION: motion,
        MEAN_MOTION_DOT: 0,
        MEAN_MOTION_DDOT: 0,
        BSTAR: 0,
        EPHEMERIS_TYPE: 0,
        CLASSIFICATION_TYPE: 'U',
        ELEMENT_SET_NO: 1,
        REV_AT_EPOCH: 1,
      },
    })
  }
  // Replace one LEO payload after generation so its random draws and every
  // other object's elements stay identical to v2. Earlier links retain v2's row.
  const includeTiangong = !benchmark && demoId === DEMO_ID && records.length > 3
  if (includeTiangong) {
    const name = 'Tiangong (demo)'
    records[3] = {
      ...records[3],
      id: tiangong.id,
      designator: tiangong.designator,
      name,
      category: 'Payload',
      owner: null,
      groups: ['Crewed analogue'],
      omm: {
        ...records[3].omm,
        OBJECT_NAME: name,
        OBJECT_ID: tiangong.designator,
        NORAD_CAT_ID: tiangong.id,
        INCLINATION: 41.47,
        ECCENTRICITY: 0.0006,
        MEAN_MOTION: 15.59,
      },
    }
  }
  return fromRecords(records, {
    kind: benchmark ? 'benchmark' : 'demo',
    id: benchmark ? `bench-${n}-${BENCH_SEED}` : demoId,
    source: benchmark ? 'Synthetic benchmark' : 'Synthetic demo',
    coverage: includeTiangong
      ? 'Simulated populations · includes ISS and Tiangong analogues'
      : 'Simulated populations · includes an ISS analogue',
    fetched: epoch,
  })
}

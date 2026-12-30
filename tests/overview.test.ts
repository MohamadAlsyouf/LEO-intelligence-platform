import { describe, expect, it } from 'vitest'
import { clean, overviewScale } from '../src/core/filters'
import { generated } from '../src/core/generate'
import { meanOrbit } from '../src/physics'
import type { Entry } from '../src/shared'

const records = generated(21).records
const entries: Entry[] = records.map((r, i) => ({
  ...r,
  ...meanOrbit(r),
  category: 'Rocket body',
  owner: i === 0 ? 'OUTER' : 'BELT',
  apogee: i === 0 ? 463615 : 35800,
}))
const filters = clean('all'),
  t = entries[0].epoch

describe('atlas framing', () => {
  it('keeps the geostationary region legible with a distant outlier, while Fit all still includes it', () => {
    expect(overviewScale(entries, filters, t, false)).toBeCloseTo(0.17, 2)
    expect(overviewScale(entries, filters, t, true)).toBeCloseTo(8250 / (6378 + 463615))
    expect(overviewScale(entries, clean(), t, false)).toBe(1)
  })
  it('respects sparse, high and filtered results and expired elements', () => {
    const fit = overviewScale(entries, filters, t, true)
    expect(overviewScale(entries.slice(0, 3), filters, t, false)).toBe(fit)
    expect(overviewScale(entries, { ...filters, owner: 'OUTER' }, t, false)).toBe(fit)
    const inner = overviewScale(entries, { ...filters, owner: 'BELT' }, t, true)
    expect(inner).toBeGreaterThan(fit)
    const heights = new Float64Array(entries.length).fill(35000)
    heights[0] = 200000
    expect(overviewScale(entries, { ...filters, altitude: [32000, 38000] }, t, true, heights)).toBe(
      inner,
    )
    heights[0] = NaN
    expect(overviewScale(entries, filters, t, true, heights)).toBe(inner)
    expect(
      overviewScale(
        [{ ...entries[0], epoch: t - 16 * 86400000 }, ...entries.slice(1)],
        filters,
        t,
        true,
      ),
    ).toBe(inner)
  })
})

import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  leoLabs,
  validateIdentity,
  validateLegacyElements,
  validateVectors,
} from '../../server/providers/leolabs'

// Explicitly synthetic internal contracts. No API payloads or access are assumed.
const id = 'SYNTHETIC-CATALOG-KEY'
const at = Date.UTC(2026, 0, 1)
const state = {
  kind: 'state',
  providerId: id,
  center: 'EARTH',
  frame: 'TEME',
  timeSystem: 'UTC',
  positionUnit: 'km',
  velocityUnit: 'km/s',
  validFrom: at,
  validUntil: at + 5000,
  samples: [{ t: at, position: { x: 7000, y: 0, z: 0 }, velocity: { x: 0, y: 7.5, z: 0 } }],
}
const ephemeris = {
  ...state,
  kind: 'ephemeris',
  samples: [
    ...state.samples,
    { t: at + 5000, position: { x: 6999.9, y: 37.5, z: 0 }, velocity: { x: -0.04, y: 7.5, z: 0 } },
  ],
}

describe('unconfigured LeoLabs access and normalized contracts', () => {
  it('denies read operations, fan-out and all display or retention, without touching the network', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('Unexpected network')
    })
    try {
      expect(leoLabs.access.status).toBe('unconfigured')
      expect(Object.values(leoLabs.access.capabilities).some(Boolean)).toBe(false)
      expect(leoLabs.access.permissions).toEqual({
        display: 'none',
        redistribute: false,
        localCache: false,
      })
      expect(Object.keys(leoLabs).sort()).toEqual([
        'access',
        'ephemeris',
        'searchByNorad',
        'state',
        'tle',
      ])
      await expect(leoLabs.searchByNorad('100000')).rejects.toMatchObject({ code: 'unconfigured' })
      await expect(leoLabs.state(id, at)).rejects.toMatchObject({ code: 'unconfigured' })
      await expect(leoLabs.tle(id, 'SYNTHETIC-STATE')).rejects.toMatchObject({ code: 'unconfigured' })
      await expect(leoLabs.ephemeris(id, at, at + 1)).rejects.toMatchObject({ code: 'unconfigured' })
      expect(network).not.toHaveBeenCalled()
    } finally {
      network.mockRestore()
    }
  })

  it('keeps provider keys and NORAD IDs separate and rejects mismatched identities', () => {
    const mapping = { noradId: '100000', providerId: id }
    expect(validateIdentity(mapping, '100000')).toEqual(mapping)
    expect(() => validateIdentity(mapping, '7')).toThrow()
    expect(() => validateIdentity({ noradId: '100000' }, '100000')).toThrow()
    expect(() => validateVectors(mapping, id, at)).toThrow('Unsupported')
    expect(() => validateVectors(state, '100000', at)).toThrow('Unsupported')
  })

  it('accepts only exact states or covered ephemeris instants without exposing extra fields', () => {
    expect(validateVectors({ ...state, unrelated: 'ignored' }, id, at)).toEqual(state)
    expect(validateVectors(ephemeris, id, at + 2500)).toEqual(ephemeris)
    expect(() => validateVectors(state, id, at + 1)).toThrow('Extrapolation')
    expect(() => validateVectors(ephemeris, id, at - 1)).toThrow('outside')
    expect(() => validateVectors(ephemeris, id, at + 5001)).toThrow('outside')
  })

  it('rejects unsupported frames, SI and ambiguous unit conventions, unsorted or nonfinite states', () => {
    for (const variant of [
      { frame: 'ITRF' },
      { frame: 'GCRF' },
      { frame: undefined },
      { center: 'SUN' },
      { timeSystem: 'TAI' },
      { positionUnit: 'm' },
      { velocityUnit: 'm/s' },
      { validUntil: at - 1 },
      { samples: [] },
      { samples: [{ ...state.samples[0], position: { x: Number.NaN, y: 0, z: 0 } }] },
      { samples: [{ ...state.samples[0], position: { x: 0, y: 0, z: 0 } }] },
      { samples: [{ ...state.samples[0], velocity: { x: 0, y: Infinity, z: 0 } }] },
      { kind: 'ephemeris', samples: [...ephemeris.samples].reverse() },
      { kind: 'ephemeris', samples: [...state.samples, ...state.samples] },
    ])
      expect(() => validateVectors({ ...state, ...variant }, id, at)).toThrow()
  })

  it('checks a known historical TLE without treating it as a provider response', () => {
    const { tle } = JSON.parse(readFileSync('leo-to-geo-brief/iss-check.json', 'utf8'))
    expect(validateLegacyElements(tle, '25544')).toEqual(tle)
    expect(() => validateLegacyElements(tle, '1')).toThrow('Wrong TLE identity')
    expect(() => validateLegacyElements([tle[0]], '25544')).toThrow()
    expect(() => validateLegacyElements([`${tle[0].slice(0, -1)}4`, tle[1]], '25544')).toThrow(
      'checksum',
    )
  })
})

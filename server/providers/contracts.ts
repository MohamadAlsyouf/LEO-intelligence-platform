import type { GPRecord, Id, State } from '../../src/shared'

export interface Access {
  provider: 'CelesTrak' | 'CelesTrak + SatTrack' | 'LeoLabs'
  status: 'configured' | 'unconfigured'
  readOnly: true
  capabilities: {
    bulkGP: boolean
    searchByNorad: boolean
    state: boolean
    tle: boolean
    ephemeris: boolean
  }
  permissions: {
    display: 'local' | 'none'
    localCache: boolean
    redistribute: false
  }
}

export type OrbitData =
  | { kind: 'sgp4'; record: GPRecord }
  | {
      kind: 'state' | 'ephemeris'
      providerId: string
      frame: 'TEME'
      center: 'EARTH'
      timeSystem: 'UTC'
      positionUnit: 'km'
      velocityUnit: 'km/s'
      validFrom: number
      validUntil: number
      samples: State[]
    }

export interface Identity {
  noradId: Id
  providerId: string
}

export class ProviderError extends Error {
  constructor(
    readonly code: 'unconfigured' | 'unsupported' | 'invalid' | 'transport' | 'http' | 'paused',
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'ProviderError'
  }
}

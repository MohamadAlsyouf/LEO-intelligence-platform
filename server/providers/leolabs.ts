import { norad } from '../../src/catalog/gp'
import { validateTLE } from '../../src/catalog/tle'
import type { Id, State, Vec } from '../../src/shared'
import { type Access, type Identity, type OrbitData, ProviderError } from './contracts'

type VectorData = Exclude<OrbitData, { kind: 'sgp4' }>
type TLE = readonly [string, string]

interface LicensedReader {
  readonly access: Access
  searchByNorad(id: Id): Promise<Identity>
  state(providerId: string, t: number): Promise<VectorData>
  tle(providerId: string, stateId: string): Promise<TLE>
  ephemeris(providerId: string, start: number, end: number): Promise<VectorData>
}

async function unavailable(): Promise<never> {
  throw new ProviderError(
    'unconfigured',
    'LeoLabs access is unconfigured. A licensed contract is required.',
  )
}

// No transport or inferred wire schema. Only explicitly authorized read paths
// can eventually replace these gates. There is no collection fan-out method.
export const leoLabs: LicensedReader = {
  access: {
    provider: 'LeoLabs',
    status: 'unconfigured',
    readOnly: true,
    capabilities: { bulkGP: false, searchByNorad: false, state: false, tle: false, ephemeris: false },
    permissions: { display: 'none', localCache: false, redistribute: false },
  },
  searchByNorad: unavailable,
  state: unavailable,
  tle: unavailable,
  ephemeris: unavailable,
}

// The validation below is for the normalized, server-internal contract only.
// It makes no claim about LeoLabs response fields, versions or availability.
export function validateIdentity(value: unknown, expectedNorad: Id): Identity {
  const v = value as Partial<Identity> | null
  if (
    v?.noradId !== expectedNorad ||
    !v.providerId ||
    typeof v.providerId !== 'string' ||
    !v.providerId.trim() ||
    v.providerId.length > 128 ||
    norad(v.noradId) !== v.noradId
  ) {
    throw new ProviderError('invalid', 'Unresolved catalog identity')
  }
  return { providerId: v.providerId, noradId: v.noradId }
}

export function validateLegacyElements(value: unknown, expectedNorad: Id): TLE {
  if (!Array.isArray(value) || value.length !== 2)
    throw new ProviderError('invalid', 'Expected a TLE pair')
  validateTLE(value[0], value[1])
  if (norad(value[0].slice(2, 7)) !== expectedNorad)
    throw new ProviderError('invalid', 'Wrong TLE identity')
  return [value[0], value[1]]
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15
}

function vector(value: Vec): Vec {
  if (!value || ![value.x, value.y, value.z].every(Number.isFinite)) {
    throw new ProviderError('invalid', 'Expected a finite 3-vector')
  }
  return { x: value.x, y: value.y, z: value.z }
}

export function validateVectors(value: unknown, expectedProviderId: string, at: number): VectorData {
  const v = value as Partial<VectorData> | null
  if (
    (v?.kind !== 'state' && v?.kind !== 'ephemeris') ||
    !expectedProviderId ||
    v.providerId !== expectedProviderId ||
    v.frame !== 'TEME' ||
    v.center !== 'EARTH' ||
    v.timeSystem !== 'UTC' ||
    v.positionUnit !== 'km' ||
    v.velocityUnit !== 'km/s'
  ) {
    throw new ProviderError('unsupported', 'Unsupported state identity, frame, time system or units')
  }
  if (
    !validTime(at) ||
    !validTime(v.validFrom) ||
    !validTime(v.validUntil) ||
    at < v.validFrom ||
    at > v.validUntil ||
    !Array.isArray(v.samples) ||
    (v.kind === 'state' ? v.samples.length !== 1 : v.samples.length < 2) ||
    v.samples.length > 100_000
  ) {
    throw new ProviderError('invalid', 'Missing samples or requested time outside data validity')
  }
  const samples: State[] = []
  let previous = Number.NEGATIVE_INFINITY
  for (const sample of v.samples) {
    if (
      !validTime(sample?.t) ||
      sample.t <= previous ||
      sample.t < v.validFrom ||
      sample.t > v.validUntil
    ) {
      throw new ProviderError('invalid', 'Unordered or invalid state epoch')
    }
    const position = vector(sample.position)
    const velocity = vector(sample.velocity)
    const radius = Math.hypot(position.x / 6378.137, position.y / 6378.137, position.z / 6356.7523142)
    if (!Number.isFinite(radius) || radius <= 1) {
      throw new ProviderError('invalid', 'State position inside Earth')
    }
    samples.push({ t: sample.t, position, velocity })
    previous = sample.t
  }
  if (at < samples[0].t || at > previous) {
    throw new ProviderError('unsupported', 'Extrapolation from state samples is disabled')
  }
  return {
    kind: v.kind,
    providerId: expectedProviderId,
    frame: v.frame,
    center: v.center,
    timeSystem: v.timeSystem,
    positionUnit: v.positionUnit,
    velocityUnit: v.velocityUnit,
    validFrom: v.validFrom,
    validUntil: v.validUntil,
    samples,
  }
}

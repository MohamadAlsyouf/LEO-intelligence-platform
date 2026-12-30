import type { Category } from '../shared'

export type Operation = 'active' | 'inactive' | 'unknown'

export interface OperationInfo {
  readonly operation: Operation
  readonly label: string
  readonly description: string
}

// SATCAT OPS_STATUS_CODE is independent of DATA_STATUS_CODE, the orbital
// elements and the groups that happened to supply them.
// https://celestrak.org/satcat/satcat-format.php
// https://celestrak.org/satcat/status.php
const codes = {
  '+': {
    operation: 'active',
    label: 'Operational',
    description:
      'The payload serves its mission. Passive satellites can be active without power or radio links.',
  },
  '-': {
    operation: 'inactive',
    label: 'Nonoperational',
    description: 'The payload is out of service. It may still be in orbit.',
  },
  P: {
    operation: 'active',
    label: 'Partially operational',
    description: 'The payload performs part of its primary mission or carries out secondary tasks.',
  },
  B: {
    operation: 'active',
    label: 'Backup or standby',
    description: 'A previously operational satellite is held in reserve. CelesTrak counts it as active.',
  },
  S: {
    operation: 'active',
    label: 'Spare',
    description: 'A new satellite awaits full activation. CelesTrak counts it as active.',
  },
  X: {
    operation: 'active',
    label: 'Extended mission',
    description: 'The payload continues working beyond its original mission.',
  },
  D: {
    operation: 'inactive',
    label: 'Decayed or deorbited',
    description:
      'The catalog reports that this payload left orbit. Its earlier elements describe a past orbit.',
  },
  '?': {
    operation: 'unknown',
    label: 'Unknown',
    description: 'The source explicitly marks the operational status as unknown.',
  },
} as const satisfies Record<string, OperationInfo>

export type OperationCode = keyof typeof codes

const unavailable: OperationInfo = {
  operation: 'unknown',
  label: 'Status unavailable',
  description: 'This record supplies no recognized operational status code.',
}

/** Keep the explicit unknown marker distinct from older records without a status. */
export function operationCode(raw: unknown): OperationCode | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  // Only ASCII letters may be case-folded into SATCAT codes.
  if (value.length !== 1 || value.charCodeAt(0) > 127) return null
  const code = value.toUpperCase()
  return Object.hasOwn(codes, code) ? (code as OperationCode) : null
}

export function operationInfo(raw: unknown): OperationInfo {
  const code = operationCode(raw)
  return code === null ? unavailable : codes[code]
}

/** An unknown payload status is distinct from a category with no applicable mission status. */
export function operationOf(entry: { category: Category; ops?: string | null }): Operation | null {
  return entry.category === 'Payload' ? operationInfo(entry.ops).operation : null
}

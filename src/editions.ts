import { MAX_RECORDS } from './catalog/gp'
import { PUBLIC_ID } from './catalog/snapshot'
import { categories, type Category } from './shared'

/** A public file kept by the local service. All times are UTC milliseconds. */
export type Edition = {
  id: string
  generated: number
  valid: number
}

export type RecordIdentity = {
  id: string
  designator: string | null
  name: string
  category: Category
  provisional: boolean
  epoch: number
}

export type Change = RecordIdentity & {
  /** Directory state in the release without orbital elements. */
  state: 'unplaced' | 'decayed' | 'other' | 'absent' | 'unconfirmed'
}

export type EditionMatch = RecordIdentity & { snapshot: string }
export type ChangeSet = { total: number; rows: Change[] }
export type EditionComparison = {
  from: string
  to: string
  added: ChangeSet
  removed: ChangeSet
  epochs: { newer: number; older: number; same: number; excluded: number }
  /** Subset of the exact counts above. Omitted when no epoch moved by less than 1 s. */
  subsecond?: { newer: number; older: number }
}
export type EditionHistory = {
  editions: Edition[]
  comparison: EditionComparison | null
  matches?: EditionMatch[]
}

export const replayInstant = (t: number) =>
  Number.isFinite(t) && t >= Date.UTC(1957, 0) && t < Date.UTC(2200, 0)
type Identity = Pick<RecordIdentity, 'id' | 'designator' | 'category'> & { provisional?: boolean }
export function samePiece(a: Identity, b: Identity) {
  return (
    !a.provisional &&
    !b.provisional &&
    a.id === b.id &&
    a.category === b.category &&
    a.designator !== null &&
    /^\d{4}-\d{3}[A-Z]{1,4}$/.test(a.designator) &&
    a.designator === b.designator
  )
}
const label = (s: string, length: number) =>
  typeof s === 'string' &&
  s.trim().length > 0 &&
  s.length <= length &&
  !/[\p{Cc}\p{Bidi_Control}]/u.test(s)

function validTrack(row: RecordIdentity) {
  return (
    row &&
    typeof row.id === 'string' &&
    /^[1-9]\d{0,8}$/.test(row.id) &&
    label(row.name, 160) &&
    (row.designator === null || label(row.designator, 40)) &&
    categories.includes(row.category) &&
    typeof row.provisional === 'boolean' &&
    replayInstant(row.epoch)
  )
}

function changes(group: ChangeSet, limit: number) {
  return (
    group &&
    Number.isSafeInteger(group.total) &&
    group.total >= 0 &&
    group.total <= limit &&
    Array.isArray(group.rows) &&
    group.rows.length === Math.min(12, group.total) &&
    group.rows.every(
      (r) =>
        validTrack(r) &&
        (r.state === 'absent' ||
          r.state === 'unconfirmed' ||
          (samePiece(r, r) && ['decayed', 'other', 'unplaced'].includes(r.state))),
    ) &&
    new Set(group.rows.map((r) => r.id)).size === group.rows.length
  )
}

function consistent(rows: ChangeSet, id: string, track?: EditionMatch, other?: EditionMatch) {
  const sample = rows.rows.find((row) => row.id === id)
  if (!track || other) return !sample
  // A real change may be outside the capped list. If it is shown, the
  // single-object lookup and the edition summary must describe one record.
  if (!sample) return rows.total > rows.rows.length
  return (
    sample.category === track.category &&
    sample.designator === track.designator &&
    sample.name === track.name &&
    sample.provisional === track.provisional &&
    sample.epoch === track.epoch
  )
}

/** Descriptions are hints. The worker separately verifies the requested file before replay. */
export function decodeHistory(value: unknown, object?: string): EditionHistory {
  const data = value as EditionHistory
  if (!Array.isArray(data?.editions) || data.editions.length > 3) throw Error('Invalid editions')
  const seen = new Set<string>()
  let last = Infinity
  for (const e of data.editions) {
    if (
      !e ||
      typeof e.id !== 'string' ||
      !PUBLIC_ID.test(e.id) ||
      seen.has(e.id) ||
      !replayInstant(e.generated) ||
      last < e.generated ||
      !Number.isSafeInteger(e.valid) ||
      e.valid < 1 ||
      e.valid > MAX_RECORDS
    )
      throw Error('Invalid edition')
    last = e.generated
    seen.add(e.id)
  }
  const [to, from] = data.editions
  const c = data.comparison
  if (
    from
      ? !c ||
        c.from !== from.id ||
        c.to !== to.id ||
        !changes(c.added, to.valid) ||
        !changes(c.removed, from.valid) ||
        to.valid - from.valid !== c.added.total - c.removed.total ||
        c.added.rows.some((r) => c.removed.rows.some((other) => r.id === other.id))
      : c !== null
  )
    throw Error('Invalid comparison')
  if (c) {
    const counts = c.epochs
    if (
      !counts ||
      ![counts.newer, counts.older, counts.same, counts.excluded].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      counts.newer + counts.older + counts.same + counts.excluded !== to.valid - c.added.total
    )
      throw Error('Invalid epoch comparison')
    const small = c.subsecond
    if (
      small !== undefined &&
      (!small ||
        ![small.newer, small.older].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        small.newer > counts.newer ||
        small.older > counts.older)
    )
      throw Error('Invalid subsecond comparison')
  }
  const matches = data.matches
  if (
    object
      ? !Array.isArray(matches) ||
        matches.length > seen.size ||
        !matches.every((r) => validTrack(r) && r.id === object && seen.delete(r.snapshot))
      : matches !== undefined
  )
    throw Error('Invalid object history')
  if (object && matches && c) {
    const next = matches.find((r) => r.snapshot === c.to)
    const previous = matches.find((r) => r.snapshot === c.from)
    if (!consistent(c.added, object, next, previous) || !consistent(c.removed, object, previous, next))
      throw Error('Inconsistent object history')
  }
  return data
}

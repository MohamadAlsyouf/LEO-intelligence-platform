import { ArrowUpRight, ChevronDown, History } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { provisional } from '../catalog/origins'
import type { Atlas } from '../core/atlas'
import { clean } from '../core/filters'
import { count, utc } from '../core/policy'
import {
  decodeHistory,
  samePiece,
  type ChangeSet,
  type Edition,
  type EditionHistory,
  type RecordIdentity,
} from '../editions'
import { createOrbit, sampleAt } from '../physics'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import type { CatalogListing, Manifest } from '../shared'
import './editions.css'

type Props = { a: Atlas; manifest: Manifest; row?: CatalogListing }
type Open = (edition: Edition, target?: RecordIdentity) => void
const states = {
  unplaced: 'listed without elements',
  decayed: 'listed as reentered',
  absent: 'no directory entry',
  unconfirmed: 'same number, identity unconfirmed',
  other: 'other directory record',
}

function Changes({
  group,
  edition,
  added,
  open,
}: {
  group: ChangeSet
  edition: Edition
  added?: boolean
  open: Open
}) {
  if (!group.total) return null
  return (
    <div className="edition-changes">
      <strong>
        {added ? 'Gained elements' : 'Lost elements'} · {count(group.total)}
      </strong>
      {group.total > group.rows.length && <p>Showing the first {group.rows.length} records</p>}
      {group.rows.map((r) => (
        <button key={r.id} type="button" className="edition-action" onClick={() => open(edition, r)}>
          <img alt="" width={30} height={30} src={hardwareImage(hardwareKind(r))} />
          <span>
            <b>{r.name}</b>
            <small>
              {r.category} · {r.provisional ? 'Temporary' : 'NORAD'} {r.id}
            </small>
            <small>
              {added ? 'Prior edition' : 'Next edition'} · {states[r.state]}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </button>
      ))}
    </div>
  )
}

function HistoryList({
  data,
  open,
  manifest,
  row,
}: Pick<Props, 'manifest' | 'row'> & { data: EditionHistory; open: Open }) {
  const { editions, comparison, matches } = data
  if (row) {
    const earlier = editions.filter((e) => e.generated < manifest.generated && e.id !== manifest.id)
    const result = earlier.flatMap((e) => {
      const record = matches?.find((r) => r.snapshot === e.id && samePiece(r, row))
      return record ? [{ edition: e, record }] : []
    })
    if (!result.length)
      return (
        <p role="status">
          {earlier.length
            ? 'No earlier orbit with a matching NORAD number, designator and object type was found.'
            : 'There are no earlier editions in this local cache.'}
        </p>
      )
    return (
      <>
        <p>
          Matched by NORAD number, designator and object type. Opening a saved orbit pauses the globe at
          its element epoch.
        </p>
        {result.map(({ edition, record }) => (
          <button
            type="button"
            key={edition.id}
            className="edition-action"
            onClick={() => open(edition, record)}
          >
            <span>
              <b>View earlier orbit</b>
              <small>Epoch · {utc(record.epoch)}</small>
              <small>Edition · {utc(edition.generated)}</small>
            </span>
            <ArrowUpRight size={16} />
          </button>
        ))}
      </>
    )
  }
  if (!editions.length) return <p role="status">This service has no saved public editions.</p>
  const [latest, prior] = editions
  return (
    <>
      <p>Open a local edition paused at publication time. This service keeps up to three editions.</p>
      {editions.map((e) => (
        <button key={e.id} className="edition-action" type="button" onClick={() => open(e)}>
          <span>
            <b>{utc(e.generated)}</b>
            <small>
              {count(e.valid)} tracks{e.id === manifest.id ? ' · In view' : ''}
            </small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ))}
      {comparison && (
        <div className="edition-delta">
          <h3>Changes in the last two editions</h3>
          <dl className="epoch-totals">
            <div>
              <dt>Newer</dt>
              <dd>{count(comparison.epochs.newer)}</dd>
            </div>
            <div>
              <dt>Older</dt>
              <dd>{count(comparison.epochs.older)}</dd>
            </div>
            <div>
              <dt>Same epoch</dt>
              <dd>{count(comparison.epochs.same)}</dd>
            </div>
          </dl>
          {comparison.subsecond && (
            <p>
              Shifts under one second · {count(comparison.subsecond.newer)} newer,{' '}
              {count(comparison.subsecond.older)} older. Included above.
            </p>
          )}
          <p>
            Epoch is the reference time of an orbit estimate.{' '}
            {comparison.epochs.excluded > 0 && (
              <>
                We skipped {count(comparison.epochs.excluded)} shared{' '}
                {comparison.epochs.excluded === 1 ? 'number' : 'numbers'} without a confirmed match.
              </>
            )}
          </p>
          {comparison.added.total || comparison.removed.total ? (
            <>
              <p>
                Choose an object to open its orbit at epoch. Removal alone cannot confirm reentry.
                Temporary numbers may be reassigned.
              </p>
              <Changes group={comparison.added} edition={latest} added open={open} />
              <Changes group={comparison.removed} edition={prior} open={open} />
            </>
          ) : (
            <p>Both editions list the same tracking numbers. The orbital elements may have changed.</p>
          )}
        </div>
      )}
    </>
  )
}

function OpenHistory({ a, manifest, row, retry }: Props & { retry: () => void }) {
  const [data, setData] = useState<EditionHistory>()
  const [error, setError] = useState('')
  const cancel = useRef<(() => void) | undefined>(undefined)
  const object = row?.id
  useLayoutEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 25_000)
    let active = true
    void (async () => {
      try {
        // StrictMode may immediately replace the mount that initiated a lookup.
        await Promise.resolve()
        if (!active) return
        const reply = await fetch(
          object ? `/api/editions?object=${encodeURIComponent(object)}` : '/api/editions',
          { signal: controller.signal, cache: 'no-store', redirect: 'error' },
        )
        if (reply.status === 403) {
          if (active) setError('Saved editions are available only on the local service.')
          return
        }
        if (!reply.ok || Number(reply.headers.get('content-length')) > 65536) throw Error()
        const value = decodeHistory(await reply.json(), object)
        if (active) {
          setData(value)
          // A publication can land between the last service poll and this lookup.
          if (value.editions[0] && (!a.s.latest || a.s.latest.generated < value.editions[0].generated))
            void a.refresh()
        }
      } catch {
        if (active) setError('Could not read saved editions from the local service.')
      } finally {
        clearTimeout(timer)
      }
    })()
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
      cancel.current?.()
      cancel.current = undefined
    }
  }, [a, object])
  const open: Open = (edition, target) => {
    if (a.s.manifest?.id !== manifest.id || a.s.busy) return
    const t = target?.epoch ?? edition.generated
    const { layers, prefs } = a.s
    const scene = {
      v: 1 as const,
      t,
      snapshot: edition.id,
      selection: target?.id,
      filters: clean('all'),
      layers: { ...layers, color: 'category' as const },
      frame: prefs.frame,
      units: prefs.units,
    }
    cancel.current = a.replay(scene, {
      accept(m, pop) {
        if (
          m.kind !== 'public' ||
          m.id !== edition.id ||
          m.generated !== edition.generated ||
          m.valid !== edition.valid
        )
          return false
        if (!target) return true
        const entry = pop.entries[pop.indices.get(target.id) ?? -1]
        if (
          !entry ||
          entry.id !== target.id ||
          entry.name !== target.name ||
          entry.epoch !== target.epoch ||
          entry.category !== target.category ||
          entry.designator !== target.designator ||
          provisional(entry) !== target.provisional
        )
          return false
        try {
          return Boolean(sampleAt(createOrbit(entry), t))
        } catch {
          return false
        }
      },
      fail() {
        setError('That edition or orbit is unavailable. Your current view is unchanged.')
      },
    })
  }
  return (
    <div className="edition-list">
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={retry}>
            Check again
          </button>
        </>
      ) : !data ? (
        <p role="status">Checking saved editions…</p>
      ) : a.s.busy ? (
        <p role="status">Verifying edition and computing positions…</p>
      ) : (
        <HistoryList data={data} manifest={manifest} row={row} open={open} />
      )}
    </div>
  )
}

export function Editions(props: Props) {
  const [expanded, toggle] = useState(false)
  const [attempt, retry] = useState(0)
  // The public site serves the current catalog only. History is a local service feature.
  if (props.a.publicCatalogOnly) return null
  return (
    <div className="editions">
      <button
        className="edition-trigger"
        type="button"
        aria-expanded={expanded}
        onClick={() => toggle((v) => !v)}
      >
        <History size={17} />
        {props.row ? 'Check earlier editions' : 'Saved editions'}
        <ChevronDown size={15} />
      </button>
      {expanded && (props.row || !props.a.s.workspace) && (
        <OpenHistory key={attempt} {...props} retry={() => retry((n) => n + 1)} />
      )}
    </div>
  )
}

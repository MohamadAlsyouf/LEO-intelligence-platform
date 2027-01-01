import { missionHistory } from '../catalog/missionHistory'
import { MissionHistory } from './MissionHistory'
import { elementSources, provisional } from '../catalog/origins'
import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Database,
  Earth,
  History,
  ListFilter,
  Orbit,
  ScanLine,
  Search,
  X,
} from 'lucide-react'
import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { attribution } from '../attribution'
import { catalogSource } from '../attribution/sources'
import { type Operation, operationInfo, operationOf } from '../catalog/operations'
import { searchIndex, searchMatches } from '../controls/search'
import { count, date, inSpan, utc } from '../core/policy'
import { orbitTags } from '../physics/regimes'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import { type CatalogListing, categories, type Category, type Entry } from '../shared'
import type { WorkProps } from './Workspace'
import { Editions } from './Editions'
import './directory.css'

type Row = Entry | CatalogListing
type Activity = Operation | '' | 'ended' | 'silent'
type Scope = CatalogListing['state'] | 'tracked' | 'earth' | 'all'
const scopes = [
  ['earth', 'Earth orbit', Earth],
  ['tracked', 'Tracked', ScanLine],
  ['unplaced', 'Unplaced', CircleDashed],
  ['decayed', 'Reentered', History],
  ['other', 'Other', Orbit],
  ['all', 'All records', Database],
] as const
const notes: Record<Scope, string> = {
  earth: 'Earth orbit includes tracked objects and those listed without usable orbital elements.',
  tracked:
    'Orbital elements let LEO to GEO model a path. Payload activity comes from a separate catalog field.',
  unplaced:
    'The catalog lists these objects in Earth orbit. This snapshot lacks usable elements to plot them.',
  decayed: 'Historical records of orbital decay or deorbit. Dates come from the satellite catalog.',
  other: 'These records include objects outside Earth orbit and objects docked to another vehicle.',
  all: 'Search spans Earth orbit, reentry history and other catalog records. Counts reflect your filters.',
}
const labels = { tracked: 'Tracked', unplaced: 'Unplaced', decayed: 'Reentered', other: 'Other' }
const byId = (a: Row, b: Row) => Number(a.id) - Number(b.id)
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const orders = {
  number: byId,
  descending: (a: Row, b: Row) => byId(b, a),
  name: (a: Row, b: Row) => collator.compare(a.name, b.name) || byId(a, b),
  launch: (a: Row, b: Row) =>
    collator.compare(a.designator ?? '\uffff', b.designator ?? '\uffff') || byId(a, b),
}
const pageSize = 25

const centers: Record<string, string> = {
  EA: 'Earth',
  AS: 'Asteroid',
  CO: 'Comet',
  EL1: 'Earth L1',
  EL2: 'Earth L2',
  EM: 'Earth–Moon barycenter',
  JU: 'Jupiter',
  MA: 'Mars',
  ME: 'Mercury',
  MO: 'Moon',
  NE: 'Neptune',
  PL: 'Pluto',
  SA: 'Saturn',
  SS: 'Solar system escape',
  SU: 'Sun',
  UR: 'Uranus',
  VE: 'Venus',
}
const paths: Record<string, string> = { ORB: 'Orbit', LAN: 'Landing', IMP: 'Impact', DOC: 'Docked' }
const missing = { NEA: 'No elements available', NIE: 'No initial elements', NCE: 'No current elements' }

function Facts({ row, source, a, s, time }: WorkProps & { row: Row; source: string; time: number }) {
  const tracked = 'epoch' in row
  const details = useMemo(() => s.manifest && attribution(row, s.manifest.kind), [row, s.manifest])
  const relation = details?.organizationRole
  const status = row.category === 'Payload' && operationInfo(row.ops)
  const temporary = tracked && s.manifest?.kind === 'public' && provisional(row)
  const origin = tracked && row.elementSource
  const originLabel = origin ? elementSources[origin] : s.manifest?.source
  const fact = (title: string, value?: string | null) =>
    value && (
      <div>
        <dt>{title}</dt>
        <dd>{value}</dd>
      </div>
    )
  return (
    <div className="dir-facts">
      <dl>
        {fact('Also listed as', row.alternateName)}
        {fact('Designator', temporary ? 'Provisional track' : (row.designator ?? 'Unavailable'))}
        {fact('Catalog source', row.owner && row.owner !== source ? `${source} · ${row.owner}` : source)}
        {details?.fragmentParent &&
          fact(
            details.fragmentParent.kind === 'stage' ? 'Parent rocket stage' : 'Parent spacecraft',
            `${details.fragmentParent.name} · NORAD ${details.fragmentParent.id}`,
          )}
        {row.category === 'Rocket body' &&
          details?.lineage !== (row.evidence?.kind === 'vehicle' ? row.evidence.name : null) &&
          fact('Vehicle family', details?.lineage?.split(' · ')[0])}
        {row.evidence?.kind === 'vehicle' && fact('Stage · GCAT', row.evidence.name)}
        {relation &&
          relation !== 'catalog' &&
          fact(
            relation === 'vehicle' ? 'Vehicle association' : 'Mission association',
            details?.organization?.name,
          )}
        {tracked ? (
          <>
            {fact('Elements', originLabel)}
            {fact('Element epoch', utc(row.epoch))}
            {fact('Orbit tags', orbitTags(row).join(' · '))}
            {fact('Inclination', `${row.inclination.toFixed(2)}°`)}
          </>
        ) : (
          <>
            {fact('Launch', row.launch)}
            {fact(
              row.orbitType === 'LAN' ? 'Landing' : row.orbitType === 'IMP' ? 'Impact' : 'Decay',
              row.decay,
            )}
            {fact(
              row.orbitType === 'DOC' ? 'Docked to' : 'Orbit center',
              row.center && (row.orbitType === 'DOC' ? `NORAD ${row.center}` : centers[row.center]),
            )}
            {fact('Center code', row.center)}
            {fact('Catalog event', row.orbitType && (paths[row.orbitType] ?? row.orbitType))}
            {row.dataStatus &&
              fact('SATCAT data status', `${missing[row.dataStatus]} (${row.dataStatus})`)}
          </>
        )}
      </dl>
      {details &&
        (details.lineage ||
          row.evidence?.kind === 'uncertain' ||
          (relation && relation !== 'catalog')) && (
          <details className="dir-evidence">
            <summary>
              {row.evidence?.kind === 'uncertain'
                ? 'Why the parent is uncertain'
                : 'How this link was identified'}
            </summary>
            <p>{details.note}</p>
            {details.sources.map(({ url, label }) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {label} <ArrowUpRight size={14} />
              </a>
            ))}
          </details>
        )}
      {temporary && (
        <p>
          Analysts can reassign this number. A saved scene links to this edition while the snapshot
          remains available.
        </p>
      )}
      {status && (
        <p>
          <strong>
            {status.label}
            {row.ops && ` (${row.ops})`}
          </strong>{' '}
          · {status.description}
        </p>
      )}
      <MissionHistory row={row} manifest={s.manifest} />
      <p>
        {tracked
          ? inSpan(row.epoch, time)
            ? 'Opening the inspector clears globe filters. Positions depend on the selected UTC and the element epoch.'
            : 'The selected time is more than 14 days from epoch. Open the inspector and choose “Go to element epoch”.'
          : row.state === 'decayed'
            ? 'This is a historical record. The catalog no longer lists the object in orbit.'
            : row.state === 'unplaced'
              ? row.dataStatus
                ? 'No usable orbital elements are available here. A catalog entry alone cannot give a position.'
                : 'No usable orbital elements are available here. An object can remain in the catalog for years after routine tracking ends.'
              : 'LEO to GEO has no separate Earth orbit to display for this object.'}
      </p>
      {!tracked && row.state === 'unplaced' && row.designator && s.manifest?.kind === 'public' && (
        <Editions key={s.manifest.id + row.id} a={a} manifest={s.manifest} row={row} />
      )}
    </div>
  )
}

export function Directory({
  a,
  s,
  initialQuery = '',
  preserveFocus,
}: WorkProps & { initialQuery?: string }) {
  const title = useRef<HTMLHeadingElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const detail = useRef<HTMLLIElement>(null)
  const [input, setInput] = useState(initialQuery)
  const initial = s.workspace?.page === 'directory' ? s.workspace.unplaced : undefined
  const [chosen, setScope] = useState<Scope | undefined>(initial ? 'unplaced' : undefined)
  const [category, setType] = useState<Category | ''>(initial?.category ?? '')
  const [activity, setActivity] = useState<Activity>(initial?.operation ?? '')
  const [owner, setOwner] = useState('')
  const [sort, setSort] = useState<keyof typeof orders | ''>('')
  const [expanded, expand] = useState<string>()
  const [requestedPage, setPage] = useState(0)
  const term = useDeferredValue(input.trim())
  const scope = chosen ?? (term ? 'all' : 'earth')
  const simulated = s.manifest?.kind === 'demo' || s.manifest?.kind === 'benchmark'
  const records = useMemo(() => [...s.entries, ...s.directory].sort(byId), [s.entries, s.directory])
  const sources = useMemo(() => {
    const names = new Map<string, string>()
    for (const { owner } of records) {
      if (!owner || names.has(owner)) continue
      const entity = simulated ? null : catalogSource(owner)
      names.set(owner, entity && entity.kind !== 'unknown' ? entity.name : owner)
    }
    return names
  }, [records, simulated])
  // Local files can supply a different code on every row. Keep the DOM bounded.
  const sourceOptions = useMemo(
    () => (sources.size > 500 ? null : [...sources].sort((a, b) => collator.compare(a[1], b[1]))),
    [sources],
  )
  // Reuse the atlas alias and exact-ID priorities, without its eight-result preview cap.
  const matches = useMemo(
    () =>
      term
        ? searchMatches(searchIndex(records), term, records.length).map(({ index }) => records[index])
        : records,
    [records, term],
  )
  const { totals, results } = useMemo(() => {
    const totals = { all: 0, earth: 0, tracked: 0, unplaced: 0, decayed: 0, other: 0 }
    const results: Row[] = []
    for (const row of matches) {
      if (category && row.category !== category) continue
      if (activity === 'ended' || activity === 'silent') {
        if (activity === 'silent' && row.ops) continue
        if (!missionHistory(row, s.manifest)) continue
      } else if (activity && operationOf(row) !== activity) continue
      if (owner && (row.owner ?? '—') !== owner) continue
      const state = 'state' in row ? row.state : 'tracked'
      const earth = state === 'tracked' || state === 'unplaced'
      totals.all++
      totals[state]++
      if (earth) totals.earth++
      if (scope === 'all' || scope === state || (scope === 'earth' && earth)) results.push(row)
    }
    if (sort) results.sort(orders[sort])
    return { totals, results }
  }, [matches, scope, category, activity, owner, sort, s.manifest])

  useLayoutEffect(() => {
    if (!preserveFocus?.()) title.current?.focus({ preventScroll: true })
  }, [preserveFocus])
  useLayoutEffect(() => {
    if (expanded) detail.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded])
  const pages = Math.max(1, Math.ceil(results.length / pageSize))
  const page = Math.min(requestedPage, pages - 1)
  const start = page * pageSize
  const filtered = Boolean(input || category || owner || activity || sort || scope !== 'earth')
  function change(next = 0) {
    setPage(next)
    expand(undefined)
    if (list.current) list.current.scrollTop = 0
  }
  function move(next: number) {
    change(Math.max(0, Math.min(pages - 1, next)))
    if (scroll.current && list.current && scroll.current.scrollTop > 0) {
      const top = list.current.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top
      if (top < 0) scroll.current.scrollTop += top
    }
  }
  function reset() {
    setType('')
    setOwner('')
    setActivity('')
    setSort('')
    setInput('')
    setScope(undefined)
    change()
    if (scroll.current) scroll.current.scrollTop = 0
  }
  const activeTime = s.members.instant || a.t
  return (
    <div className="directory" ref={scroll}>
      <div className="dir-top">
        <div>
          <h1 tabIndex={-1} ref={title}>
            Object directory
          </h1>
          <p className="small">
            {s.manifest?.source ?? 'Loading catalog'} · {count(records.length)}{' '}
            {records.length === 1 ? 'record' : 'records'}
          </p>
        </div>
        <div className="dir-search">
          <Search size={18} />
          <input
            type="search"
            aria-label="Search directory by name, NORAD ID or designator"
            placeholder="Name, NORAD ID or designator"
            autoComplete="off"
            spellCheck={false}
            ref={search}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              change()
            }}
          />
          {input && (
            <button
              type="button"
              className="icon"
              aria-label="Clear directory search"
              onClick={() => {
                setInput('')
                change()
                search.current?.focus()
              }}
            >
              <X size={17} />
            </button>
          )}
        </div>
      </div>
      <div>
        {s.manifest?.catalog && (
          <fieldset className="dir-scopes" aria-label="Directory coverage">
            {scopes.map(([key, name, Icon]) => (
              <button
                type="button"
                key={key}
                aria-pressed={scope === key}
                onClick={() => {
                  setScope(key)
                  change()
                }}
              >
                <span>
                  <Icon size={16} />
                  {name}
                </span>
                <strong>{count(totals[key])}</strong>
              </button>
            ))}
          </fieldset>
        )}
        <p className="dir-note">
          {!s.manifest?.catalog
            ? 'All objects in this source are listed here, including those hidden by atlas filters.'
            : activity === 'silent'
              ? 'GCAT records an end of contact for these orbiting payloads. SATCAT supplies no status code.'
              : activity === 'ended'
                ? 'GCAT records an end of contact. Includes orbiting payloads with inactive or missing SATCAT status.'
                : activity === 'unknown'
                  ? 'SATCAT gives no status code or explicitly marks the payload status unknown (?).'
                  : notes[scope]}
        </p>
      </div>
      <fieldset className="dir-tools" aria-label="Filter and sort the directory">
        <select
          aria-label="Object type"
          value={category}
          onChange={(e) => {
            const type = e.target.value as Category | ''
            setType(type)
            if (type !== 'Payload') setActivity('')
            change()
          }}
        >
          <option value="">All types</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Payload activity"
          className={activity === 'silent' ? 'dir-contact' : undefined}
          value={activity}
          onChange={(e) => {
            const next = e.target.value as Activity
            setActivity(next)
            if (next) setType('Payload')
            change()
          }}
        >
          <option value="">Any activity</option>
          <option value="active">Active payloads</option>
          <option value="inactive">Inactive payloads</option>
          <option value="unknown">Unknown status</option>
          {s.manifest?.catalog?.satcatRows ? (
            <optgroup label="GCAT · in orbit">
              <option value="ended">End of contact</option>
              <option value="silent">No status · contact ended</option>
            </optgroup>
          ) : null}
        </select>
        {sourceOptions ? (
          <select
            aria-label="Catalog source"
            value={owner}
            onChange={(e) => {
              setOwner(e.target.value)
              change()
            }}
          >
            <option value="">All sources</option>
            <option value="—">Source unknown</option>
            {sourceOptions.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
                {name !== code && ` · ${code}`}
              </option>
            ))}
          </select>
        ) : (
          <input
            aria-label="Catalog source code"
            placeholder="Source code"
            value={owner}
            onChange={(e) => {
              setOwner(e.target.value.trim().toUpperCase())
              change()
            }}
          />
        )}
        <label className="dir-sort">
          <ArrowDownWideNarrow size={17} />
          <select
            aria-label="Sort directory"
            value={sort === 'number' && !term ? '' : sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort)
              change()
            }}
          >
            <option value="">{term ? 'Best match' : 'NORAD ↑'}</option>
            {term && <option value="number">NORAD ↑</option>}
            <option value="descending">NORAD ↓</option>
            <option value="name">Name A–Z</option>
            <option value="launch">Designator</option>
          </select>
        </label>
      </fieldset>
      <div className="dir-panel">
        <div className="dir-scroll" ref={list}>
          <div className="dir-grid dir-columns" aria-hidden="true">
            <span>Object</span>
            <span>NORAD ID</span>
            <span>Catalog source</span>
            <span>Payload status</span>
            <span>Coverage</span>
          </div>
          <ul aria-label="Directory results">
            {results.slice(start, start + pageSize).map((row) => {
              const placed = 'epoch' in row
              const temporary = placed && s.manifest?.kind === 'public' && provisional(row)
              const state = placed ? 'tracked' : row.state
              const kind = hardwareKind(row)
              const source = row.owner ? (sources.get(row.owner) ?? row.owner) : 'Unknown'
              const isOpen = expanded === row.id
              const stale = placed && !inSpan(row.epoch, activeTime)
              const status = row.category === 'Payload' ? operationInfo(row.ops) : null
              return (
                <li key={row.id} ref={isOpen ? detail : undefined} data-coverage={state}>
                  <div className="dir-line">
                    <button
                      type="button"
                      className="dir-grid dir-record"
                      aria-expanded={isOpen}
                      onClick={() => expand(isOpen ? undefined : row.id)}
                    >
                      <span className="dir-object">
                        <img alt="" src={hardwareImage(kind)} data-kind={kind} />
                        <span>
                          <strong>{row.name}</strong>
                          <small>
                            <span className="dir-compact">
                              {temporary ? 'Provisional ' : <span className="sr-only">NORAD </span>}
                              {row.id} ·{' '}
                            </span>
                            <span data-type={row.category}>{row.category}</span>
                            {placed && ` · ${orbitTags(row)[0]}`}
                          </small>
                        </span>
                      </span>
                      <span className="dir-id">
                        <span className="sr-only">NORAD </span>
                        {row.id}
                        <small>{temporary ? 'Provisional' : (row.designator ?? '—')}</small>
                      </span>
                      <span className="dir-source">
                        {source}
                        <small>{row.owner !== source && row.owner}</small>
                      </span>
                      <span className="dir-operation">{status?.label ?? '—'}</span>
                      <span className="dir-state">
                        {labels[state]}
                        <small data-stale={stale}>
                          {placed ? (
                            stale ? (
                              '±14 d limit'
                            ) : (
                              <>
                                <span className="dir-date">Epoch </span>
                                {date(row.epoch)}
                              </>
                            )
                          ) : row.state === 'decayed' ? (
                            row.decay
                          ) : row.state === 'unplaced' ? (
                            (row.dataStatus ?? 'No GP')
                          ) : (
                            row.center
                          )}
                        </small>
                      </span>
                      <ChevronDown size={16} />
                    </button>
                    {placed && (
                      <button
                        type="button"
                        className="icon dir-inspect"
                        aria-label={`Inspect ${row.name} · ${temporary ? 'Provisional' : 'NORAD'} ${row.id}`}
                        title="Open inspector and clear globe filters"
                        onClick={() => {
                          a.workspace()
                          a.select({ id: row.id, reveal: true })
                        }}
                      >
                        <span>Inspect</span>
                        <ArrowUpRight size={18} />
                      </button>
                    )}
                  </div>
                  {isOpen && <Facts row={row} a={a} s={s} time={activeTime} source={source} />}
                </li>
              )
            })}
          </ul>
          {!results.length && (
            <div className="dir-empty">
              <Search size={26} />
              <h2>{!s.manifest ? 'Loading catalog…' : 'No matching objects'}</h2>
              {totals.all > 0 ? (
                <button
                  type="button"
                  className="flat-link"
                  onClick={() => {
                    setScope('all')
                    change()
                  }}
                >
                  Show all {count(totals.all)} matching records
                </button>
              ) : (
                filtered && (
                  <button type="button" className="flat-link" onClick={reset}>
                    Reset directory
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <div className="dir-footer">
          <button
            type="button"
            className="flat-link dir-return"
            aria-label="Back to directory filters"
            title="Back to directory filters"
            onClick={() => {
              if (scroll.current) scroll.current.scrollTop = 0
              title.current?.focus({ preventScroll: true })
            }}
          >
            <ListFilter size={18} />
            <span>Filters</span>
          </button>
          <span role="status" className="micro" aria-atomic="true">
            {results.length
              ? count(start + 1) +
                '–' +
                count(Math.min(start + pageSize, results.length)) +
                ' of ' +
                count(results.length)
              : '0 results'}
          </span>
          <button type="button" className="flat-link" disabled={!filtered} onClick={reset}>
            Reset
          </button>
          <button
            type="button"
            className="icon"
            disabled={!page}
            aria-label="Previous page"
            onClick={() => move(page - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <input
            key={page}
            type="number"
            min="1"
            max={pages}
            defaultValue={page + 1}
            aria-label="Page number"
            disabled={pages < 2}
            inputMode="numeric"
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const n = e.currentTarget.valueAsNumber
              e.currentTarget.value = String(page + 1)
              if (Number.isInteger(n) && n !== page + 1) move(n - 1)
            }}
          />
          <span className="micro dir-pages">/ {count(pages)}</span>
          <button
            type="button"
            className="icon"
            disabled={page + 1 >= pages}
            aria-label="Next page"
            onClick={() => move(page + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}

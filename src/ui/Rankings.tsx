import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Database,
  Earth,
  Flag,
  Globe2,
  Landmark,
  List,
  Network,
  Orbit,
  Satellite,
  Search,
} from 'lucide-react'
import { type CSSProperties, type Ref, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Operation } from '../catalog/operations'
import { provisional } from '../catalog/origins'
import {
  type Association,
  type Dimension,
  dimensionLabels,
  dimensions,
  unassigned,
} from '../core/entities'
import { operationChoices, operationLabels, palettes } from '../core/filters'
import { count, utc } from '../core/policy'
import {
  aggregate,
  type Bucket,
  filtersForGroup,
  filtersForView,
  orbitCoverage,
  type Query,
} from '../core/rank'
import { type OrbitCode, orbitCodes, orbitInfo, orbitTags } from '../physics/regimes'
import { categoryKind, hardwareImage, hardwareKind } from '../scene/hardware'
import { type Category, categories } from '../shared'
import { Distribution } from './Distribution'
import type { WorkProps } from './Workspace'
import './rankings.css'

const icons = {
  country: Flag,
  parent: Satellite,
  company: Building2,
  agency: Landmark,
  organization: Network,
  owner: Database,
}
const objectLabels: Record<Category, string> = {
  Payload: 'Payloads',
  'Rocket body': 'Rocket bodies',
  Debris: 'Debris',
  Unknown: 'Unknown',
}

function objectCountLabel(
  total: number,
  { category, operation }: Pick<Query, 'category' | 'operation'> = {},
) {
  const object = total === 1 ? 'object' : 'objects'
  const payload = total === 1 ? 'payload' : 'payloads'
  const n = count(total)
  if (operation === 'unknown') return `${n} ${payload} with unknown status`
  if (operation) return `${n} ${operationLabels[operation].toLowerCase()} ${payload}`
  if (category === 'Payload') return `${n} ${payload}`
  if (category === 'Rocket body') return `${n} rocket ${total === 1 ? 'body' : 'bodies'}`
  if (category === 'Debris') return `${n} debris ${object}`
  if (category === 'Unknown') return `${n} ${object} of unknown type`
  return `${n} ${object}`
}

const dimensionDescription: Record<Dimension, string> = {
  country: 'Catalog countries and historical groups. Multinational sources stay separate.',
  parent:
    'Parent records distinguish spacecraft from rocket stages. Pieces from one collision can have different parents.',
  company:
    'Company associations from identified spacecraft, parent missions, vehicles and catalog codes.',
  agency: 'Civil and government agencies linked to a mission or catalog source.',
  organization:
    'Partnerships, international organizations and other catalog groups. A joint project counts once.',
  owner: 'Recorded source codes, including partnerships and codes without a country mapping.',
}
const percent = (v: number, total: number) => {
  const n = total > 0 ? (v / total) * 100 : 0
  return n > 0 && n < 0.1 ? '<0.1%' : n < 100 && n > 99.95 ? '>99.9%' : `${n.toFixed(1)}%`
}
const nameOf = (g: Bucket, by: Dimension) => g.entity?.name ?? unassigned[by]
const totalOf = (g: Bucket) => g.counts.reduce((a, b) => a + b, 0)
const keyOf = (group: Bucket) => group.entity?.id ?? null
const nameMatch = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

function Roster({
  a,
  s,
  group,
  query,
  back,
  backRef,
}: WorkProps & { group: Bucket; query: Query; back: () => void; backRef: Ref<HTMLButtonElement> }) {
  const [q, setQ] = useState('')
  const [requestedPage, go] = useState(0)
  const size = 24
  const list = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => {
    const term = nameMatch(q.trim())
    if (!term) return group.indices
    return group.indices.filter((i) => {
      const e = s.entries[i]
      return nameMatch(`${e.name} ${e.id} ${e.designator ?? ''} ${e.alternateName ?? ''}`).includes(term)
    })
  }, [q, group, s.entries])
  const pages = Math.ceil(ids.length / size)
  const page = Math.min(requestedPage, Math.max(0, pages - 1))
  const usePreview = query.matches !== undefined && s.preview !== undefined
  const change = (n: number) => {
    go(n)
    if (list.current) list.current.scrollTop = 0
  }
  return (
    <div className="rank-roster">
      <button type="button" className="flat-link" ref={backRef} onClick={back}>
        <ArrowLeft size={16} />
        Group overview
      </button>
      <label className="rank-search">
        <Search size={16} />
        <input
          aria-label="Find an object in this group"
          placeholder="Name, NORAD ID or designator"
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            change(0)
          }}
        />
      </label>
      <div className="roster-nav">
        <span className="micro">
          {ids.length
            ? count(1 + page * size) +
              '–' +
              count(Math.min((page + 1) * size, ids.length)) +
              ' of ' +
              count(ids.length)
            : 'No matching objects'}
        </span>
        <button
          type="button"
          className="icon"
          disabled={!page}
          aria-label="Previous objects"
          onClick={() => change(page - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className="icon"
          disabled={page + 1 >= pages}
          aria-label="Next objects"
          onClick={() => change(page + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div ref={list} className="roster-rows">
        {ids.slice(page * size, (page + 1) * size).map((i) => {
          const entry = s.entries[i]
          const kind = hardwareKind(entry)
          const hidden = !usePreview && !a.visible(entry, i)
          return (
            <button
              type="button"
              key={entry.id}
              className="icon"
              onClick={() => {
                a.workspace()
                if (usePreview) {
                  const altitude = s.preview ?? undefined
                  a.cancelPreview()
                  a.filter({ ...s.filters, altitude })
                }
                a.select({ id: entry.id, reveal: hidden })
              }}
            >
              <img src={hardwareImage(kind)} data-kind={kind} alt="" />
              <span>
                <strong>{entry.name}</strong>
                <small>
                  {s.manifest?.kind === 'public' && provisional(entry) && 'Provisional ID '}
                  {entry.id} · {entry.category} · {query.orbit ?? orbitTags(entry)[0]}
                  <span className="sr-only">
                    {' '}
                    · Mean altitude{' '}
                    {count(
                      Math.round(
                        (entry.apogee + entry.perigee) *
                          0.5 *
                          (s.prefs.units === 'imperial' ? 0.621371 : 1),
                      ),
                    )}{' '}
                    {s.prefs.units === 'imperial' ? 'mi' : 'km'} · Inclination{' '}
                    {entry.inclination.toFixed(1)}°
                  </span>
                </small>
              </span>
              {hidden ? <em>Reveal</em> : <ArrowUpRight size={16} />}
            </button>
          )
        })}
      </div>
      <p className="small">
        {usePreview && 'Choosing a match applies the altitude preview. '}
        Reveal clears filters for an object outside the current view. Objects without a valid position
        can be inspected at their element epoch.
      </p>
    </div>
  )
}

function GroupDetail({
  a,
  s,
  query,
  group,
  total,
  onBack,
}: WorkProps & { query: Query; group: Bucket; total: number; onBack: () => void }) {
  const [roster, setRoster] = useState(false)
  const rosterAction = useRef<HTMLButtonElement>(null)
  const previousRoster = useRef(roster)
  useLayoutEffect(() => {
    if (previousRoster.current !== roster) rosterAction.current?.focus()
    previousRoster.current = roster
  }, [roster])
  const by = query.by
  const colors = palettes[s.prefs.palette]
  const note =
    group.entity?.kind === 'historical'
      ? 'Historical source grouping. This code includes multiple eras and successor states.'
      : null
  const title = nameOf(group, by)
  const summary = group.rank
    ? `Rank ${String(group.rank).padStart(2, '0')} / ${dimensionLabels[by]}`
    : 'Outside the ranking'
  const objectCount = totalOf(group)
  const fragment = by === 'parent' && group.entity ? a.affiliations[group.indices[0]] : null
  return (
    <aside className="rank-detail" aria-label="Group detail">
      <button type="button" className="flat-link detail-back" onClick={onBack}>
        <ArrowLeft size={16} />
        All {dimensionLabels[by].toLowerCase()}
      </button>
      <div className="detail-heading">
        <div className="kicker">{summary}</div>
        <h2>{title}</h2>
        <p>
          {objectCountLabel(group.total, query)} <span>·</span> {percent(group.total, total)} of this
          view
        </p>
      </div>
      {roster ? (
        <Roster
          a={a}
          s={s}
          group={group}
          query={query}
          backRef={rosterAction}
          back={() => setRoster(false)}
        />
      ) : (
        <>
          {by === 'parent' ? (
            <div className="fragment-event">
              {fragment ? (
                <>
                  <span className="micro">
                    {group.entity?.kind === 'stage' ? 'Parent rocket stage' : 'Parent spacecraft'} ·
                    NORAD {group.entity?.id}
                  </span>
                  <p>{fragment.lineage}</p>
                </>
              ) : (
                <p>The available records do not identify a parent with confidence.</p>
              )}
            </div>
          ) : (
            <div className="detail-breakdown">
              {categories.map((c, i) => (
                <div key={c} data-active={!query.category || query.category === c}>
                  <i style={{ background: colors[i] }} />
                  <span>{objectLabels[c]}</span>
                  <strong>{count(group.counts[i])}</strong>
                </div>
              ))}
            </div>
          )}
          {query.category && by !== 'parent' && (
            <p className="small">
              The group has {objectCountLabel(objectCount)} across all types. The plot and actions use
              the selected type{query.operation ? ' and payload status' : ''}.
            </p>
          )}
          <div className="detail-actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                a.showPopulation(
                  filtersForGroup(
                    query,
                    keyOf(group),
                    s.preview === undefined
                      ? s.filters
                      : { ...s.filters, altitude: s.preview ?? undefined },
                  ),
                )
              }
            >
              <Globe2 size={17} />
              Show on atlas
            </button>
            <button type="button" ref={rosterAction} onClick={() => setRoster(true)}>
              <List size={17} />
              Browse objects
            </button>
          </div>
          <Distribution s={s} group={group} />
          {note && <p className="small">{note}</p>}
          <p className="small">
            {group.rank
              ? dimensionDescription[by]
              : 'These records have no supported match in this ranking. They may have known links in another category.'}{' '}
            See an individual object for its evidence.
          </p>
          <button
            type="button"
            className="flat-link"
            onClick={() =>
              a.workspace({
                page: 'guide',
                fragmentId: by === 'parent' ? s.entries[group.indices[0]]?.id : undefined,
                lesson:
                  by === 'parent'
                    ? 'debris'
                    : by === 'country'
                      ? 'partners'
                      : by === 'agency'
                        ? 'agencies'
                        : 'sectors',
              })
            }
          >
            <BookOpen size={15} />
            {by === 'parent' ? 'Study space debris' : 'Explore space programs'}{' '}
            <ArrowUpRight size={14} />
          </button>
        </>
      )}
    </aside>
  )
}

function Method({ a, s, close }: WorkProps & { close: () => void }) {
  const m = s.manifest
  return (
    <aside className="rank-detail rank-method" aria-label="Ranking methodology">
      <button type="button" className="flat-link" onClick={close}>
        <ArrowLeft size={16} />
        Back to rankings
      </button>
      <h2>How the counts work</h2>
      <h3>Coverage</h3>
      {m && (
        <p>
          {m.source} · {m.coverage}. {count(m.valid)} accepted, {count(m.rejected)} rejected.{' '}
          {m.valid !== s.entries.length && (
            <>
              {count(s.entries.length)} loaded. {count(m.valid - s.entries.length)} could not be
              initialized.{' '}
            </>
          )}
          {m.kind === 'public' && (
            <>
              GP fetched {utc(m.fetched)}.{' '}
              {m.metadataTime && <>SATCAT fetched {utc(m.metadataTime)}. </>}
              {m.catalog ? (
                <>
                  Only objects with usable orbital elements appear here. The directory also lists objects
                  without a path. Payload status comes from SATCAT, independent of whether a position is
                  available. Active includes standby, spare, partial and extended missions. Unknown
                  includes missing codes and explicit question marks.
                </>
              ) : (
                'This sample covers only the listed groups.'
              )}
            </>
          )}
        </p>
      )}
      <p>
        The loaded catalog includes accepted entries even outside their modeling window. Globe matches
        use the current filters and available positions at {utc(s.members.instant)}. A changing clock may
        change that set when you return.
      </p>
      <h3>Grouping</h3>
      <p>
        One object contributes to at most one row per tab. The tabs overlap. The country view uses
        catalog sources and keeps historical codes together. Company and agency names use documented
        associations where possible. A role can be a mission, a launcher or a debris parent. It cannot
        establish ownership today or responsibility for a breakup.
      </p>
      <p>
        Select Debris and then Parents to compare fragments by spacecraft or rocket stage. A fragment can
        have a known parent but no documented company or agency. The denominator includes only debris in
        your current scope, including unidentified fragments.
      </p>
      <p>
        Ranks use counts. Equal totals share a rank. Percentages use every object in your chosen scope,
        orbit and type, including unmatched records. Searching hides rows and preserves ranks.
      </p>
      <h3>Orbit distribution</h3>
      <p>
        Each point uses inclination from the elements and the average of mean perigee and apogee, on a
        logarithmic altitude scale. Multiple points can overlap. Values below the lower axis limit are
        drawn on the baseline. Orbit tags can overlap.
      </p>
      <button
        type="button"
        className="flat-link"
        onClick={() => {
          a.workspace()
          a.open('sources')
        }}
      >
        <Database size={16} />
        Data sources
      </button>
    </aside>
  )
}

export default function Rankings({
  a,
  s,
  initial,
  preserveFocus,
}: WorkProps & { initial?: Association }) {
  const simulated = s.manifest?.kind === 'demo' || s.manifest?.kind === 'benchmark'
  const [by, setBy] = useState<Dimension>(initial?.by ?? (simulated ? 'owner' : 'country'))
  const [category, setType] = useState<Category | undefined>(
    initial?.by === 'parent' ? 'Debris' : undefined,
  )
  const [orbit, setOrbit] = useState<OrbitCode>()
  const [operation, setOperation] = useState<Operation>()
  const [inView, setView] = useState(false)
  const [term, search] = useState('')
  const [selected, select] = useState<string | null | undefined>(initial?.id)
  const [detail, setDetail] = useState(Boolean(initial))
  const [method, setMethod] = useState(false)
  const table = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const columns = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const returning = useRef(false)
  const fixedOrbit = inView ? s.filters.orbit : undefined
  const matches = inView ? s.members.matches : undefined
  const query = useMemo<Query>(
    () => ({ by, category, operation, orbit: fixedOrbit ?? orbit, matches }),
    [by, category, operation, orbit, fixedOrbit, matches],
  )
  const result = useMemo(() => aggregate(s.entries, a.affiliations, query), [s.entries, a, query])
  const coverage = useMemo(
    () =>
      s.manifest?.catalog && !s.computing && (query.category || query.orbit)
        ? orbitCoverage(result, query, s.entries, s.directory, s.members)
        : undefined,
    [s.manifest, s.computing, result, query, s.entries, s.directory, s.members],
  )
  const { rows, counts, activity, total, assigned, other } = result

  const colors = palettes[s.prefs.palette]
  const q = nameMatch(term.trim())
  const source = s.manifest
  const filtered = q
    ? rows.filter((g) =>
        nameMatch(
          `${nameOf(g, by)} ${g.entity?.id} ${by === 'parent' ? (g.entity?.kind === 'stage' ? 'rocket stage' : 'spacecraft') : ''}`,
        ).includes(q),
      )
    : rows
  const current =
    selected === null && other.total
      ? other
      : (filtered.find((g) => keyOf(g) === selected) ??
        filtered[0] ??
        (!q && other.total ? other : undefined))
  const amount = counts.reduce((sum, n) => sum + n, 0)
  const selectedName = operation
    ? operationLabels[operation]
    : category
      ? objectLabels[category]
      : 'All objects'
  const base = matches?.length ?? s.entries.length
  function changeType(type?: Category) {
    if (by === 'parent' && type !== 'Debris') setBy(simulated ? 'owner' : 'country')
    setOperation(undefined)
    setType(type)
  }
  function reset() {
    search('')
    select(undefined)
    setDetail(false)
    setMethod(false)
    if (table.current) table.current.scrollTop = 0
  }
  function changeScope(globe: boolean) {
    reset()
    setOperation(undefined)
    setView(globe)
    setOrbit(undefined)
  }
  useLayoutEffect(() => {
    if (!preserveFocus?.()) title.current?.focus({ preventScroll: true })
  }, [preserveFocus])
  // At narrow widths the list and the detail are mutually exclusive. Focus only
  // after the layout has switched. The desktop group's Back button stays hidden.
  useLayoutEffect(() => {
    if (preserveFocus?.()) return
    if (method || detail) {
      const back = columns.current?.querySelector<HTMLButtonElement>('.rank-detail > button')
      // A direct link can mount the detail before its parent dialog opens.
      if (back?.closest('dialog:not([open])')) queueMicrotask(() => back.focus())
      else back?.focus()
    } else if (returning.current) {
      returning.current = false
      const target = opener.current?.isConnected
        ? opener.current
        : (columns.current?.querySelector<HTMLButtonElement>(
            '[aria-current="true"], .rank-foot button',
          ) ?? title.current)
      opener.current = null
      target?.focus()
    }
  }, [detail, method, preserveFocus])
  function goBack() {
    returning.current = true
    setMethod(false)
    setDetail(false)
  }
  function showMethod(button: HTMLButtonElement) {
    opener.current = button
    setMethod(true)
  }
  function show(group: Bucket, button: HTMLButtonElement) {
    opener.current = button
    select(keyOf(group))
    setDetail(true)
    setMethod(false)
  }
  const highlighted = detail || method
  return (
    <div className="ranking-root" data-detail={highlighted}>
      <div className="rank-top">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Object rankings
          </h1>
          <p className="small">
            {source?.catalog ? (
              `${source.source} · ${count(s.entries.length)} orbits`
            ) : (
              <>
                {source?.kind === 'public' ? 'CelesTrak' : (source?.source ?? 'Loading catalog')}
                {source ? ` · ${source.coverage}` : ''}
              </>
            )}
          </p>
        </div>
        <div className="rank-control">
          <label>
            <Database size={16} />
            <select
              aria-label="Ranking scope"
              value={inView ? 'globe' : 'catalog'}
              onChange={(e) => changeScope(e.target.value === 'globe')}
            >
              <option value="catalog">Tracked orbits</option>
              <option value="globe">Globe matches</option>
            </select>
          </label>
          <label>
            <Orbit size={16} />
            <select
              aria-label="Rank by orbit type"
              aria-describedby={fixedOrbit ? 'rank-fixed-orbit' : undefined}
              disabled={Boolean(fixedOrbit)}
              value={fixedOrbit ?? orbit ?? ''}
              onChange={(e) => {
                reset()
                setOrbit((e.target.value || undefined) as OrbitCode | undefined)
              }}
            >
              <option value="">
                {inView && s.filters.scope === 'leo' ? 'LEO scope' : 'All orbits'}
              </option>
              {orbitCodes.map((code) => (
                <option value={code} key={code}>
                  {code} · {orbitInfo[code].name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon"
            aria-label="How rankings work"
            title="How rankings work"
            onClick={(e) => (method ? setMethod(false) : showMethod(e.currentTarget))}
          >
            <CircleHelp size={19} />
          </button>
        </div>
      </div>
      {fixedOrbit && (
        <p className="rank-advisory">
          <span id="rank-fixed-orbit">Globe matches use the {fixedOrbit} filter from the atlas.</span>
          <button
            type="button"
            className="flat-link"
            onClick={() => {
              changeScope(false)
              title.current?.focus()
            }}
          >
            Rank all tracked orbits
          </button>
        </p>
      )}
      <fieldset className="rank-types" aria-label="Rank by object type">
        {([undefined, ...categories] as const).map((c, i) => {
          const id = c ? objectLabels[c] : 'All objects'
          return (
            <button
              type="button"
              key={id}
              aria-pressed={c === category}
              onClick={() => {
                reset()
                changeType(c)
              }}
              style={{ '--ink': c ? colors[i - 1] : 'var(--orange)' } as CSSProperties}
            >
              {c ? (
                <img src={hardwareImage(categoryKind(c))} data-kind={categoryKind(c)} alt="" />
              ) : (
                <Earth size={38} />
              )}
              <span>
                {id === 'Rocket bodies' ? (
                  <>
                    <span className="wide-title">Rocket bodies</span>
                    <span className="narrow-title">Rockets</span>
                  </>
                ) : (
                  id
                )}
              </span>
              <strong>{count(c ? counts[i - 1] : amount)}</strong>
            </button>
          )
        })}
      </fieldset>
      {source?.catalog && (category || query.orbit) && (
        <div className="rank-refine">
          {category === 'Payload' && (
            <fieldset aria-label="Rank by payload status">
              {[undefined, ...operationChoices].map((op) => (
                <button
                  type="button"
                  key={op ?? 'all'}
                  aria-pressed={op === operation}
                  onClick={() => {
                    reset()
                    setOperation(op)
                  }}
                >
                  {op ? operationLabels[op] : 'All'}
                  <b>{count(op ? activity[op] : counts[0])}</b>
                </button>
              ))}
            </fieldset>
          )}
          {coverage && (
            <section className="rank-availability" aria-label="Orbit availability">
              <span title={`Modeled at ${utc(s.members.instant)}`}>
                <strong>{count(coverage.modeled)}</strong> modeled
              </span>
              {coverage.outside > 0 && <span>{count(coverage.outside)} outside ±14 d</span>}
              {coverage.failed > 0 && <span>{count(coverage.failed)} unavailable</span>}
              {category && coverage.unplaced > 0 && (
                <button
                  type="button"
                  className="flat-link"
                  title="See additional Earth-orbit records without usable elements"
                  onClick={() => a.workspace({ page: 'directory', unplaced: { category, operation } })}
                >
                  +{count(coverage.unplaced)} unplaced <ArrowUpRight size={14} />
                </button>
              )}
            </section>
          )}
          <button
            type="button"
            className="flat-link rank-show"
            disabled={!total}
            onClick={() =>
              a.showPopulation(
                filtersForView(
                  query,
                  s.preview === undefined
                    ? s.filters
                    : { ...s.filters, altitude: s.preview ?? undefined },
                ),
              )
            }
          >
            <Globe2 size={16} />
            View{' '}
            {operation === 'unknown'
              ? 'payloads with unknown status'
              : operation
                ? `${operationLabels[operation].toLowerCase()} payloads`
                : category
                  ? objectLabels[category].toLowerCase()
                  : query.orbit}{' '}
            on atlas
          </button>
        </div>
      )}
      {simulated && (
        <p className="rank-advisory">
          Synthetic demo · Only simulated source codes are available.{' '}
          <button
            type="button"
            className="flat-link"
            onClick={() => {
              a.workspace()
              a.open('sources')
            }}
          >
            Data sources <ArrowUpRight size={14} />
          </button>
        </p>
      )}
      {source?.kind === 'import' && (
        <p className="rank-advisory">
          Local import · All affiliations come from unverified file fields.
        </p>
      )}
      <div className="rank-columns" ref={columns}>
        <section className="rank-main" aria-label="Ranked groups">
          <fieldset
            className="rank-tabs"
            aria-label="Group objects by"
            data-parents={category === 'Debris'}
          >
            {dimensions.map((field) => {
              if (field === 'parent' && category !== 'Debris') return null
              const Icon = icons[field]
              return (
                <button
                  type="button"
                  className="icon"
                  key={field}
                  aria-pressed={field === by}
                  onClick={() => {
                    reset()
                    setBy(field)
                  }}
                >
                  <Icon size={16} />
                  {dimensionLabels[field]}
                </button>
              )
            })}
          </fieldset>
          <div className="rank-tools">
            <label className="rank-search">
              <Search size={16} />
              <input
                type="search"
                aria-label="Search rankings"
                placeholder={`Search ${dimensionLabels[by].toLowerCase()}`}
                value={term}
                onChange={(e) => {
                  search(e.target.value)
                  select(undefined)
                  setMethod(false)
                  setDetail(false)
                  if (table.current) table.current.scrollTop = 0
                }}
              />
            </label>
            <div className="rank-coverage">
              <span>
                <b>{count(assigned)}</b> of {count(total)} grouped
              </span>
              <button type="button" className="flat-link" onClick={(e) => showMethod(e.currentTarget)}>
                {percent(assigned, total)} coverage <CircleHelp size={13} />
              </button>
            </div>
          </div>
          <div className="rank-labels rank-grid">
            <span>#</span>
            <span>
              {dimensionLabels[by]} · {count(filtered.length)}
            </span>
            <span>Share of view</span>
            <span>{selectedName}</span>
            <span>Share</span>
          </div>
          <div className="rank-rows" ref={table}>
            {filtered.map((group) => {
              const id = keyOf(group)
              return (
                <button
                  type="button"
                  key={id}
                  className="icon rank-grid rank-result"
                  aria-current={!method && group === current ? 'true' : undefined}
                  onClick={(e) => show(group, e.currentTarget)}
                >
                  <span className="ordinal">{group.rank}</span>
                  <span className="rank-name">
                    {by === 'parent' && (
                      <img
                        className="rank-parent"
                        alt={group.entity?.kind === 'stage' ? 'Rocket stage' : 'Spacecraft'}
                        src={hardwareImage(
                          categoryKind(group.entity?.kind === 'stage' ? 'Rocket body' : 'Payload'),
                        )}
                      />
                    )}
                    {nameOf(group, by)}
                    {by === 'owner' && group.entity?.kind !== 'synthetic' && <small>{id}</small>}
                  </span>
                  <span className="rank-track" aria-hidden="true">
                    <i style={{ width: `${(100 * group.total) / Math.max(1, total)}%` }} />
                  </span>
                  <strong>{count(group.total)}</strong>
                  <span className="micro">{percent(group.total, total)}</span>
                </button>
              )
            })}
            {!filtered.length && (
              <div className="rank-empty">
                <Search size={20} />
                <h3>
                  {q ? 'No matching groups' : total ? 'No supported matches' : 'No objects in this view'}
                </h3>
                <p>
                  {q
                    ? 'Try a different name or code.'
                    : total
                      ? by === 'owner'
                        ? 'These objects have no source code. Browse their individual records.'
                        : 'See source codes or inspect the unmatched records below.'
                      : 'Choose another type or clear the orbit and scope filters.'}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    reset()
                    if (!q) {
                      if (total && by === 'owner') show(other, e.currentTarget)
                      else if (total) setBy('owner')
                      else {
                        changeType()
                        setOrbit(undefined)
                        setView(false)
                      }
                    }
                  }}
                >
                  {q
                    ? 'Clear search'
                    : total
                      ? by === 'owner'
                        ? 'View unassigned objects'
                        : 'View source codes'
                      : 'Show all tracked'}
                </button>
              </div>
            )}
          </div>
          <div className="rank-foot">
            {other.total > 0 ? (
              <button type="button" className="flat-link" onClick={(e) => show(other, e.currentTarget)}>
                {unassigned[by]} · {count(other.total)} <ChevronRight size={15} />
              </button>
            ) : (
              <span>All {count(total)} grouped</span>
            )}
            <span>
              {inView
                ? s.preview === undefined
                  ? 'Globe matches'
                  : 'Altitude preview'
                : 'Tracked orbits'}{' '}
              · {query.orbit ? `${query.orbit} ${count(amount)} of ` : ''}
              {count(base)}
            </span>
          </div>
        </section>
        {method ? (
          <Method a={a} s={s} close={goBack} />
        ) : current ? (
          <GroupDetail
            key={JSON.stringify([by, category, operation, query.orbit, keyOf(current), inView])}
            a={a}
            s={s}
            query={query}
            group={current}
            total={total}
            onBack={goBack}
          />
        ) : (
          <aside className="rank-detail no-group">
            <button type="button" className="flat-link detail-back" onClick={goBack}>
              <ArrowLeft size={16} />
              Back to rankings
            </button>
            <Earth size={28} />
            <p>Choose a group to see its objects and orbital distribution.</p>
          </aside>
        )}
      </div>
    </div>
  )
}

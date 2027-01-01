import { provisional } from '../catalog/origins'
import { aliasIds, matchesAlias } from '../controls/search'
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { associationName } from '../core/entities'
import {
  activeFilters,
  type ColorBy,
  clean,
  type Filters,
  type Numeric,
  numeric,
  operationChoices,
  operationLabels,
  orbitChoice,
  palettes,
  type Range,
  withOperation,
  withOrbit,
  shownTypes,
  toggleType,
} from '../core/filters'
import { count } from '../core/policy'
import { type OrbitCode, orbitMenu, orbitInfo, orbitTags } from '../physics/regimes'
import { categoryKind, hardwareImage, hardwareKind } from '../scene/hardware'
import { categories, type Entry } from '../shared'
import type { BodyProps } from './Panels'

export const fields: Record<Numeric, [string, string]> = {
  altitude: ['Altitude', 'km'],
  inclination: ['Inclination', '°'],
  period: ['Period', 'min'],
  perigee: ['Perigee', 'km'],
}
export function FilterChips({ a, s }: Omit<BodyProps, 'panel'>) {
  const f = s.filters
  const chips: { text: string; reset: Partial<Filters> }[] = []
  if (f.categories.length !== 4)
    chips.push({
      text: f.categories.length ? f.categories.join(', ') : 'No types',
      reset: { categories: [...categories] },
    })
  if (f.operation)
    chips.push({
      text: `Payload status · ${operationLabels[f.operation]}`,
      reset: { operation: undefined },
    })
  if (f.orbit) chips.push({ text: f.orbit, reset: { orbit: undefined } })
  for (const group of f.associations ?? [])
    chips.push({
      text: associationName(a.affiliations, group) ?? 'Missing group',
      reset: { associations: f.associations?.filter((item) => item !== group) },
    })
  if (f.group) chips.push({ text: f.group, reset: { group: undefined } })
  if (f.owner) chips.push({ text: `Owner ${f.owner}`, reset: { owner: undefined } })
  for (const key of numeric) {
    const range = f[key]
    if (range)
      chips.push({
        text: `${fields[key][0]} ${range[0]}–${range[1] === 1e8 ? '∞' : range[1]} ${fields[key][1]}`,
        reset: { [key]: undefined },
      })
  }
  return chips.length ? (
    <div className="chips">
      {chips.map(({ text, reset }) => (
        <button
          key={text + JSON.stringify(reset)}
          type="button"
          aria-label={`Remove ${text}`}
          onClick={() => a.filter({ ...f, ...reset })}
        >
          <span>{text}</span>
          <X size={13} />
        </button>
      ))}
    </div>
  ) : null
}
export function Types({ a, s }: Omit<BodyProps, 'panel'>) {
  const note = useId()
  const hasStatus = useMemo(
    () => s.entries.some((entry) => entry.category === 'Payload' && entry.ops != null),
    [s.entries],
  )
  const f = s.filters
  return (
    <>
      <ObjectChoices a={a} s={s} />
      {(hasStatus || f.operation) && (
        <>
          <label>
            Payload status
            <select
              value={f.operation ?? ''}
              aria-describedby={note}
              onChange={(e) => {
                const operation = operationChoices.find((op) => op === e.target.value)
                a.filter(withOperation(f, operation))
              }}
            >
              <option value="">All</option>
              {operationChoices.map((op) => (
                <option key={op} value={op}>
                  {operationLabels[op]}
                </option>
              ))}
            </select>
          </label>
          <p id={note}>
            {hasStatus
              ? 'Choosing a status shows only payloads. Missing status counts as Unknown. Selecting another type clears the status.'
              : 'This catalog has no status data. All payloads count as Unknown.'}
          </p>
        </>
      )}
    </>
  )
}
function ObjectChoices({ a, s }: Omit<BodyProps, 'panel'>) {
  const f = s.filters
  return (
    <fieldset className="choices">
      <legend>Object type</legend>
      {categories.map((category, i) => (
        <label key={category}>
          <input
            type="checkbox"
            checked={shownTypes(f).includes(category)}
            onChange={() => a.filter(toggleType(f, category))}
          />
          <img
            className="type-mark"
            data-kind={categoryKind(category)}
            src={hardwareImage(categoryKind(category))}
            alt=""
            style={{
              borderColor: s.layers.color === 'category' ? palettes[s.prefs.palette][i] : undefined,
            }}
          />
          {category}
          <span className="trailing">
            {f.operation && category !== 'Payload' ? '—' : count(s.members.categoryCounts[i])}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
function RangeFilter({
  field,
  bounds,
  change,
}: {
  field: Numeric
  bounds?: Range
  change: (newRange?: Range) => void
}) {
  const [lo, setLo] = useState(bounds ? String(bounds[0]) : '')
  const [hi, setHi] = useState(bounds && bounds[1] !== 1e8 ? String(bounds[1]) : '')
  useEffect(() => {
    if (!bounds) {
      setLo('')
      setHi('')
    }
  }, [bounds])
  const min = field === 'perigee' ? -6400 : 0
  const max = field === 'inclination' ? 180 : 1e8
  const valid = (l: string, h: string) =>
    (l === '' || +l >= min) && (h === '' || +h <= max) && (l ? +l : min) <= (h ? +h : max)
  function edit(l: string, h: string) {
    setLo(l)
    setHi(h)
    if (valid(l, h)) change(l || h ? [l ? +l : min, h ? +h : max] : undefined)
  }
  const [name, unit] = fields[field]
  return (
    <fieldset className="numeric">
      <legend>
        {name} <span>({unit})</span>
      </legend>
      <div className="pair">
        <input
          type="number"
          step="any"
          placeholder="Min"
          aria-label={`Minimum ${name.toLowerCase()}`}
          min={min}
          max={max}
          value={lo}
          onChange={(e) => edit(e.target.value, hi)}
        />
        <input
          type="number"
          step="any"
          placeholder="Max"
          aria-label={`Maximum ${name.toLowerCase()}`}
          min={min}
          max={max}
          value={hi}
          onChange={(e) => edit(lo, e.target.value)}
        />
      </div>
      {!valid(lo, hi) && (
        <p className="warn" role="alert">
          Enter ordered bounds from {min} to {max}. The last valid filter is still active.
        </p>
      )}
    </fieldset>
  )
}
export function OrbitFilter({ a, s }: Omit<BodyProps, 'panel'>) {
  const f = s.filters
  const selected = orbitChoice(f)
  return (
    <div className="orbit-filter">
      <label>
        Orbit type
        <select
          aria-label="Orbit type"
          value={selected}
          onChange={(e) => a.filter(withOrbit(f, e.target.value as OrbitCode | 'all'))}
        >
          <option value="all">All loaded orbits</option>
          {orbitMenu.map((code) => (
            <option key={code} value={code}>
              {code} · {orbitInfo[code].name}
            </option>
          ))}
        </select>
      </label>
      <p>
        {selected === 'all' ? 'Includes all orbit types in this source.' : orbitInfo[selected].summary}
      </p>
    </div>
  )
}
export function FiltersPanel({ a, s }: BodyProps) {
  const f = s.filters
  const [name, setName] = useState(a.panelVisit.searchName ?? '')
  const [revision, bump] = useState(0)
  const owners = useMemo(
    () => [...new Set(s.entries.map((e) => e.owner ?? 'Unknown'))].sort(),
    [s.entries],
  )
  const groups = useMemo(() => [...new Set(s.entries.flatMap((e) => e.groups))].sort(), [s.entries])
  return (
    <div className="stack filter-panel">
      <div className="row filter-summary">
        <strong>
          {count(s.members.matches.length)} {s.members.matches.length === 1 ? 'match' : 'matches'}
        </strong>
        <button
          type="button"
          className="icon text-action"
          onClick={() => {
            a.filter(clean(f.scope))
            bump(revision + 1)
          }}
        >
          Reset all
        </button>
      </div>
      <FilterChips a={a} s={s} />
      <OrbitFilter a={a} s={s} />
      <Types a={a} s={s} />
      <h3>Orbital parameters</h3>
      <button
        type="button"
        className="full"
        data-panel-link="altitude"
        onClick={() => {
          a.panelVisit.searchName = name
          a.openChild('altitude')
        }}
      >
        Altitude distribution <ChevronRight size={16} />
      </button>
      {numeric.map((key) => (
        <RangeFilter
          key={key + revision}
          field={key}
          bounds={f[key]}
          change={(bounds) => a.filter({ ...f, [key]: bounds })}
        />
      ))}
      <h3>Affiliation</h3>
      <label>
        Owner code
        <select
          value={f.owner ?? ''}
          onChange={(e) => a.filter({ ...f, owner: e.target.value || undefined })}
        >
          <option value="">Any owner</option>
          {owners.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <p>
        {s.manifest?.kind === 'demo'
          ? 'Simulated owner codes.'
          : 'SATCAT identifies a catalog source. The operator and launch country can differ.'}{' '}
        Unknown means no owner code was supplied.
      </p>
      <label>
        Group
        <select
          value={f.group ?? ''}
          onChange={(e) => a.filter({ ...f, group: e.target.value || undefined })}
        >
          <option value="">All groups</option>
          {groups.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {a.persistable ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            const searches = [
              { name: name.trim(), value: a.publicFilters(f) },
              ...s.prefs.searches.filter((r) => r.name !== name.trim()),
            ].slice(0, 20)
            if (a.preferences({ searches })) {
              setName('')
              a.notice('Search saved in Local profile.')
            }
          }}
        >
          <label>
            Save search
            <input
              placeholder="Search name"
              maxLength={50}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button type="submit" className="full" disabled={!name.trim() || !activeFilters(f)}>
            Save filters
          </button>
        </form>
      ) : (
        <p>Saving searches is disabled for private imports and benchmarks.</p>
      )}
      <button type="button" className="primary full" onClick={a.close}>
        Done
      </button>
    </div>
  )
}

type Sort = 'name' | 'id' | Numeric | 'category'
export function Catalog({ a, s }: BodyProps) {
  const saved = a.panelVisit.catalog
  const [sort, setSort] = useState<Sort>(saved?.sort ?? 'name')
  const [ascending, direction] = useState(saved?.ascending ?? true)
  const [pages, pageMode] = useState(saved?.pages ?? false)
  const [page, setPage] = useState(saved?.page ?? 0)
  const [offset, setOffset] = useState(saved?.offset ?? 0)
  const [query, setQuery] = useState(saved?.query ?? '')
  const search = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (saved && scroller.current) scroller.current.scrollTop = saved.offset
  }, [saved])
  const model = s.members
  const entries = s.entries
  const byName = a.population?.index?.byName
  // A new height sample should not sort 100,000 names every second. Only the
  // altitude column depends on the sample. Filter the cached order by its mask.
  const order = useMemo(() => {
    if (sort === 'altitude') return null
    if (sort === 'name' && byName) return byName
    const value = (e: Entry) => (sort === 'id' ? Number(e.id) : e[sort])
    const values = entries.map(value)
    const rows = entries.map((_, i) => i)
    rows.sort((i, j) => {
      const x = values[i],
        y = values[j]
      return x < y ? -1 : x > y ? 1 : i - j
    })
    return rows
  }, [entries, sort, byName])
  const data = useMemo(() => {
    const q = query.trim().toUpperCase()
    const aliases = aliasIds(q)
    if (order && !q && model.matches.length === entries.length)
      return ascending ? order : order.slice().reverse()
    const rows = (order ?? model.matches).filter(
      (i) =>
        model.mask[i] === 2 &&
        (!q ||
          matchesAlias(entries[i], aliases) ||
          entries[i].name.toUpperCase().includes(q) ||
          entries[i].alternateName?.toUpperCase().includes(q) ||
          entries[i].id.includes(q) ||
          entries[i].designator?.toUpperCase().includes(q)),
    )
    if (!order) rows.sort((i, j) => model.heights[i] - model.heights[j] || i - j)
    return ascending ? rows : rows.reverse()
  }, [entries, model, query, ascending, order])
  const total = data.length,
    pagesCount = Math.max(1, Math.ceil(total / 10))
  const currentPage = Math.min(page, pagesCount - 1)
  // The row grows when the user enlarges text. Measure one nonwrapping row
  // and use the same stride for layout, keyboard focus and scroll offsets.
  const [height, setHeight] = useState(saved?.height ?? 62)
  const measure = useCallback((node: HTMLButtonElement | null) => {
    if (!node) return
    const observer = new ResizeObserver(([size]) => {
      const block = size.borderBoxSize?.[0]?.blockSize ?? node.getBoundingClientRect().height
      if (block) setHeight(Math.max(62, Math.ceil(block) + 2))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const first = pages
    ? currentPage * 10
    : Math.max(0, Math.min(total - 1, Math.floor(offset / height) - 4))
  const part = Array.from(data.slice(first, first + (pages ? 10 : 24)))
  function reset() {
    setPage(0)
    setOffset(0)
    scroller.current?.scrollTo(0, 0)
  }
  const imperial = s.prefs.units === 'imperial'
  return (
    <div className="stack catalog">
      {s.manifest?.catalog && (
        <button
          type="button"
          className="full"
          onClick={() => a.workspace({ page: 'directory', query: query.trim() || undefined })}
        >
          {query.trim()
            ? 'Search entire directory'
            : `Object directory · ${count(entries.length + s.directory.length)}`}
        </button>
      )}
      <div className="row">
        <strong>
          {count(total)} {s.manifest?.catalog ? 'on atlas' : total === 1 ? 'object' : 'objects'}
        </strong>
        <button
          type="button"
          className="icon text-action"
          onClick={() => {
            pageMode(!pages)
            reset()
          }}
        >
          {pages ? 'Virtual list' : 'Use pages'}
        </button>
      </div>
      <input
        type="search"
        ref={search}
        aria-label="Filter catalog rows"
        data-panel-fallback=""
        value={query}
        placeholder="Name, designator or NORAD"
        onChange={(e) => {
          setQuery(e.target.value)
          reset()
        }}
      />
      <div className="row sort">
        <ArrowUpDown size={16} />
        <select
          aria-label="Sort catalog"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as Sort)
            reset()
          }}
        >
          <option value="name">Name</option>
          <option value="id">NORAD ID</option>
          <option value="category">Object type</option>
          {numeric.map((x) => (
            <option key={x} value={x}>
              {fields[x][0]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            direction(!ascending)
            reset()
          }}
          aria-label={ascending ? 'Change to descending' : 'Change to ascending'}
        >
          {ascending ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
        </button>
      </div>
      {!total && (
        <>
          <p role="status">No matching objects in this view.</p>
          {query.trim() ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                reset()
                search.current?.focus()
              }}
            >
              Clear search
            </button>
          ) : null}
          {activeFilters(s.filters) ? (
            <button type="button" onClick={() => a.filter(clean(s.filters.scope))}>
              Clear filters
            </button>
          ) : s.filters.scope === 'leo' ? (
            <button type="button" onClick={() => a.filter(clean('all'))}>
              Show all orbits
            </button>
          ) : null}
        </>
      )}
      {pages && (
        <div className="row pager">
          <button
            type="button"
            aria-label="Previous page"
            disabled={!currentPage}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {currentPage + 1} of {pagesCount}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={currentPage >= pagesCount - 1}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <div
        ref={scroller}
        className={pages ? 'pages' : 'virtual'}
        onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
      >
        <ul style={pages ? undefined : { height: total * height }}>
          {part.map((i, k) => {
            const e = entries[i]
            const secondary =
              sort === 'inclination'
                ? `${e.inclination.toFixed(1)}°`
                : sort === 'period'
                  ? `${e.period.toFixed(1)} min`
                  : (
                      (sort === 'perigee' ? e.perigee : model.heights[i]) * (imperial ? 0.621371 : 1)
                    ).toFixed(1) + (imperial ? ' mi' : ' km')
            return (
              <li
                key={e.id}
                aria-setsize={total}
                aria-posinset={first + k + 1}
                style={
                  pages
                    ? undefined
                    : { position: 'absolute', top: (first + k) * height, height, width: '100%' }
                }
              >
                <button
                  ref={!pages && k === 0 ? measure : undefined}
                  type="button"
                  className="icon object-row"
                  data-panel-link={e.id}
                  onClick={() => {
                    a.panelVisit.catalog = {
                      sort,
                      ascending,
                      pages,
                      page: currentPage,
                      query,
                      height,
                      offset: scroller.current?.scrollTop ?? offset,
                    }
                    a.inspectFromPanel({ id: e.id })
                  }}
                >
                  <img data-kind={hardwareKind(e)} src={hardwareImage(hardwareKind(e))} alt="" />
                  <span>
                    <strong>
                      {e.name}
                      {s.prefs.watch.includes(e.id) &&
                        !(s.manifest?.kind === 'public' && provisional(e)) && <Bookmark size={12} />}
                    </strong>
                    <small>
                      {e.id} · {e.category} · {s.filters.orbit ?? orbitTags(e)[0]}
                    </small>
                  </span>
                  <small>{secondary}</small>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
export function LayersPanel({ a, s }: BodyProps) {
  const options: { key: ColorBy; label: string }[] = [
    { key: 'category', label: 'Object type' },
    ...numeric.map((key) => ({ key, label: fields[key][0] })),
    { key: 'owner', label: 'Owner code' },
    { key: 'group', label: 'Primary group' },
  ]
  return (
    <div className="stack">
      <label>
        Color objects by
        <select value={s.layers.color} onChange={(e) => a.layer({ color: e.target.value as ColorBy })}>
          {options.map((o) => (
            <option value={o.key} key={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {s.layers.color === 'category' ? (
        <Types a={a} s={s} />
      ) : s.layers.color === 'owner' || s.layers.color === 'group' ? (
        <div className="layer-key">
          {[...(s.legend ?? [])].map(([name, color]) => (
            <div key={name}>
              <i className="swatch" style={{ background: color }} />
              {name}
            </div>
          ))}
          {s.layers.color === 'group' && (
            <p>The first listed group determines the color. Filters include every group membership.</p>
          )}
        </div>
      ) : (
        <div className="scale">
          <div className="ramp" />
          <div className="row">
            {s.members.colorRange.map((v, i) => (
              <span key={i === 1 ? 'max' : 'min'}>
                {v.toFixed(1)} {fields[s.layers.color as Numeric][1]}
              </span>
            ))}
          </div>
        </div>
      )}
      <fieldset className="choices">
        <legend>Selection</legend>
        <label>
          <input
            type="checkbox"
            checked={s.prefs.labels}
            onChange={(e) => a.preferences({ labels: e.target.checked })}
          />
          Object label
        </label>
        <label>
          <input
            type="checkbox"
            disabled={s.context !== 'globe'}
            checked={s.layers.path && s.context === 'globe'}
            onChange={(e) => a.layer({ path: e.target.checked })}
          />
          Orbit path
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.layers.track}
            onChange={(e) => a.layer({ track: e.target.checked })}
          />
          Ground track
        </label>
      </fieldset>
      <fieldset className="choices" disabled={s.context !== 'globe'}>
        <legend>Earth and space</legend>
        {(['clouds', 'atmosphere', 'stars'] as const).map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={s.layers[key]}
              onChange={(e) => a.layer({ [key]: e.target.checked })}
            />
            {key[0].toUpperCase() + key.slice(1)}
          </label>
        ))}
      </fieldset>
      {s.context !== 'globe' && (
        <p>
          Clouds, atmosphere, stars and the orbit path require WebGL 2. Enable Ground track to see the
          surface trace.
        </p>
      )}
      <label className="inline">
        <input type="checkbox" disabled />
        Radar observations
      </label>
      <p>No authorized observation feed is configured. Nearby points do not indicate collision risk.</p>
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ChartColumn,
  ChevronDown,
  CircleHelp,
  Eye,
  EyeOff,
  Orbit,
  Database,
  Expand,
  FileUp,
  Layers as LayersIcon,
  List,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Header } from '../controls/Header'
import { PanelFrame, Shortcuts } from '../controls/PanelFrame'
import { Transport } from '../controls/Transport'
import { Atlas, type Model, type Signal } from '../core/atlas'
import {
  activeFilters,
  clean,
  leo,
  operationLabels,
  orbitChoice,
  withOrbit,
  palettes,
  shownTypes,
  toggleType,
} from '../core/filters'
import { ago, count, date, stale } from '../core/policy'
import { orbitInfo, primaryOrbits } from '../physics/regimes'
import { Display } from '../scene/display'
import { associationName } from '../core/entities'
import { categoryKind } from '../scene/hardware'
import './discovery.css'
import { StationShortcuts } from './StationShortcuts'
import { keyImage } from './key'
import { categories, type Panel } from '../shared'
import { OnDemand, onDemand } from './onDemand'

const InspectorContent = onDemand(() => import('./ObjectInspector'))
const Workspace = onDemand(() => import('./Workspace'))
const Panels = onDemand(() => import('./Panels'))
const titles: Record<Panel, string> = {
  inspect: 'Selected object',
  filters: 'Filters',
  layers: 'Layers',
  altitude: 'Altitude (km)',
  scope: 'Orbit scope',
  sources: 'Data sources',
  settings: 'Settings',
  profile: 'Local profile',
  catalog: 'Catalog',
  ground: 'Ground view',
  share: 'Share view',
  help: 'Keyboard shortcuts',
  candidates: 'Nearby objects',
}
const useSignal = <T,>(s: Signal<T>) => useSyncExternalStore(s.listen, s.read)
type Part = { a: Atlas; s: Model }

function Surface({ a, unavailable }: { a: Atlas; unavailable: (reason: string) => void }) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    let scene: Display
    let started = false
    try {
      // Let the catalog worker start while the main thread initializes WebGL.
      a.start()
      started = true
      scene = new Display(ref.current, a)
    } catch {
      // No effect cleanup will run if construction fails before we return it.
      a.dispose()
      unavailable(
        started
          ? 'The globe and 2D map could not start. Check that your browser allows canvas graphics.'
          : 'The orbit calculator could not start. Check that your browser allows web workers.',
      )
      return
    }
    if (
      ['127.0.0.1', 'localhost'].includes(location.hostname) &&
      /[?&](lab=1|bench=)/.test(location.search)
    ) {
      Object.assign(window, { __leoToGeo: { atlas: a, display: scene } })
    }
    return () => {
      scene.dispose()
      a.dispose()
      Reflect.deleteProperty(window, '__leoToGeo')
    }
  }, [a, unavailable])
  return (
    <section
      // biome-ignore lint/a11y/noNoninteractiveTabindex: This region handles keyboard orbit, zoom and nearest-point selection.
      tabIndex={0}
      ref={ref}
      className="viewport"
      aria-label="Earth and modeled orbits"
      aria-describedby="globe-help"
    />
  )
}

function Deck({ a, s }: Part) {
  const r = useSignal(a.reading)
  const kind = s.manifest?.kind
  return (
    <Transport
      {...r}
      onFrame={a.onFrame}
      selectedRate={a.clock.selectedRate}
      resetLabel={
        a.earlier
          ? 'Latest'
          : kind === 'public' || (!kind && a.publicCatalogOnly)
            ? 'Now'
            : kind === 'import'
              ? 'Reset file'
              : kind === 'historical' && a.publicCatalogOnly
                ? 'Reset replay'
                : 'Reset demo'
      }
      eclipses={r.intervals.length ? r.intervals : undefined}
      onWindow={a.analysis.eclipseWindow}
      onRate={a.rate}
      onToggle={a.toggle}
      onSeek={a.seek}
      onSeekStart={a.beginSeek}
      onSeekEnd={a.endSeek}
      onReset={a.earlier ? a.current : a.resetTime}
      onReturn={s.panel === 'inspect' ? undefined : a.orbit}
    />
  )
}
const actions = [
  ['filters', SlidersHorizontal, 'Filters'],
  ['altitude', ChartColumn, 'Altitude'],
  ['layers', LayersIcon, 'Layers'],
  ['catalog', List, 'Catalog'],
] as const

function Provenance({ a, s, embedded = false }: Part & { embedded?: boolean }) {
  const [, tickAge] = useState(0)
  useEffect(() => {
    const interval = window.setInterval(() => tickAge((x) => x + 1), 30_000)
    return () => window.clearInterval(interval)
  }, [])
  const m = s.manifest
  const publicData = m?.kind === 'public'
  const isStale = Boolean(publicData && stale(m.fetched))
  const source = a.earlier
    ? 'Earlier GP'
    : publicData
      ? m.catalog?.satTrack
        ? 'Public GP'
        : 'CelesTrak'
      : m?.source
  const age = publicData ? (isStale ? 'Stale · ' : '') + ago(m.fetched) : m && date(m.fetched)
  if (embedded)
    return (
      m && (
        <footer className={`sheet-source${isStale ? ' stale' : ''}`}>
          {source} · {age} · Modeled
        </footer>
      )
    )
  return (
    <div className="source-block">
      {a.canSwitch && (!a.publicCatalogOnly || m) && (
        <button type="button" className="fresh" onClick={a.current}>
          {a.retryPublic
            ? 'Retry public data'
            : a.earlier
              ? 'Return to latest'
              : s.latest && stale(s.latest.fetched)
                ? 'Cached data ready'
                : 'Current data ready'}
        </button>
      )}
      {m && (
        <button
          type="button"
          className={`icon source${isStale ? ' stale' : ''}`}
          onClick={() => a.open('sources')}
          title="Data sources, refresh and local file"
        >
          <Database size={15} />
          <span>
            <span className="source-title">
              {source} <i>·</i>{' '}
            </span>
            {age} <i>·</i> Modeled
          </span>
        </button>
      )}
      {!publicData && (
        <button
          type="button"
          className="file-link"
          aria-label="Load GP file"
          title="Load GP file"
          onClick={() => document.querySelector<HTMLInputElement>('#local-gp')?.click()}
        >
          <FileUp size={18} />
          <span>Load GP file</span>
        </button>
      )}
    </div>
  )
}

const quickOrbits = [...primaryOrbits, 'all'] as const
function OrbitPicker({ a, s }: Part) {
  const selected = orbitChoice(s.filters)
  const expanded = s.panel === 'scope'
  return (
    <div className="orbit-picker">
      <button
        type="button"
        className="scope-button"
        data-opens="scope"
        aria-expanded={expanded}
        title="Change orbit type"
        onClick={() => (expanded ? a.close() : a.open('scope'))}
      >
        <Orbit size={18} />
        Orbits
        <strong>{selected === 'all' ? 'All' : selected}</strong>
        <ChevronDown size={16} />
      </button>
      <fieldset className="desktop-only quick-orbits" aria-label="Orbit shortcuts">
        {quickOrbits.map((code) => (
          <button
            type="button"
            key={code}
            title={code === 'all' ? 'All loaded orbits' : orbitInfo[code].name}
            aria-pressed={selected === code}
            onClick={() => {
              a.filter(withOrbit(s.filters, code))
              if (expanded) a.close()
            }}
          >
            {code === 'all' ? 'All' : code}
          </button>
        ))}
      </fieldset>
    </div>
  )
}

function Hud({ a, s }: Part) {
  const { filters: f, members: m, prefs, manifest } = s
  const filtered = activeFilters(f) || s.preview !== undefined
  const types = shownTypes(f)
  const byType = s.layers.color === 'category'
  const color = s.layers.color
  const mobileBusy = s.panel && s.panel !== 'inspect'
  const zero = Boolean(manifest && !s.computing && !m.matches.length)
  const noLeo = zero && !m.scopeCount && f.scope === 'leo' && !s.entries.some(leo)
  return (
    <>
      <div className="hud">
        <OrbitPicker a={a} s={s} />
        <div className="count">
          <strong data-count={m.matches.length}>
            {manifest && m.mask.length ? count(m.matches.length) : '—'}
          </strong>
          <span>
            {filtered
              ? m.matches.length === 1
                ? 'match'
                : 'matches'
              : m.matches.length === 1
                ? 'object'
                : 'objects'}
          </span>
          {filtered && s.panel !== 'altitude' && (
            <button
              type="button"
              className="icon reset-filters"
              onClick={() => a.filter(clean(f.scope))}
            >
              Reset
            </button>
          )}
        </div>
        {Boolean(f.operation || f.associations?.length) && (
          <button type="button" className="icon group-focus" onClick={() => a.open('filters')}>
            {[
              f.operation === 'unknown'
                ? 'Payloads with unknown status'
                : f.operation && `${operationLabels[f.operation]} payloads`,
              ...(f.associations ?? []).map(
                (group) => associationName(a.affiliations, group) ?? 'Missing group',
              ),
            ]
              .filter(Boolean)
              .join(' · ')}
            <ChevronDown size={12} />
          </button>
        )}
        <fieldset className="desktop-only category-key" aria-label="Toggle object types">
          <legend>{byType ? 'Legend' : 'Object types'}</legend>
          {categories.map((c, i) => (
            <div className="category-row" key={c}>
              <button
                type="button"
                className="icon"
                aria-describedby={`type-count-${i}`}
                aria-pressed={types.includes(c)}
                onClick={() => a.filter(toggleType(f, c))}
                title={
                  f.operation && c !== 'Payload'
                    ? 'Include this type and clear the payload status filter'
                    : `${count(m.categoryCounts[i])} ${c.toLowerCase()} objects before type filter`
                }
              >
                <img
                  className="type-mark"
                  data-kind={categoryKind(c)}
                  src={keyImage(c)}
                  alt=""
                  style={{ borderColor: byType ? palettes[prefs.palette][i] : undefined }}
                />
                <span>{c}</span>
                {types.includes(c) ? <Eye size={15} /> : <EyeOff size={15} />}
              </button>
              <small id={`type-count-${i}`}>
                {f.operation && c !== 'Payload' ? '—' : count(m.categoryCounts[i])}
              </small>
            </div>
          ))}
        </fieldset>
        {!byType && (
          <button type="button" className="color-key" onClick={() => a.open('layers')}>
            <span>
              Color by {color} <ChevronDown size={14} />
            </span>
            {color === 'owner' || color === 'group' ? (
              <span className="color-swatches">
                {Array.from(s.legend ?? [], ([name, paint]) => (
                  <i key={name} title={name} className="swatch" style={{ background: paint }} />
                ))}
              </span>
            ) : (
              <>
                <span className="ramp" />
                <span>
                  {m.colorRange[0].toFixed(0)}–{m.colorRange[1].toFixed(0)}{' '}
                  {color === 'inclination' ? '°' : color === 'period' ? 'min' : 'km'}
                </span>
              </>
            )}
          </button>
        )}
        <div className="hud-actions">
          {actions.map(([id, Icon, name]) => (
            <button
              type="button"
              key={id}
              data-opens={id}
              onClick={() => (s.panel === id ? a.close() : a.open(id))}
              aria-expanded={s.panel === id}
              data-filtered={(id === 'filters' && filtered) || undefined}
            >
              <Icon size={16} />
              {name}
            </button>
          ))}
        </div>
        <StationShortcuts a={a} s={s} />
      </div>
      {manifest?.catalog && f.scope === 'all' && s.context === 'globe' && !s.panel && !s.selected && (
        <fieldset aria-label="Camera framing" className="orbit-framing">
          <button
            type="button"
            className="icon"
            title="Zoom to Earth and low orbits"
            onClick={() => a.frameView(1)}
          >
            Earth
          </button>
          <button
            type="button"
            className="icon"
            title="Zoom to the geostationary belt"
            onClick={() => a.frameView(0.19)}
          >
            GEO view
          </button>
          <button
            type="button"
            className="icon"
            title="Fit all matching orbit heights"
            onClick={() => a.frameView()}
          >
            Fit all
          </button>
        </fieldset>
      )}
      <div className={`camera-controls${s.panel ? ' has-panel' : ''}`}>
        {s.context === 'globe' && (
          <>
            <button
              type="button"
              className="icon"
              aria-label="Zoom in"
              title="Zoom in (+)"
              onClick={() => a.zoom(1.2)}
            >
              <Plus />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Zoom out"
              title="Zoom out (−)"
              onClick={() => a.zoom(1 / 1.2)}
            >
              <Minus />
            </button>
          </>
        )}
        <button
          type="button"
          className="icon"
          aria-label="Reset view"
          title="Reset view (Home)"
          onClick={a.home}
        >
          <RotateCcw />
        </button>
        {document.fullscreenEnabled && (
          <button
            type="button"
            className="icon"
            aria-label="Toggle fullscreen"
            title="Toggle fullscreen"
            onClick={() => {
              const p = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
              p.catch(() => a.notice('Fullscreen unavailable in this browser.'))
            }}
          >
            <Expand />
          </button>
        )}
        <button
          type="button"
          className="icon"
          aria-label="Keyboard shortcuts"
          title="Shortcuts (?)"
          onClick={() => a.open('help')}
        >
          <CircleHelp />
        </button>
      </div>
      <Provenance a={a} s={s} />
      {!s.panel && (
        <div className="mobile-tray">
          {actions.map(([id, Icon, name]) => (
            <button
              key={id}
              data-opens={id}
              data-filtered={(id === 'filters' && filtered) || undefined}
              type="button"
              onClick={() => a.open(id)}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
        </div>
      )}
      <div className={`status-line${mobileBusy ? ' mobile-busy' : ''}`}>
        {s.context !== 'globe' && (
          <span>
            {s.context === 'lost' ? 'Graphics interrupted' : 'WebGL 2 unavailable'} · 2D ground map
          </span>
        )}
        {s.sourceMessage && <span>{s.sourceMessage}</span>}
        {a.publicCatalogOnly && !s.manifest && !s.busy && (
          <button type="button" onClick={() => void a.refresh(true)}>
            Public catalog unavailable · Retry
          </button>
        )}
        {s.locating && (
          <button type="button" onClick={a.close}>
            Pick a point on Earth <X size={16} />
          </button>
        )}
        {s.following && s.panel !== 'inspect' && (
          <button type="button" onClick={a.follow}>
            Stop following
          </button>
        )}
        {zero && s.preview === undefined && (
          <button
            type="button"
            onClick={() => {
              if (noLeo) a.filter(clean('all'))
              else if (m.scopeCount) a.filter(clean(f.scope))
              else a.jumpToEpoch()
            }}
          >
            {noLeo
              ? 'No LEO objects · Show all orbits'
              : m.scopeCount
                ? 'No matches · Reset filters'
                : 'No valid positions · Jump to latest epoch'}
          </button>
        )}
        <span className="ephemeral" role="status">
          {s.busy || (s.computing ? 'Updating positions…' : '')}
        </span>
      </div>
      {s.notice && (
        <div role="status" className="toast">
          {s.notice}
          <button
            type="button"
            className="icon"
            aria-label="Dismiss message"
            onClick={() => a.notice('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </>
  )
}
function PanelArea({ a, s }: Part) {
  const { panel } = s
  if (!panel) return null
  const parent = a.parentPanel
  return (
    <PanelFrame
      panel={panel}
      key={panel}
      title={titles[panel]}
      onReveal={s.outside && panel === 'inspect' && !s.following ? a.showSelected : undefined}
      visit={a.panelVisit}
      back={parent ? { title: titles[parent], action: a.back } : undefined}
      onClose={a.dismiss}
      onEscape={a.close}
      size={s.size}
      onSize={a.size}
    >
      {panel === 'inspect' ? (
        <OnDemand view={InspectorContent} panel params={{ a, s }}>
          <p>Opening {s.selected?.name}…</p>
        </OnDemand>
      ) : panel === 'help' ? (
        <Shortcuts />
      ) : (
        <OnDemand view={Panels} panel params={{ a, s, panel }}>
          <p>Opening {titles[panel]}…</p>
        </OnDemand>
      )}
      {panel !== 'sources' && <Provenance a={a} s={s} embedded />}
    </PanelFrame>
  )
}

// Keep the atlas inert and Escape available even on the first, slow import.
// Closing before the next dialog mounts restores focus to the original opener.
function showLoading(dialog: HTMLDialogElement | null) {
  if (!dialog) return
  dialog.showModal()
  return () => dialog.close()
}

export function App() {
  const [atlas] = useState(() => new Atlas())
  const [problem, setProblem] = useState<string>()
  const s = useSignal(atlas.model)
  useEffect(() => {
    if (problem) return
    const keys = (event: KeyboardEvent) => {
      if (
        atlas.s.workspace ||
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.isComposing
      )
        return
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable], [role="slider"]')) return
      if (event.key === 'Home') atlas.home()
      else if (event.key === '?') atlas.open('help')
      else if (event.code === 'Space' && !target.closest('button,summary,a')) atlas.toggle()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [atlas, problem])
  if (problem) {
    return (
      <main className="startup-error">
        <section role="alert">
          <h1>Atlas unavailable</h1>
          <p>{problem}</p>
          <button type="button" className="primary" onClick={() => location.reload()}>
            Reload atlas
          </button>
        </section>
      </main>
    )
  }
  return (
    <div
      className="atlas"
      data-panel={s.panel ?? undefined}
      data-source={s.manifest?.kind}
      data-context={s.context}
      onPointerDownCapture={atlas.touch}
      onWheelCapture={atlas.touch}
      onKeyDownCapture={atlas.touch}
    >
      <svg className="type-effects" width="0" height="0" aria-hidden="true">
        <defs>
          <filter id="debris-red" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values=".33 1.06 .11 0 .14 .077 .257 .026 0 .018 .088 .294 .028 0 .035 0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>
      <Header
        entries={s.entries}
        visible={atlas.visible}
        onSelect={atlas.select}
        onOpen={atlas.open}
        onDirectory={
          s.manifest?.catalog ? (query) => atlas.workspace({ page: 'directory', query }) : undefined
        }
        onHome={atlas.home}
        onWorkspace={(page) => atlas.workspace({ page })}
        onSearchChange={atlas.searchOpened}
        profile={s.prefs.profile}
        panel={s.panel}
      />
      <main>
        <h1 className="sr-only">LEO to GEO orbital atlas</h1>
        <p id="globe-help" className="sr-only">
          Modeled satellites. Rotate with arrow keys, zoom with plus or minus, or open the catalog. Press
          slash to search.
        </p>
        <Surface a={atlas} unavailable={setProblem} />
        <Hud a={atlas} s={s} />
        <PanelArea a={atlas} s={s} />
        <input
          hidden
          type="file"
          id="local-gp"
          accept=".csv,.json"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            if (file) atlas.switchSource({ kind: 'import', file })
            e.currentTarget.value = ''
          }}
        />
      </main>
      <Deck a={atlas} s={s} />
      {s.workspace && (
        <OnDemand view={Workspace} params={{ a: atlas, s, target: s.workspace }}>
          <dialog
            ref={showLoading}
            className="toast"
            aria-label="Opening workspace"
            onCancel={() => atlas.workspace()}
          >
            Opening {s.workspace.page === 'guide' ? 'field guide' : s.workspace.page}…
            <button type="button" onClick={() => atlas.workspace()}>
              Cancel
            </button>
          </dialog>
        </OnDemand>
      )}
    </div>
  )
}

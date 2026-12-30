import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  ChartColumn,
  ChevronDown,
  CircleHelp,
  Crosshair,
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
import { Header, Inspector, PanelFrame, Shortcuts, Transport } from '../controls'
import { Atlas, type Model, type Signal } from '../core/atlas'
import {
  activeFilters,
  clean,
  leo,
  operationLabels,
  palettes,
  shownTypes,
  toggleType,
} from '../core/filters'
import { ago, count, date, stale } from '../core/policy'
import { Display } from '../scene/display'
import { Dossier } from './Dossier'
import { associationName } from '../core/entities'
import { categoryKind } from '../scene/hardware'
import './discovery.css'
import { keyImage } from './key'
import { categories, type Panel } from '../shared'

const Workspace = lazy(() => import('./Workspace'))
const Panels = lazy(() => import('./Panels'))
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

function Surface({ a }: { a: Atlas }) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    const scene = new Display(ref.current, a)
    a.start()
    if (
      ['127.0.0.1', 'localhost'].includes(location.hostname) &&
      /[?&](lab=1|bench=)/.test(location.search)
    ) {
      Object.assign(window, { __apse: { atlas: a, display: scene } })
    }
    return () => {
      scene.dispose()
      a.dispose()
      Reflect.deleteProperty(window, '__apse')
    }
  }, [a])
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

function InspectorContent({ a, s }: { a: Atlas; s: Model }) {
  const r = useSignal(a.reading)
  const { selected, manifest, prefs } = s
  if (!selected || !manifest) return null
  return (
    <Inspector
      onFrame={a.onFrame}
      key={selected.id}
      entry={selected}
      sample={r.sample}
      samples={r.samples}
      t={r.t}
      manifest={manifest}
      units={prefs.units}
      watched={a.persistable && prefs.watch.includes(selected.id)}
      following={s.following}
      groundTrack={s.layers.track}
      showPath={s.context === 'globe' && s.layers.path}
      onWatch={a.watch}
      onFollow={a.follow}
      onGroundTrack={() => a.layer({ track: !s.layers.track })}
      onGround={() => a.open('ground')}
      onSeek={a.seek}
      onSeekStart={a.beginSeek}
      onSeekEnd={a.endSeek}
      onOrbit={leo(selected) ? a.orbit : undefined}
      orbit={r.orbit}
      warning={a.warning}
      sourceAge={manifest.kind === 'public' ? ago(manifest.fetched) : undefined}
      dossier={<Dossier a={a} entry={selected} manifest={manifest} units={prefs.units} />}
      onSource={() => a.open('sources')}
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
      resetLabel={kind === 'public' ? 'Now' : kind === 'import' ? 'Reset file' : 'Reset demo'}
      eclipses={r.intervals.length ? r.intervals : undefined}
      onWindow={a.analysis.eclipseWindow}
      onRate={a.rate}
      onToggle={a.toggle}
      onSeek={a.seek}
      onSeekStart={a.beginSeek}
      onSeekEnd={a.endSeek}
      onReset={a.resetTime}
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
  const source = publicData ? (m.catalog?.satTrack ? 'Public GP' : 'CelesTrak') : m?.source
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
      {a.canSwitch && (
        <button type="button" className="fresh" onClick={a.current}>
          {a.retryPublic
            ? 'Retry public data'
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

function Hud({ a, s }: Part) {
  const { filters: f, members: m, prefs, manifest } = s
  const filtered = activeFilters(f) || s.preview !== undefined
  const types = shownTypes(f)
  const canISS = a.population?.indices.get('25544')
  const mobileBusy = s.panel && s.panel !== 'inspect'
  const zero = Boolean(manifest && !s.computing && !m.matches.length)
  const noLeo = zero && !m.scopeCount && f.scope === 'leo' && !s.entries.some(leo)
  return (
    <>
      <div className="hud">
        <button type="button" className="icon scope-button" onClick={() => a.open('scope')}>
          {f.orbit ? `${f.orbit} orbits` : f.scope === 'leo' ? 'Low Earth orbit' : 'All loaded orbits'}{' '}
          <ChevronDown size={14} />
        </button>
        <div className="count">
          <strong data-count={m.matches.length}>
            {manifest && m.mask.length ? count(m.matches.length) : '—'}
          </strong>
          {filtered && s.panel !== 'altitude' && (
            <button
              type="button"
              className="icon reset-filters"
              onClick={() => a.filter(clean(f.scope))}
            >
              Reset
            </button>
          )}
          <span>
            {filtered
              ? m.matches.length === 1
                ? 'match'
                : 'matches'
              : m.matches.length === 1
                ? 'object'
                : 'objects'}
          </span>
        </div>
        {Boolean(f.operation || f.associations?.length) && (
          <button type="button" className="icon group-focus" onClick={() => a.open('filters')}>
            {[
              f.operation && `${operationLabels[f.operation]} payloads`,
              ...(f.associations ?? []).map(
                (group) => associationName(a.affiliations, group) ?? 'Missing group',
              ),
            ]
              .filter(Boolean)
              .join(' · ')}
            <ChevronDown size={12} />
          </button>
        )}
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
              GEO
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
        <fieldset className="desktop-only category-key" aria-label="Toggle object types">
          {categories.map((c, i) => (
            <button
              type="button"
              className="icon"
              key={c}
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
                style={{
                  borderColor: s.layers.color === 'category' ? palettes[prefs.palette][i] : undefined,
                }}
              />
              {c}
            </button>
          ))}
        </fieldset>
        {s.layers.color !== 'category' && (
          <button type="button" className="icon color-key" onClick={() => a.open('layers')}>
            {s.layers.color}
            {!s.legend && (
              <>
                <span className="ramp" />
                {m.colorRange[0].toFixed(0)}–{m.colorRange[1].toFixed(0)}{' '}
                {s.layers.color === 'inclination' ? '°' : s.layers.color === 'period' ? 'min' : 'km'}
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
              onClick={() => a.open(id)}
              aria-pressed={s.panel === id}
            >
              <Icon size={16} />
              {name}
            </button>
          ))}
        </div>
        {canISS !== undefined && m.mask[canISS] === 2 && !s.selected && !s.panel && (
          <button type="button" className="icon shortcut" onClick={() => a.select({ id: '25544' })}>
            <Crosshair size={15} />
            Find ISS
          </button>
        )}
      </div>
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
          {actions
            .filter(([id]) => id !== 'layers')
            .map(([id, Icon, name]) => (
              <button key={id} data-opens={id} type="button" onClick={() => a.open(id)}>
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
  return (
    <PanelFrame
      panel={panel}
      key={panel}
      title={titles[panel]}
      onReveal={s.outside && panel === 'inspect' && !s.following ? a.showSelected : undefined}
      onClose={a.close}
      size={s.size}
      onSize={a.size}
    >
      {panel === 'inspect' ? (
        <InspectorContent a={a} s={s} />
      ) : panel === 'help' ? (
        <Shortcuts />
      ) : (
        <Suspense fallback={<p>Opening {titles[panel]}…</p>}>
          <Panels a={a} s={s} panel={panel} />
        </Suspense>
      )}
      {panel !== 'sources' && <Provenance a={a} s={s} embedded />}
    </PanelFrame>
  )
}

export function App() {
  const [atlas] = useState(() => new Atlas())
  const s = useSignal(atlas.model)
  useEffect(() => {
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
  }, [atlas])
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
        <h1 className="sr-only">APSE orbital atlas</h1>
        <p id="globe-help" className="sr-only">
          Modeled satellites. Rotate with arrow keys, zoom with plus or minus, or open the catalog. Press
          slash to search.
        </p>
        <Surface a={atlas} />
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
        <Suspense
          fallback={
            <div role="status" className="toast">
              Opening {s.workspace.page === 'guide' ? 'field guide' : s.workspace.page}…
            </div>
          }
        >
          <Workspace a={atlas} s={s} target={s.workspace} />
        </Suspense>
      )}
    </div>
  )
}

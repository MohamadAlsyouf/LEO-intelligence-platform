import { elementFetch, provisional } from '../catalog/origins'
import type { Operation } from '../catalog/operations'
import { attributionIndex } from '../attribution'
import { associationName, type Association } from './entities'
import { validateManifest } from '../catalog'
import { type SatRec, createOrbit, sampleAt } from '../physics'
import { Rig } from '../scene/rig'
import type {
  CatalogListing,
  Category,
  Entry,
  Manifest,
  Observer,
  Panel,
  Sample,
  Selection,
  SheetSize,
} from '../shared'
import { Analysis } from './analysis'
import { largeCatalog, type Pair, type Source } from './buffers'
import { cachedManifest } from './cache'
import { OrbitClock } from './clock'
import {
  between,
  clean,
  colorMembers,
  type Filters,
  heightsAt,
  leo,
  type Membership,
  type Numeric,
  membership,
  overviewScale,
  type Range,
  resampleStatic,
} from './filters'
import { DEMO_ID, DEMO_UTC, HISTORICAL_UTC, HISTORY_ID, isDemoId } from './generate'
import { DAY, inSpan, stale } from './policy'
import { Population } from './population'
import { parsePath, routePath } from './routes'
import {
  type Camera,
  decodeScene,
  defaultLayers,
  type Layers,
  type Preferences,
  preferencesFrom,
  readPreferences,
  type SceneSpec,
  STORAGE_KEY,
} from './preferences'

export class Signal<T> {
  private listeners = new Set<() => void>()
  constructor(public value: T) {}
  read = () => this.value
  listen = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  patch(fields: Partial<T>) {
    this.value = { ...this.value, ...fields }
    for (const listener of this.listeners) listener()
  }
}
export type Workspace =
  | { page: 'directory'; query?: string; unplaced?: { category: Category; operation?: Operation } }
  | { page: 'guide'; lesson?: string; comparison?: 'GSO' | 'GEO'; fragmentId?: string }
  | { page: 'rankings'; association?: Association }
export type Model = {
  workspace?: Workspace
  entries: Entry[]
  directory: CatalogListing[]
  members: Membership
  legend?: Map<string, string>
  manifest: Manifest | null
  replay?: boolean
  latest: Manifest | null
  status: string
  issues: string[]
  sourceMessage: string
  busy: string
  computing: boolean
  context: 'globe' | 'map' | 'lost'
  selected: Entry | null
  following: boolean
  outside: boolean
  panel: Panel | null
  candidates: Entry[]
  size: SheetSize
  prefs: Preferences
  layers: Layers
  filters: Filters
  preview?: Range | null
  notice: string
  observer: Observer | null
  locating: boolean
  threshold: number
  prediction: number
  revision: number
}
export type Reading = {
  t: number
  rate: number
  reference: number
  sample: Sample | null
  samples: Sample[]
  intervals: [number, number][]
  orbit: 'playing' | 'ended' | null
}
const initialMembers = membership([], new Float64Array(), 0, clean())

// Transient return points belong to the active panel stack only. They never
// enter preferences, shared scenes or a different catalog edition.
type PanelVisit = {
  scroll?: number
  focus?: string
  expanded?: number[]
  catalog?: {
    sort: 'name' | 'id' | 'category' | Numeric
    ascending: boolean
    pages: boolean
    page: number
    query: string
    offset: number
    height: number
  }
  searchName?: string
  profile?: { name: string; view: string }
}
type ParentPanel = { panel: Panel; size: SheetSize; visit: PanelVisit }
type Replay = { accept: (m: Manifest, pop: Population) => boolean; fail: () => void }
type FetchPlan = {
  source: Source
  backups?: Source[]
  scene?: SceneSpec
  substitution?: boolean
  auto?: boolean
  startup?: boolean
  replay?: Replay
}
const mark = (name: string) => {
  performance.clearMarks(name)
  performance.mark(name)
}
export class Atlas {
  readonly model: Signal<Model>
  readonly reading: Signal<Reading>
  private cursors = new Set<(t: number, sample: Sample | null) => void>()
  // Only moving marks need an update at paint frequency. Keep React state,
  // chart paths, text alternatives and the rest of the inspector independent.
  onFrame = (paint: (t: number, sample: Sample | null) => void) => {
    this.cursors.add(paint)
    paint(this.t, this.sample)
    return () => {
      this.cursors.delete(paint)
    }
  }
  readonly publicCatalogOnly = import.meta.env.VITE_PUBLIC_CATALOG_ONLY === '1'
  anchor = this.publicCatalogOnly ? Date.now() : DEMO_UTC
  readonly clock = new OrbitClock(this.anchor)
  readonly rig = new Rig()
  readonly analysis = new Analysis(() => {
    this.lastUi = 0
    this.invalidate()
  })
  invalidate = () => {}
  population?: Population
  private loading?: Population
  private sat?: SatRec
  private lastUi = 0
  private lastHeights = 0
  private dirtyMask = true
  private dirtyColors = true
  private dirtyHeights = true
  private touched = false
  private stopped = false
  private refreshTimer?: number
  private retryDelay = 3000
  private recheck = 0
  private noticeTimer?: number
  private previewRate?: number
  private history: ParentPanel[] = []
  panelVisit: PanelVisit = {}
  private previous?: Camera
  private privateCamera = false
  private pickThreshold = 10
  private pendingSeek = false
  private benchmark = false
  private restored = false
  private lastURL = ''
  private checkingCatalog = false
  private pendingObject?: string
  private routeQueued = false
  private lastOrbitStatus: Reading['orbit'] = null
  private guardSwitch = false
  // A server-side update may span many short manifest polls. These must not
  // repeatedly abort the same download or retry a rejected snapshot.
  private attemptedPublic?: string
  private failedPublic?: string
  private serviceEdition?: Manifest
  private rejectedCache?: string
  private media = matchMedia('(prefers-reduced-motion: reduce)')
  private pendingPublic?: { plan: FetchPlan; pop: Population }
  private latestCached = false
  private globeMarked = false
  private catalogMarked = false
  private pickMarked = false
  private markedCatalog = 0
  private publicSequence = 0
  private sourceGeneration = 0
  sample: Sample | null = null
  selectedIndex = -1
  pair: Pair | null = null
  reveal = false
  scrubbing = false
  t = this.anchor
  constructor() {
    const { prefs, warning } = readPreferences()
    this.model = new Signal<Model>({
      entries: [],
      directory: [],
      members: initialMembers,
      manifest: null,
      latest: null,
      status: this.publicCatalogOnly ? 'Checking public catalog…' : 'Reading local cache…',
      issues: [],
      sourceMessage: '',
      busy: this.publicCatalogOnly ? 'Checking public catalog…' : 'Preparing orbit models…',
      computing: false,
      context: 'globe',
      selected: null,
      following: false,
      outside: false,
      panel: null,
      candidates: [],
      size: 'half',
      prefs,
      layers: defaultLayers(),
      filters: clean(),
      notice: warning,
      observer: null,
      locating: false,
      threshold: 10,
      prediction: 0,
      revision: 0,
    })
    this.reading = new Signal<Reading>({
      t: this.anchor,
      rate: 1,
      reference: this.anchor,
      sample: null,
      samples: [],
      intervals: [],
      orbit: null,
    })
    this.configure()
    this.rig.home(this.t, 1, true)
  }
  get s() {
    return this.model.value
  }
  private configure = () => {
    const { motion } = this.s.prefs
    this.rig.reduced = motion === 'reduced' || (motion === 'system' && this.media.matches)
    document.documentElement.dataset.motion = this.rig.reduced ? 'reduced' : 'full'
    this.invalidate()
  }
  start() {
    this.stopped = false
    this.media.addEventListener('change', this.configure)
    const bench = new URLSearchParams(location.search).get('bench')
    if (
      !this.publicCatalogOnly &&
      ['127.0.0.1', 'localhost'].includes(location.hostname) &&
      (bench === '30000' || bench === '100000')
    ) {
      this.benchmark = true
      const wire = bench === '30000' && new URLSearchParams(location.search).get('transfer') === '1'
      this.load({
        source: { kind: 'benchmark', count: bench === '30000' ? 30000 : 100000, wire },
        startup: true,
      })
      return
    }
    this.checkingCatalog = true
    this.readLocation()
    if (!this.publicCatalogOnly && !this.loading) this.load({ source: { kind: 'demo' }, startup: true })
    void this.refresh()
    window.addEventListener('online', this.reconnect)
    window.addEventListener('popstate', this.readLocation)
    window.addEventListener('hashchange', this.readLocation)
  }
  touch = () => {
    this.touched = true
  }
  searchOpened = (open: boolean) => {
    if (open) this.touch()
  }
  private patch(fields: Partial<Model>) {
    this.model.patch(fields)
    this.invalidate()
  }
  notice = (message: string, ms = 5000) => {
    clearTimeout(this.noticeTimer)
    this.patch({ notice: message })
    if (message && ms) this.noticeTimer = window.setTimeout(() => this.patch({ notice: '' }), ms)
  }
  private readLocation = () => {
    // A single traversal can fire both popstate and hashchange.
    if (this.lastURL === location.href) return
    this.lastURL = location.href
    this.pendingObject = undefined
    if (location.hash) {
      try {
        this.restore(decodeScene(location.hash))
      } catch {
        this.notice('This link is invalid or from an unsupported version. Showing the local view.', 0)
      }
      return
    }
    const { workspace, object } = parsePath(location.pathname) ?? {}
    const lesson = window.history?.state?.lesson
    if (workspace?.page === 'guide' && !workspace.lesson && typeof lesson === 'string')
      workspace.lesson = lesson
    this.patch({ workspace })
    if (workspace) return
    if (object) {
      this.pendingObject = object
      this.resolveObject()
    } else if (this.s.selected) this.dismiss()
  }
  private resolveObject() {
    // The local demo may be ready while the first public snapshot is still in flight.
    const id = this.pendingObject
    if (!id || !this.population || this.checkingCatalog || this.loading) return
    this.pendingObject = undefined
    const index = this.population.indices.get(id)
    if (index === undefined) {
      if (this.s.selected) this.dismiss()
      this.notice('Object missing from this snapshot.')
      window.history.replaceState(null, '', `/${location.search}`)
      this.lastURL = location.href
      return
    }
    if (this.s.selected?.id !== id || this.s.panel !== 'inspect')
      this.select({ id, reveal: this.s.computing || !this.visible(this.s.entries[index], index) })
  }
  rememberGuideLesson = (lesson: string) => {
    // Back to /guide should restore the lesson that was visible when we left it,
    // even though the next lesson has since changed local study progress.
    const target = this.s.workspace
    if (target?.page !== 'guide' || this.benchmark) return
    queueMicrotask(() => {
      if (this.stopped || this.s.workspace !== target || this.lastURL !== location.href) return
      window.history.replaceState({ lesson }, '', `/guide${location.search}`)
      this.lastURL = location.href
    })
  }
  private syncRoute() {
    if (this.benchmark || this.routeQueued || !this.lastURL) return
    this.pendingObject = undefined
    this.routeQueued = true
    // A single action can close a workspace and select an object. Record only
    // the final destination, without an intermediate atlas history entry.
    queueMicrotask(() => {
      this.routeQueued = false
      if (this.stopped || this.lastURL !== location.href) return
      const { workspace, selected } = this.s
      const path = routePath({
        workspace,
        object: this.persistable ? selected?.id : undefined,
      })
      if (path === location.pathname && !location.hash) return
      window.history.pushState(null, '', path + location.search)
      this.lastURL = location.href
    })
  }
  private discardPending() {
    this.pendingPublic?.pop.dispose()
    this.pendingPublic = undefined
  }
  private activatePending() {
    const next = this.pendingPublic
    if (!next) return false
    if (this.touched && this.population) {
      this.discardPending()
      return false
    }
    this.pendingPublic = undefined
    this.load(next.plan, next.pop)
    return true
  }
  private consider(manifest: Manifest, cached = false, preferStored = false) {
    const { manifest: current, latest } = this.s
    const incoming = this.pendingPublic || (this.loading && latest?.id === this.attemptedPublic)
    // Polling may finish out of order, even while the demo is still starting.
    if (
      (current?.kind === 'public' && current.generated > manifest.generated) ||
      ((this.latestCached || incoming || this.s.replay) &&
        latest &&
        latest.generated > manifest.generated)
    ) {
      this.patch({ status: 'Service returned an older publication. Keeping the newer local snapshot.' })
      return
    }
    if (incoming && latest?.id === manifest.id) return
    this.latestCached = cached
    this.patch({ latest: manifest })
    if (
      manifest.id === current?.id ||
      (this.touched && current) ||
      this.guardSwitch ||
      manifest.id === this.attemptedPublic
    )
      return
    const source: Source = { kind: 'public', id: manifest.id, cached, preferStored }
    const plan = { source, auto: true }
    if (!current && this.loading && !this.attemptedPublic) {
      // Start once the service and device editions have been compared. Leave
      // the first usable demo and any user action in control of activation.
      this.discardPending()
      this.pendingPublic = { plan, pop: new Population(source) }
      return
    }
    this.load(plan)
  }
  private reconnect = () => {
    if (!this.loading && (!this.s.manifest || this.s.prefs.autoRefresh)) void this.refresh()
  }
  private retryLater() {
    if (this.stopped || (this.s.manifest && !this.s.prefs.autoRefresh)) return
    clearTimeout(this.refreshTimer)
    this.refreshTimer = window.setTimeout(this.reconnect, this.retryDelay)
    this.retryDelay = Math.min(60_000, this.retryDelay * 2)
  }
  // The cloud artifact contains a verified public release independent of the API.
  // Use it only for an empty globe. Never apply a saved scene to a different ID.
  private async recoverStartup(generation: number, saved?: Manifest) {
    if (this.stopped || generation !== this.sourceGeneration || this.s.manifest || this.loading) return
    this.patch({ busy: 'Opening backup catalog…' })
    const candidates: { generated: number; source: Source }[] = []
    if (saved && saved.id !== this.rejectedCache) {
      try {
        const m = validateManifest(saved)
        if (m.kind === 'public' && m.retain)
          candidates.push({ generated: m.generated, source: { kind: 'public', id: m.id, cached: true } })
      } catch {
        // An invalid local header cannot rule out the bundled edition.
      }
    }
    try {
      const response = await fetch('/catalog/manifest.json', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      })
      if (!response.ok) throw Error()
      const m = validateManifest(await response.json())
      if (m.kind === 'public' && m.retain)
        candidates.push({ generated: m.generated, source: { kind: 'public', id: m.id, bundled: true } })
    } catch {
      // A single-host install may not have a deployment backup.
    }
    if (this.stopped || generation !== this.sourceGeneration) return
    this.tryBackup(candidates.sort((a, b) => b.generated - a.generated).map((item) => item.source))
  }
  private tryBackup([source, ...backups]: Source[]) {
    if (source) this.load({ auto: true, source, backups })
    else {
      this.patch({ busy: '', status: 'Reconnecting to the catalog service.' })
      this.retryLater()
    }
  }
  refresh = async (manual = false) => {
    if (this.stopped || this.benchmark) return
    const sequence = ++this.publicSequence
    try {
      await this.checkCatalog(sequence, manual)
    } finally {
      // A reconnect can supersede the startup request. Only the newest check
      // knows whether an incoming public worker will replace the local demo.
      if (!this.stopped && sequence === this.publicSequence) {
        this.checkingCatalog = false
        this.resolveObject()
      }
    }
  }
  private async checkCatalog(sequence: number, manual: boolean) {
    if (this.publicCatalogOnly && !this.s.manifest && !this.loading) {
      this.guardSwitch = false
      this.patch({ busy: 'Checking public catalog…', ...(manual && { notice: '' }) })
    }
    // Deduplicate in-flight work, but don't blacklist a failed ID forever.
    if (!this.loading && (this.publicCatalogOnly || manual)) this.attemptedPublic = undefined
    clearTimeout(this.refreshTimer)
    let updating = false
    let service: Manifest | undefined
    // Read only the small metadata here. The population worker verifies
    // cached bytes and their exact edition before changing the active view.
    const browser =
      !this.s.latest || !this.s.manifest ? cachedManifest().catch(() => undefined) : undefined
    try {
      const response = await fetch('/api/manifest', {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw Error()
      const result = await response.json()
      if (this.stopped || sequence !== this.publicSequence) return
      updating = Boolean(result.refreshing)
      this.patch({
        status:
          typeof result.status === 'string' ? result.status.slice(0, 300) : 'Catalog service ready',
      })
      if (result.manifest) {
        const meta = validateManifest(result.manifest)
        if (meta.kind !== 'public') throw Error()
        service = meta
        this.serviceEdition = meta
      }
      if (manual)
        this.notice(
          !service
            ? 'No public catalog is available yet.'
            : service.id === this.s.manifest?.id
              ? 'You’re viewing the latest available catalog.'
              : 'Public catalog available.',
        )
    } catch {
      if (!this.stopped && sequence === this.publicSequence) {
        this.patch({ status: 'Catalog service unavailable.' })
        if (manual) this.notice('Could not check for updates. Try again later.')
      }
    }
    if (this.stopped || sequence !== this.publicSequence) return
    const saved = await browser
    let preferStored = false
    if (this.stopped || sequence !== this.publicSequence) return
    if (this.publicCatalogOnly && !service && !this.s.manifest && !this.loading) {
      void this.recoverStartup(this.sourceGeneration, saved)
      return
    }
    if (saved && saved.id !== this.rejectedCache) {
      try {
        const m = validateManifest(saved)
        if (m.kind === 'public' && m.retain && service?.id === m.id) {
          // The worker still verifies every byte. A bad or missing copy
          // falls through to the normal service request for this exact ID.
          preferStored = service.retain && m.generated === service.generated && m.bytes === service.bytes
        } else if (m.kind === 'public' && m.retain && (!service || m.generated > service.generated)) {
          if (service)
            this.patch({
              status: 'Service returned an older publication. Checking the newer local snapshot.',
            })
          this.consider(m, true)
          service = undefined
        }
      } catch {
        /* Discard invalid persisted data. */
      }
    }
    if (service) this.consider(service, false, preferStored)
    if (this.publicCatalogOnly && !service && !this.loading) {
      this.retryLater()
      return
    }
    if (service && service.id === this.s.manifest?.id) this.retryDelay = 3000
    if (!updating) this.recheck = 0
    if (this.stopped || sequence !== this.publicSequence || !this.s.prefs.autoRefresh) return
    const delay = updating && this.recheck++ < 45 ? 2500 : 300_000
    this.refreshTimer = window.setTimeout(() => void this.refresh(), delay)
  }
  private cancelSource() {
    this.sourceGeneration++
    this.discardPending()
    this.loading?.dispose()
    this.loading = undefined
  }
  private load(plan: FetchPlan, prepared?: Population) {
    this.cancelSource()
    if (plan.auto && plan.source.kind === 'public' && this.s.latest?.id === plan.source.id)
      this.attemptedPublic = plan.source.id
    if (plan.source.kind === 'public' && !plan.source.cached && !plan.source.bundled && !plan.replay)
      this.failedPublic = undefined
    const generation = this.sourceGeneration
    this.patch({
      busy:
        plan.source.kind === 'public'
          ? 'Loading public snapshot…'
          : plan.source.kind === 'import'
            ? 'Checking GP file…'
            : 'Preparing orbit models…',
    })
    const pop = prepared ?? new Population(plan.source)
    this.loading = pop
    pop.listen(
      (manifest, issues) => {
        if (this.stopped || pop !== this.loading || generation !== this.sourceGeneration) return
        if (plan.replay && !plan.replay.accept(manifest, pop)) {
          this.cancelSource()
          this.patch({ busy: '' })
          plan.replay.fail()
          return
        }
        const activate = () => {
          if (this.stopped || pop !== this.loading || generation !== this.sourceGeneration) return
          // Respect interaction with an existing population. If startup
          // failed there is no scene to keep, so finish the first load.
          if (plan.auto && this.touched && this.population) {
            this.cancelSource()
            this.patch({ busy: '' })
            return
          }
          // An automatic public update resumes at live UTC, 1×. Keep the
          // current scene pickable while the next worker computes its first
          // interval. Recheck user intent and time coverage when it arrives.
          if (plan.auto && this.population && !pop.prepareLive(Date.now())) {
            pop.onPair = activate
            return
          }
          // Keep the current population and dialog intact until a replay
          // has both its verified identity and its first paused interval.
          if (plan.replay && plan.scene && !pop.at(plan.scene.t, 0)) {
            pop.onPair = activate
            return
          }
          this.commit(pop, manifest, issues, plan)
        }
        activate()
      },
      (message) => {
        if (this.stopped) return
        if (pop === this.population) {
          this.notice(message, 0)
          return
        }
        if (pop !== this.loading) return
        this.loading = undefined
        pop.dispose()
        if (plan.backups) {
          // A second manifest check may already have prepared a live worker.
          // Consume it before retrying so its pending ID cannot block recovery.
          if (!this.activatePending()) this.tryBackup(plan.backups)
          return
        }
        this.patch({ busy: '' })
        if (plan.replay) {
          plan.replay.fail()
          return
        }
        if (plan.startup && plan.source.kind === 'demo' && this.activatePending()) return
        const missing = () => {
          if (generation !== this.sourceGeneration || this.stopped) return
          // Explicit local replay failures returned above. An unavailable shared
          // link has the same fallback on initial load and on a hash change.
          if (this.publicCatalogOnly) {
            if (!this.s.manifest) {
              if (plan.scene) {
                this.guardSwitch = false
                this.notice('Linked snapshot unavailable. Opening the current catalog.', 8500)
                void this.refresh()
              } else {
                void this.recoverStartup(generation)
              }
              return
            }
            if (plan.auto) this.retryLater()
            else this.notice(`${message} Keeping the current view.`, 8500)
          } else if (plan.scene && plan.source.kind !== 'demo') {
            this.load({
              source: { kind: 'demo' },
              substitution: true,
              scene: {
                ...plan.scene,
                snapshot: DEMO_ID,
                t: DEMO_UTC,
                selection: undefined,
                camera: undefined,
                filters: clean(),
              },
            })
          } else if (!this.s.manifest && plan.source.kind !== 'demo') {
            this.notice(`${message} Opening the synthetic demo.`, 8500)
            this.load({ source: { kind: 'demo' }, startup: true })
          } else
            this.notice(
              message + (this.s.manifest ? ' Keeping the current view.' : ''),
              this.s.manifest ? 8500 : 0,
            )
          this.resolveObject()
        }
        if (
          plan.source.kind === 'public' &&
          plan.source.cached &&
          this.latestCached &&
          this.s.latest?.id === plan.source.id
        ) {
          this.rejectedCache = plan.source.id
          this.latestCached = false
          this.attemptedPublic = undefined
          this.patch({
            latest: undefined,
            status: 'Stored snapshot unavailable. Checking the catalog service.',
          })
          if (this.serviceEdition) {
            this.consider(this.serviceEdition)
            if (this.loading) return
          }
        }
        if (plan.source.kind === 'public' && !plan.source.cached && !plan.source.bundled) {
          const source = plan.source
          this.failedPublic = source.id
          void cachedManifest()
            .catch(() => undefined)
            .then((saved) => {
              if (generation !== this.sourceGeneration || this.stopped) return
              if (this.publicCatalogOnly && plan.auto && !this.s.manifest) {
                void this.recoverStartup(
                  generation,
                  source.preferStored && saved?.id === source.id ? undefined : saved,
                )
                return
              }
              if (saved?.id === source.id && saved.id !== this.rejectedCache && !source.preferStored) {
                this.load({ ...plan, source: { ...source, cached: true } })
                return
              }
              // A link or explicit switch always requires its exact edition.
              // A failed startup can still use a verified copy. Never
              // replace an active scene after the user has touched it.
              if (
                saved &&
                saved.id !== source.id &&
                saved.id !== this.rejectedCache &&
                plan.auto &&
                (!this.s.manifest || (!this.touched && this.s.manifest.kind === 'demo'))
              ) {
                try {
                  const meta = validateManifest(saved)
                  if (meta.retain && meta.kind === 'public') {
                    this.load({ auto: true, source: { kind: 'public', id: meta.id, cached: true } })
                    return
                  }
                } catch {
                  /* The last copy is unusable. Preserve the active view. */
                }
              }
              missing()
            })
        } else missing()
      },
    )
  }
  private commit(pop: Population, manifest: Manifest, issues: string[], plan: FetchPlan) {
    const preserve =
      this.touched &&
      !this.s.manifest &&
      ((plan.startup && manifest.kind === 'demo') || (plan.auto && manifest.kind === 'public'))
    this.population?.dispose()
    this.population = pop
    this.loading = undefined
    if (this.publicCatalogOnly && plan.auto && plan.source.kind === 'public') {
      if (plan.backups || plan.source.cached) {
        if (!this.s.latest || manifest.generated > this.s.latest.generated) {
          this.latestCached = true
          this.patch({ latest: manifest })
        }
        this.patch({ status: 'Showing a verified backup of the public catalog.' })
        if (this.s.prefs.autoRefresh) this.retryLater()
      } else this.retryDelay = 3000
    }
    if (plan.source.kind === 'public' && plan.source.cached && this.s.latest?.id === manifest.id) {
      this.latestCached = true
      this.failedPublic = undefined
      if (this.serviceEdition && manifest.generated > this.serviceEdition.generated) {
        this.patch({
          status: 'Service returned an older publication. Keeping the newer local snapshot.',
        })
      }
    }
    if (plan.replay && (!this.s.latest || this.s.latest.generated < manifest.generated)) {
      this.latestCached = false
      this.patch({ latest: manifest })
    }
    if (
      plan.source.kind === 'public' &&
      !plan.source.cached &&
      !plan.backups &&
      !plan.replay &&
      this.rejectedCache
    ) {
      this.rejectedCache = undefined
      this.patch({
        status: 'Stored copy unavailable. Using a verified publication from the catalog service.',
      })
    }
    this.pair = null
    pop.onPair = () => this.invalidate()
    this.sat = undefined
    this.sample = null
    this.selectedIndex = -1
    this.previous = undefined
    this.history = []
    this.panelVisit = {}
    this.analysis.select()
    this.previewRate = undefined
    this.anchor =
      manifest.kind === 'historical'
        ? HISTORICAL_UTC
        : manifest.kind === 'public'
          ? Date.now()
          : manifest.kind === 'import'
            ? Math.round(manifest.epochs[1])
            : DEMO_UTC
    if (!preserve) this.clock.reset(this.anchor, manifest.kind === 'public')
    else if (manifest.kind === 'public' && !this.pendingSeek) {
      // Apply a startup pause or speed change at current UTC. Leave a
      // deliberate choice of simulation time alone.
      if (this.clock.rate === 1) this.clock.reset(this.anchor, true)
      else this.clock.set(this.anchor, this.clock.rate)
    }
    this.t = this.clock.at()
    this.lastHeights = 0
    this.lastUi = 0
    this.dirtyMask = this.dirtyHeights = true
    const filters = clean(manifest.kind === 'benchmark' && manifest.valid === 100000 ? 'all' : 'leo')
    if (!pop.entries.some(leo)) filters.scope = 'all'
    this.privateCamera = false
    this.patch({
      entries: pop.entries,
      directory: pop.directory,
      replay: false,
      manifest,
      issues,
      busy: '',
      computing: true,
      members: initialMembers,
      legend: undefined,
      panel: preserve ? this.s.panel : null,
      selected: null,
      following: false,
      filters: preserve ? this.s.filters : filters,
      preview: undefined,
      layers: preserve ? this.s.layers : defaultLayers(),
      locating: false,
      // Only describe a substitution when the replacement actually opened.
      sourceMessage: plan.substitution
        ? 'Linked snapshot unavailable. Showing a synthetic demo at its own epoch.'
        : '',
      workspace: plan.replay ? undefined : this.s.workspace,
      revision: this.s.revision + 1,
    })
    if (!preserve) this.rig.home(this.t, this.overviewZoom(), true)
    if (plan.scene) this.applyScene(plan.scene)
    if (plan.auto && plan.source.kind === 'public' && plan.source.cached && this.failedPublic)
      this.notice('Public download unavailable. Using the last verified snapshot on this device.', 8500)
    if (manifest.kind === 'historical' && !plan.scene) this.select({ id: '25544' })
    // Publish the matching membership and time before the next paint.
    if (plan.auto || plan.replay) this.tick(performance.now())
    else this.population.at(this.clock.at(), this.clock.rate)
    this.activatePending()
    this.resolveObject()
    if (!plan.auto && !plan.startup && (!plan.scene || plan.replay || !location.hash)) this.syncRoute()
  }
  switchSource = (source: Source) => {
    if (this.publicCatalogOnly && (source.kind === 'demo' || source.kind === 'benchmark')) return
    this.touch()
    this.guardSwitch = true
    this.patch({ sourceMessage: '' })
    this.load({ source })
  }
  current = () => {
    if (this.s.latest)
      this.switchSource({ kind: 'public', id: this.s.latest.id, cached: this.latestCached })
  }
  replay = (scene: SceneSpec, replay: Replay) => {
    this.touch()
    if (this.population && this.s.manifest?.id === scene.snapshot) {
      if (replay.accept(this.s.manifest, this.population)) this.restore(scene)
      else replay.fail()
      return
    }
    const source: Source = { kind: 'public', id: scene.snapshot, readOnly: true }
    try {
      this.load({ source, scene, replay })
    } catch {
      this.cancelSource()
      this.patch({ busy: '' })
      replay.fail()
      return
    }
    const generation = this.sourceGeneration
    return () => {
      if (this.sourceGeneration === generation && this.loading) {
        this.cancelSource()
        this.patch({ busy: '' })
      }
    }
  }
  get earlier() {
    const { manifest, latest } = this.s
    return (
      this.s.replay &&
      manifest?.kind === 'public' &&
      latest &&
      manifest.id !== latest.id &&
      manifest.generated <= latest.generated
    )
  }
  private overviewZoom(fitAll = false) {
    const { filters: f, entries, manifest, members } = this.s
    return overviewScale(
      entries,
      f,
      this.t,
      fitAll || !manifest?.catalog,
      !this.s.computing && Math.abs(members.instant - this.t) < 1000 ? members.heights : undefined,
      f.associations?.length ? this.affiliations : undefined,
    )
  }
  private tickUi(now: number) {
    this.lastUi = now
    const orbit = this.clock.orbit?.status ?? null
    this.lastOrbitStatus = orbit
    this.reading.patch({
      t: this.t,
      rate: this.clock.rate,
      reference: this.s.manifest?.kind === 'public' ? Date.now() : this.anchor,
      sample: this.sample,
      samples: this.sample ? this.analysis.samples : [],
      intervals: this.analysis.intervals,
      orbit,
    })
  }
  tick(now: number) {
    this.t = this.clock.at(now)
    this.pair = this.population?.at(this.t, this.clock.rate) ?? null
    if (!this.pair && this.population) {
      const rate = this.population.sustainableRate(this.clock.rate)
      if (rate !== this.clock.rate) {
        this.clock.limit(rate, now)
        this.lastUi = 0
        this.notice(`Reduced playback to ${rate}× because positions were arriving late.`)
      }
    }
    this.sample =
      this.sat && this.s.selected && inSpan(this.s.selected.epoch, this.t)
        ? sampleAt(this.sat, this.t)
        : null
    if (this.sample) this.analysis.update(this.t, this.scrubbing)
    const { filters, layers, panel, members } = this.s
    const dynamic = Boolean(
      filters.altitude || layers.color === 'altitude' || panel === 'altitude' || panel === 'catalog',
    )
    if (this.population && this.s.computing === Boolean(this.pair)) this.patch({ computing: !this.pair })
    if (this.pair && this.t !== members.instant && this.previewRate === undefined) {
      const boundary = this.t <= members.safeAfter || this.t >= members.safeBefore
      const due = now - this.lastHeights >= (dynamic ? 900 : 8000)
      const accelerated = dynamic && Math.abs(this.t - members.instant) >= 60_000
      if (!this.clock.rate || boundary || due || accelerated) this.dirtyHeights = true
    }
    if (this.pair && (this.dirtyHeights || this.dirtyMask || this.dirtyColors)) {
      this.updateMembers(this.dirtyHeights, now)
    }
    if (
      !this.lastUi ||
      now - this.lastUi >= (this.clock.rate ? 100 : 30_000) ||
      this.lastOrbitStatus !== (this.clock.orbit?.status ?? null)
    )
      this.tickUi(now)
  }
  private updateMembers(resample: boolean, now = performance.now()) {
    if (!this.pair) return
    const { entries, filters, preview, prefs, layers, selected } = this.s
    const heights = resample ? heightsAt(this.pair, this.t) : this.s.members.heights
    if (resample && this.sample && this.selectedIndex >= 0)
      heights[this.selectedIndex] = this.sample.height
    if (resample) this.lastHeights = now
    const color = layers.color
    const safe = prefs.palette === 'safe'
    const legend = color === 'owner' || color === 'group' ? this.population?.index?.[color] : undefined
    let m: Membership | null = null
    if (!this.dirtyMask) {
      // Recolor the same sample without changing its timestamp or expiry.
      if (!resample) m = this.s.members
      else if (!filters.altitude && preview === undefined)
        m = resampleStatic(this.s.members, heights, this.t)
    }
    if (!m) {
      m = membership(
        entries,
        heights,
        resample ? this.t : this.s.members.instant,
        filters,
        color,
        safe,
        preview,
        legend,
        filters.associations?.length ? this.affiliations : undefined,
      )
    } else if (this.dirtyColors || color === 'altitude') {
      m = colorMembers(entries, m, color, safe, legend)
    }
    this.dirtyMask = this.dirtyHeights = this.dirtyColors = false
    this.patch({ members: m, legend })
    if (
      selected &&
      preview === undefined &&
      m.mask[this.selectedIndex] !== 2 &&
      this.sample &&
      !this.s.computing
    ) {
      this.clear(false)
      this.notice('Selection is outside the current filters.')
    }
  }
  rendered(textured: boolean) {
    for (const paint of this.cursors) paint(this.t, this.sample)
    if (textured && !this.globeMarked) {
      mark('leo-to-geo.globe')
      this.globeMarked = true
    }
    if (this.pair && this.s.members.mask.length === this.s.entries.length) {
      if (this.markedCatalog !== this.s.revision && this.s.manifest) {
        mark(`leo-to-geo.catalog.${this.s.manifest.kind}`)
        this.markedCatalog = this.s.revision
      }
      if (!this.catalogMarked) {
        mark('leo-to-geo.catalog')
        this.catalogMarked = true
      }
      if (this.s.members.matches.length && !this.pickMarked) {
        mark('leo-to-geo.pick')
        this.pickMarked = true
      }
      if (this.pendingSeek) {
        mark('leo-to-geo.seek')
        this.pendingSeek = false
      }
    }
  }
  get affiliations() {
    return attributionIndex(this.s.entries, this.s.manifest?.kind ?? 'demo')
  }
  workspace = (target?: Workspace) => {
    this.touch()
    this.patch({ workspace: target })
    this.syncRoute()
  }
  showPopulation = (filters: Filters) => {
    this.workspace()
    this.cancelPreview()
    this.filter(filters)
    this.home()
  }
  get parentPanel() {
    return this.history.at(-1)?.panel
  }
  private rememberPanel(focus?: string) {
    const { panel, size } = this.s
    if (!panel) return
    this.panelVisit.focus = focus
    this.history.push({ panel, size, visit: this.panelVisit })
  }
  openChild = (panel: Panel) => this.open(panel, true)
  open = (panel: Panel, nested = false) => {
    this.touch()
    if (this.s.panel === panel) return
    if (this.s.panel === 'altitude') this.cancelPreview()
    // Selecting an existing parent returns there. Peer toolbar controls
    // replace one another instead of building a trail of unrelated tools.
    const parent = this.history.findIndex((entry) => entry.panel === panel)
    if (parent >= 0) {
      this.returnTo(parent)
      return
    }
    if (nested || this.s.panel === 'inspect') this.rememberPanel(nested ? panel : undefined)
    else this.history.length = this.history.findIndex((entry) => entry.panel === 'inspect') + 1
    this.panelVisit = {}
    this.patch({
      panel,
      size: panel === 'catalog' || panel === 'scope' ? 'full' : 'half',
      locating: false,
    })
    if (
      panel === 'ground' &&
      this.s.observer &&
      (!this.analysis.passes || this.t < this.s.prediction || this.t >= this.s.prediction + DAY)
    )
      this.observe(this.s.observer)
    if (panel === 'altitude' || panel === 'catalog') this.dirtyHeights = true
  }
  size = (size: SheetSize) => this.patch({ size })
  close = () => {
    if (this.s.locating) {
      this.patch({ locating: false, size: 'half' })
      return
    }
    this.back()
  }
  back = () => {
    if (!this.history.length) return this.dismiss()
    if (this.s.panel === 'altitude') this.cancelPreview()
    this.returnTo(this.history.length - 1)
  }
  private returnTo(index: number) {
    const [{ panel, size, visit }, ...exited] = this.history.splice(index)
    if (this.s.panel === 'inspect' || exited.some((entry) => entry.panel === 'inspect')) this.clear()
    this.panelVisit = visit
    if (panel === 'catalog' || panel === 'altitude') this.dirtyHeights = true
    this.patch({ panel, size, locating: false })
  }
  dismiss = () => {
    if (this.s.panel === 'altitude') this.cancelPreview()
    this.history = []
    this.panelVisit = {}
    if (this.s.selected) this.clear()
    this.patch({ panel: null, locating: false })
  }
  clear = (restore = true) => {
    if (this.s.selected) this.syncRoute()
    this.clearSelection(restore)
  }
  private clearSelection(restore: boolean) {
    if (restore && this.previous) this.rig.go(this.previous)
    this.previous = undefined
    this.analysis.select()
    this.selectedIndex = -1
    this.sat = undefined
    this.sample = null
    this.reveal = false
    if (this.clock.orbit) this.clock.speed(0)
    this.lastUi = 0
    // A filter can invalidate the selection while another tool is open. Only
    // the object-specific panels depend on it. Keep the originating list.
    this.history = this.history.filter(({ panel }) => panel !== 'inspect' && panel !== 'ground')
    const leaving = this.s.panel === 'inspect' || this.s.panel === 'ground'
    const parent = leaving ? this.history.pop() : undefined
    if (leaving) {
      this.panelVisit = parent?.visit ?? {}
      if (parent?.panel === 'catalog') this.dirtyHeights = true
    }
    this.patch({
      selected: null,
      following: false,
      outside: false,
      ...(leaving
        ? { panel: parent?.panel ?? null, size: parent?.size ?? 'half', locating: false }
        : {}),
    })
  }
  inspectFromPanel = (selection: Selection) => this.choose(selection, 'push')
  replaceSelection = (selection: Selection) => this.choose(selection, 'replace')
  select = (selection: Selection, keepCamera = false) => this.choose(selection, 'new', keepCamera)
  private choose(
    { id, reveal }: Selection,
    navigation: 'new' | 'push' | 'replace' | 'scene',
    keepCamera = false,
  ) {
    this.touch()
    const idx = this.population?.indices.get(id)
    if (idx === undefined) {
      this.notice('Object missing from this snapshot.')
      return
    }
    const entry = this.s.entries[idx]
    // An explicit choice in the still-active catalog is newer than any source
    // request in flight, including an asynchronous IndexedDB lookup.
    this.cancelSource()
    if (this.s.busy) this.patch({ busy: '' })
    if (this.s.preview !== undefined) this.cancelPreview()
    if (reveal) this.filter(clean(leo(entry) ? this.s.filters.scope : 'all'))
    if (!this.s.selected) this.previous = this.rig.snapshot
    this.sat = createOrbit(entry)
    this.analysis.select(entry, this.sat)
    if (this.clock.orbit) this.clock.speed(0)
    this.selectedIndex = idx
    // Switching directly between stations replaces just the inspector. The
    // parent still points to the original row, even in a filtered catalog.
    if (navigation !== 'replace' || this.s.panel !== 'inspect') this.history = []
    if (navigation === 'push') this.rememberPanel(id)
    this.panelVisit = {}
    this.lastUi = 0
    this.reveal = !keepCamera
    this.t = this.clock.at()
    this.sample = inSpan(entry.epoch, this.t) ? sampleAt(this.sat, this.t) : null
    if (this.sample) this.analysis.update(this.t, false)
    this.tickUi(performance.now())
    this.patch({
      selected: entry,
      panel: 'inspect',
      size: 'half',
      following: false,
      outside: false,
      locating: false,
    })
    mark('leo-to-geo.selection.input')
    if (navigation !== 'scene') this.syncRoute()
  }
  candidates = (indices: number[]) => {
    if (indices.length === 1) this.select({ id: this.s.entries[indices[0]].id })
    else if (indices.length) {
      this.patch({ candidates: indices.map((i) => this.s.entries[i]) })
      this.open('candidates')
    }
  }
  // Most selections leave the altitude editor without applying its preview.
  // Mask 1 is the context outside that preview, still eligible at saved bounds.
  visible = (_: Entry, index: number) => {
    const { members, preview, filters } = this.s
    return preview === undefined
      ? members.mask[index] === 2
      : Boolean(members.mask[index]) && between(members.heights[index], filters.altitude)
  }
  home = () => {
    this.touch()
    this.clear(false)
    this.cancelPreview()
    this.previous = undefined
    this.history = []
    this.panelVisit = {}
    this.patch({ panel: null, locating: false })
    this.rig.home(this.clock.at(), this.overviewZoom(), this.privateCamera)
    this.privateCamera = false
  }
  follow = () => {
    if (!this.sample && !this.s.following) {
      this.notice('No valid position at this instant.')
      return
    }
    this.reveal = !this.s.following
    if (!this.reveal) this.rig.stop()
    this.patch({ following: !this.s.following })
  }
  markOutside = (outside: boolean) => {
    if (this.s.outside !== outside) this.patch({ outside })
  }
  showSelected = () => {
    this.reveal = true
    this.invalidate()
  }
  interrupt = (rotate = true) => {
    this.touch()
    this.reveal = false
    this.rig.stop()
    if (rotate && this.s.following) this.patch({ following: false })
    this.invalidate()
  }
  frameView = (zoom = this.overviewZoom(true)) => {
    this.interrupt(false)
    this.rig.go({ ...this.rig.snapshot, zoom })
  }
  zoom = (factor: number) => {
    this.interrupt(false)
    this.rig.zoom(factor)
  }
  private timeChanged(jump = false) {
    this.touch()
    this.previewRate = undefined
    if (jump) {
      this.population?.cancel()
      this.pendingSeek = true
      this.dirtyHeights = true
      mark('leo-to-geo.seek.input')
    } else this.population?.setDirection(this.clock.rate)
    this.lastUi = 0
    this.invalidate()
  }
  seek = (t: number) => {
    if (!Number.isFinite(t) || t < Date.UTC(1957, 0, 1) || t > Date.UTC(2200, 0, 1)) {
      this.notice('Enter a UTC date from 1957 to 2199.')
      return
    }
    this.clock.set(t)
    this.timeChanged(true)
  }
  beginSeek = () => {
    this.scrubbing = true
  }
  endSeek = () => {
    this.scrubbing = false
    this.lastUi = 0
    this.invalidate()
  }
  rate = (rate: number) => {
    if (Math.abs(rate) > 120 && largeCatalog(this.s.entries.length)) {
      this.notice('This catalog uses a 120× playback limit to keep positions current.')
      rate = 120 * Math.sign(rate)
    }
    this.clock.speed(rate)
    this.timeChanged()
  }
  toggle = () => {
    this.clock.toggle()
    this.timeChanged()
  }
  resetTime = () => {
    const live = this.s.manifest?.kind === 'public'
    this.clock.reset(live ? Date.now() : this.anchor, live)
    this.timeChanged(true)
  }
  jumpToEpoch = () => {
    const { entries, filters } = this.s
    let epoch = -Infinity
    for (const e of entries) if (filters.scope === 'all' || leo(e)) epoch = Math.max(epoch, e.epoch)
    if (Number.isFinite(epoch)) {
      this.filter(clean(filters.scope))
      this.seek(Math.round(epoch))
    }
  }
  orbit = () => {
    const active = this.clock.orbit
    if (active?.status === 'playing') this.rate(0)
    else if (active) this.seek(active.start)
    else if (this.s.selected && this.sample && leo(this.s.selected)) {
      const now = performance.now()
      const end = this.clock.at(now) + this.s.selected.period * 60_000
      if (!inSpan(this.s.selected.epoch, end)) {
        this.notice('A full orbit would exceed the 14-day model limit. Choose an earlier time.')
        return
      }
      this.clock.playOrbit(this.s.selected.period, now)
      this.timeChanged()
    }
  }
  filter = (filters: Filters, preview?: Range | null) => {
    this.touch()
    const changed =
      this.s.filters.scope !== filters.scope ||
      this.s.filters.orbit !== filters.orbit ||
      this.s.filters.associations !== filters.associations
    this.dirtyMask = true
    if (filters.altitude && preview === undefined) this.dirtyHeights = true
    this.patch({ filters, preview })
    if (changed) this.rig.home(this.t, this.overviewZoom())
    mark('leo-to-geo.filter.input')
  }
  startPreview = () => {
    if (this.previewRate !== undefined) return
    this.previewRate = this.clock.hold()
    this.lastUi = 0
    this.dirtyHeights = true
    this.invalidate()
  }
  endPreview = () => {
    if (this.previewRate === undefined) return
    this.clock.release(this.previewRate)
    this.previewRate = undefined
    this.lastUi = 0
    this.invalidate()
  }
  preview = (bounds: Range | null | undefined) => {
    this.patch({ preview: bounds })
    this.dirtyMask = true
  }
  cancelPreview = () => {
    this.endPreview()
    if (this.s.preview !== undefined) this.preview(undefined)
  }
  layer = (fields: Partial<Layers>) => {
    this.touch()
    this.patch({
      layers: { ...this.s.layers, ...fields },
      legend: fields.color ? undefined : this.s.legend,
    })
    if (fields.color) {
      this.dirtyColors = true
      if (fields.color === 'altitude' || this.s.filters.altitude || this.s.preview !== undefined)
        this.dirtyHeights = true
    }
  }
  preferences = (fields: Partial<Preferences>) => {
    let prefs: Preferences
    try {
      prefs = preferencesFrom({ ...this.s.prefs, ...fields })
    } catch {
      this.notice('Invalid preferences. Check names and saved filters.')
      return false
    }
    this.patch({ prefs })
    this.configure()
    this.dirtyMask = true
    if (fields.autoRefresh === true) void this.refresh()
    if (fields.autoRefresh === false && (!this.publicCatalogOnly || this.s.manifest))
      clearTimeout(this.refreshTimer)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      this.notice('Storage blocked. Changes apply to this tab only.')
      return false
    }
    return true
  }
  watch = () => {
    if (!this.persistable) {
      this.notice('Bookmarks are disabled for private imports and benchmark data.')
      return
    }
    const id = this.s.selected?.id
    const list = this.s.prefs.watch
    if (!id) return
    if (this.s.manifest?.kind === 'public' && this.s.selected && provisional(this.s.selected)) {
      this.notice('This provisional ID can be reassigned. The watchlist requires a permanent ID.')
      return
    }
    if (!list.includes(id) && list.length >= 300) {
      this.notice('Watchlist limit reached. Remove an object to add another.')
      return
    }
    this.preferences({ watch: list.includes(id) ? list.filter((n) => n !== id) : [...list, id] })
  }
  locate = (threshold: number) => {
    this.privateCamera = true
    this.pickThreshold = threshold
    this.patch({ locating: !this.s.locating, size: 'peek' })
  }
  acceptPoint = (place: Observer) => this.observe(place, this.pickThreshold)
  observe = (observer: Observer, threshold = this.s.threshold) => {
    this.privateCamera = true
    this.analysis.predict(this.t, observer, threshold)
    this.patch({ observer, threshold, locating: false, prediction: this.t, size: 'half' })
  }
  setContext = (context: Model['context']) => this.patch({ context })
  get persistable() {
    return Boolean(this.s.manifest && !['import', 'benchmark'].includes(this.s.manifest.kind))
  }
  publicFilters(filters: Filters) {
    const safe = { ...filters }
    if (safe.owner && !this.s.entries.some((e) => (e.owner ?? 'Unknown') === safe.owner))
      delete safe.owner
    if (safe.group && !this.s.entries.some((e) => e.groups.includes(safe.group ?? ''))) delete safe.group
    if (safe.associations) {
      safe.associations = safe.associations.filter((g) => associationName(this.affiliations, g))
      if (!safe.associations.length) delete safe.associations
    }
    return safe
  }
  scene(): SceneSpec {
    const { manifest, selected, filters, layers, prefs } = this.s
    if (!manifest || manifest.kind === 'import' || manifest.kind === 'benchmark')
      throw Error('Private imports and benchmarks cannot be shared.')
    return {
      v: 1,
      snapshot: manifest.id,
      t: Math.round(this.clock.at()),
      selection: selected?.id,
      filters: this.publicFilters(filters),
      camera: this.privateCamera || this.s.panel === 'ground' ? undefined : this.rig.snapshot,
      layers,
      frame: prefs.frame,
      units: prefs.units,
    }
  }
  restore = (scene: SceneSpec) => {
    if (this.publicCatalogOnly && isDemoId(scene.snapshot)) {
      this.notice('This link uses simulated data. Only real orbital data is available here.')
      return
    }
    this.touch()
    this.guardSwitch = true
    this.restored = true
    this.cancelSource()
    this.patch({ sourceMessage: '', busy: '', workspace: undefined })
    if (scene.snapshot === this.s.manifest?.id) {
      this.applyScene(scene)
      if (!location.hash) this.syncRoute()
      return
    }
    const source: Source =
      scene.snapshot === HISTORY_ID
        ? { kind: 'historical' }
        : isDemoId(scene.snapshot)
          ? { kind: 'demo', id: scene.snapshot }
          : { kind: 'public', id: scene.snapshot }
    this.load({ source, scene })
  }
  private applyScene(scene: SceneSpec) {
    // Applying a scene must never replace the incoming hash with an object URL.
    this.clearSelection(false)
    this.dirtyMask = true
    this.previewRate = undefined
    this.history = []
    this.panelVisit = {}
    this.privateCamera = false
    this.clock.set(scene.t)
    this.t = scene.t
    this.patch({
      panel: null,
      replay: true,
      filters: this.publicFilters(scene.filters),
      layers: scene.layers,
      prefs: { ...this.s.prefs, units: scene.units, frame: scene.frame },
      preview: undefined,
      legend: undefined,
    })
    if (scene.camera) this.rig.go(scene.camera, true)
    else this.rig.home(scene.t, this.overviewZoom(), true)
    if (scene.selection) this.choose({ id: scene.selection }, 'scene', Boolean(scene.camera))
    this.timeChanged(true)
  }
  get canSwitch() {
    const { manifest, latest } = this.s
    return Boolean(
      latest &&
        latest.id !== manifest?.id &&
        !this.s.busy &&
        (this.touched || this.restored || this.guardSwitch || this.retryPublic),
    )
  }
  get retryPublic() {
    return Boolean(this.failedPublic && this.failedPublic === this.s.latest?.id)
  }
  get warning() {
    const { manifest, selected } = this.s
    if (!manifest || !selected) return undefined
    if (!inSpan(selected.epoch, this.t))
      return 'Outside the ±14 day model limit. Return closer to the element epoch.'
    if (!this.sample) return 'SGP4 cannot model this object at the selected UTC.'
    if (Math.abs(selected.epoch - this.t) > 3 * DAY)
      return 'More than 3 days from epoch. Uncertainty increases over time and after maneuvers.'
    if (manifest.kind === 'public' && stale(elementFetch(selected, manifest)))
      return 'Snapshot is over 6 hours old.'
    return undefined
  }
  dispose() {
    this.stopped = true
    this.media.removeEventListener('change', this.configure)
    clearTimeout(this.noticeTimer)
    clearTimeout(this.refreshTimer)
    window.removeEventListener('online', this.reconnect)
    window.removeEventListener('popstate', this.readLocation)
    window.removeEventListener('hashchange', this.readLocation)
    this.lastURL = ''
    this.cancelSource()
    this.population?.dispose()
    this.population = undefined
    this.analysis.dispose()
    this.invalidate = () => {}
  }
}

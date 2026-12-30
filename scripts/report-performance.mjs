import { readFile, writeFile } from 'node:fs/promises'

// Summarize only workloads that completed together. Old CelesTrak files
// from a different machine must not fill gaps in a cache-free replay.
const expanded = process.argv.includes('--catalog')
const read = async (name) => {
  const path = expanded ? name.replace(/^final\//, 'public-run/') : name
  return JSON.parse(await readFile(`docs/results/${path}.json`, 'utf8'))
}
const manifest = await read('final/run')
if (!manifest.completed) throw Error('Finish npm run bench before creating the report.')
function load(phase, test) {
  if (phase === 'final' && !manifest.workloads.includes(test)) throw Error(`Missing workload ${test}`)
  return read(`${phase}/${test}`)
}
const publicCache =
  manifest.workloads.includes('camera-public') && manifest.workloads.includes('entry-public')
const pct = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null
const sum = (values) => values.reduce((n, v) => n + v, 0)
const dist = (values) => ({
  n: values.length,
  p50: pct(values, 0.5),
  p95: pct(values, 0.95),
  p99: pct(values, 0.99),
  max: pct(values, 1),
})
const range = (values) => [Math.min(...values), Math.max(...values)]
const measured = {}
const integrity = []
function check(value, note) {
  if (!value) integrity.push(note)
}
function compare(name, value, limit) {
  measured[name] = { value, limit, withinLimit: Number.isFinite(value) && value <= limit }
}
async function entry(phase, workload) {
  const data = await load(phase, workload)
  const publicEntry = workload === 'entry-public'
  const wireEntry = workload.startsWith('entry-wire-')
  const catalog = publicEntry ? 'leo-to-geo.catalog.public' : 'leo-to-geo.catalog'
  return data.summary.map((summary) => {
    const runs = data.runs.filter((r) => r.warm === summary.warm)
    check(
      runs.length >= 3 &&
        runs.every((r) =>
          [catalog, 'leo-to-geo.pick', 'leo-to-geo.globe'].every(
            (key) => Number.isFinite(r.marks[key]) && r.marks[key] > 0,
          ),
        ),
      `${phase}/${workload} missing timings`,
    )
    if ((publicEntry || wireEntry) && !summary.warm) {
      const prefix = publicEntry ? '/api/snapshots/' : '/api/benchmark.csv'
      check(
        runs.every(
          (r) =>
            r.worker?.some(
              (w) => w.file.startsWith(prefix) && w.encoded > 0 && w.transfer >= w.encoded,
            ) &&
            r.network?.transfers.some(
              (t) => t.path.startsWith(prefix) && t.bytes > 0 && t.end <= r.marks[catalog],
            ),
        ),
        `${phase}/${workload} missing cold catalog transfer`,
      )
    }
    return {
      ...summary,
      n: runs.length,
      // Document timings include a standard header estimate, while worker
      // response sizes come from Playwright. Excludes requests and TLS.
      estimatedColdTransferToCatalog:
        !summary.warm && (publicEntry || wireEntry)
          ? pct(
              runs.map(
                (r) =>
                  sum(
                    r.assets
                      .filter(
                        (a) =>
                          a.end <= r.marks[catalog] && !/^\/api\/(snapshots|benchmark)/.test(a.file),
                      )
                      .map((a) => a.bytes),
                  ) + sum(r.worker.map((w) => w.transfer)),
              ),
              0.5,
            )
          : null,
      medianToCatalog: runs[0]?.network
        ? pct(
            runs.map((r) => r.network.bodyToCatalog),
            0.5,
          )
        : null,
      layoutShifts: runs.map((r) => r.cls),
      longTasks: runs.map((r) => r.long),
    }
  })
}
async function camera(phase, workload, hz) {
  const { machine, runs } = await load(phase, workload)
  const count = workload.endsWith('public')
    ? machine.source.valid
    : workload.startsWith('stress')
      ? 100000
      : 30000
  const rate = workload === 'stress-60' ? 60 : 1
  const group = `${phase}/${workload}`
  check(
    runs.length >= 3 &&
      runs.every((r) => r.elapsed >= 30000 && r.rate === rate && r.advanced >= rate * 29000),
    `${group} incomplete interval or wrong rate`,
  )
  const frames = runs.flatMap((r) => r.intervals)
  const samples = runs.flatMap((r) => r.samples)
  check(
    samples.length >= 87 && samples.every((s) => s.submitted === count && s.textured && s.depth <= 1),
    `${group} submission or queue`,
  )
  if (machine.source.kind === 'benchmark')
    check(
      samples.every((s) => s.matched === count),
      `${group} unexpected membership`,
    )
  const missed = sum(frames.map((ms) => Math.max(0, Math.round((ms * hz) / 1000) - 1)))
  const gaps = frames.filter((ms) => ms > 25)
  check(!runs.some((r) => r.missing), `${group} one or more animation callbacks without bulk data`)
  return {
    id: machine.source.id,
    rate,
    viewport: machine.viewport,
    dpr: machine.dpr,
    quality: machine.quality,
    displayDpr: range(samples.map((s) => s.dpr)),
    auto: range(samples.map((s) => s.auto)),
    runs: runs.length,
    seconds: sum(runs.map((r) => r.elapsed)) / 1000,
    frame: dist(frames),
    fps: (frames.length * 1000) / sum(runs.map((r) => r.elapsed)),
    estimateAtHz: hz,
    estimatedMisses: missed,
    missedPercent: (100 * missed) / (missed + frames.length),
    gapsOver25: gaps,
    longTasks: runs.flatMap((r) => r.long),
    missing: sum(runs.map((r) => r.missing)),
    draws: range(samples.map((s) => s.draws)),
    submitted: range(samples.map((s) => s.submitted)),
    matched: range(samples.map((s) => s.matched)),
    visible: range(samples.map((s) => s.visible)),
    workerElapsed: dist(runs.flatMap((r) => r.polls)),
    requestToReceipt: runs.every((r) => r.delivery?.length)
      ? dist(runs.flatMap((r) => r.delivery))
      : null,
    trials: runs.map((r) => r.frame),
  }
}
async function phaseSummary(phase) {
  const environment = await load(phase, 'environment')
  const machine = (await load(phase, 'camera-desktop')).machine
  const hz = [30, 60, 75, 90, 100, 120, 144, 165, 180, 240].reduce((best, candidate) => {
    const median = desktopIntervals[phase]
    return Math.abs(1000 / candidate - median) < Math.abs(1000 / best - median) ? candidate : best
  })
  const errors = await load(phase, 'errors')
  check(!errors.length, `${phase} browser errors`)
  const initialJs = sum(
    // The original baseline predates explicit startup dependency accounting.
    environment.js
      .filter((j) => j.initial ?? /^(index|three|population\.worker)-/.test(j.file))
      .map((j) => j.gzip),
  )
  const { raw, ...interactions } = await load(phase, 'interactions')
  check(
    raw.length >= 30 &&
      raw.every((r) => r.matching > 0 && r.selection > 0 && r.filter > 0 && r.seek > 0),
    `${phase} missing interaction samples`,
  )
  return {
    environment,
    gpu: machine.gpu,
    hz,
    initialJs,
    entry: await entry(phase, 'entry'),
    desktop: await camera(phase, 'camera-desktop', hz),
    mobile: await camera(phase, 'camera-mobile', hz),
    public: publicCache ? await camera(phase, 'camera-public', hz) : null,
    interactions,
    errors,
  }
}
const desktopIntervals = {
  baseline: (await load('baseline', 'camera-desktop')).frame.p50,
  final: (await load('final', 'camera-desktop')).frame.p50,
}
const baseline = await phaseSummary('baseline')
const final = await phaseSummary('final')
const wire = await entry('final', 'entry-wire-br')
const real = publicCache ? await entry('final', 'entry-public') : null
const stress = await Promise.all([1, 60].map((rate) => camera('final', `stress-${rate}`, final.hz)))
const seek = await load('final', 'stress-seeks')
const soak = await load('final', 'soak')
const trace = await load('final', 'trace')
const presentations = trace.presentation.filter((t) => !t.key.startsWith('DrawFrame'))
const displayed = presentations.find((t) => t.key.startsWith('Display::FrameDisplayed')) ?? null
const samples = soak.samples
const selections = new Set(samples.map((s) => s.selection).filter(Boolean))
check(
  seek.runs.length >= 30 && seek.runs.every((r) => r.depth <= 1 && r.analysisDepth <= 4),
  '100k seek queue or count',
)
check(
  soak.durationMs >= 600000 &&
    samples.length >= 120 &&
    soak.coverage?.frames > 0 &&
    soak.coverage.warmup.length > 0 &&
    soak.coverage.reductions.length === 0 &&
    soak.coverage.stale === 0 &&
    soak.coverage.wrongRate === 0 &&
    soak.coverage.peakDepth <= 1 &&
    soak.coverage.peakAnalysis <= 4 &&
    selections.size === 30 &&
    samples.every(
      (s) =>
        s.rate === 60 &&
        s.matched === 100000 &&
        s.stats.submitted === 100000 &&
        s.workers <= 2 &&
        s.depth <= 1 &&
        s.analysisDepth <= 4,
    ),
  '100k soak integrity',
)
function memory(sample) {
  return {
    main: sample.heap.usedSize,
    mainBacking: sample.heap.backingStorageSize,
    population: sample.populationHeap.usedSize,
    populationBacking: sample.populationHeap.backingStorageSize,
    workers: sample.workers,
    geometries: sample.stats.geometries,
    textures: sample.stats.textures,
    ...sample.dom,
  }
}
const before = memory(soak.before),
  after = memory(soak.after)
const observed = samples.map(memory)
const resources = {
  durationMs: soak.durationMs,
  coverage: soak.coverage
    ? {
        frames: soak.coverage.frames,
        warmupMs: soak.coverage.warmupMs,
        warmupReceipts: soak.coverage.warmup.length,
        reductions: soak.coverage.reductions.length,
        missing: soak.coverage.missing,
        stale: soak.coverage.stale,
        wrongRate: soak.coverage.wrongRate,
        peakDepth: soak.coverage.peakDepth,
        peakAnalysis: soak.coverage.peakAnalysis,
        afterSeekMs: dist(soak.coverage.gaps.filter((g) => g.afterSeek).map((g) => g.duration)),
        playbackMs: dist(soak.coverage.gaps.filter((g) => !g.afterSeek).map((g) => g.duration)),
      }
    : null,
  n: samples.length,
  longTasks: soak.long,
  before,
  after,
  during: Object.fromEntries(
    Object.keys(before).map((key) => [key, range(observed.map((r) => r[key]))]),
  ),
  maxPopulationDepth: Math.max(...samples.map((s) => s.depth)),
  maxAnalysisDepth: Math.max(...samples.map((s) => s.analysisDepth)),
  selectedSamples: samples.filter((s) => s.selection).length,
  distinctSelections: selections.size,
}
compare('coldTexturedMs', wire[0].medianGlobe, 2000)
compare('coldPickMs', wire[0].medianPick, 2500)
compare('cold30kMs', wire[0].medianCatalog, 5000)
compare('initialJsBytes', final.initialJs, 500 * 1024)
compare('bodyToPickBytes', wire[0].medianTransfer, 2 * 1024 * 1024)
compare('estimatedResponseBytesTo30k', wire[0].estimatedColdTransferToCatalog, 2 * 1024 * 1024)
compare('desktopP95Ms', final.desktop.frame.p95, 20)
compare('desktopP99Ms', final.desktop.frame.p99, 34)
compare('selectionP95Ms', final.interactions.selection.p95, 100)
compare('filterP95Ms', final.interactions.filter.p95, 150)
compare('seekP95Ms', final.interactions.seek.p95, 500)
compare('emulatedPhoneP95Ms', final.mobile.frame.p95, 40)
const summary = {
  units:
    'Milliseconds, body bytes and estimated refresh misses relative to the desktop median cadence. CDP entry uses Resource Timing transferSize. No field data or physical phone results.',
  comparable: {
    gpu: baseline.gpu === final.gpu,
    cpu: baseline.environment.cpu === final.environment.cpu,
    browser: baseline.environment.browser === final.environment.browser,
    seed: baseline.environment.seed === final.environment.seed,
    desktopViewport: String(baseline.desktop.viewport) === String(final.desktop.viewport),
    mobileViewport: String(baseline.mobile.viewport) === String(final.mobile.viewport),
    dpr: baseline.desktop.dpr === final.desktop.dpr && baseline.mobile.dpr === final.mobile.dpr,
    quality:
      baseline.desktop.quality === final.desktop.quality &&
      baseline.mobile.quality === final.mobile.quality,
    hz: baseline.hz === final.hz,
    publicId: publicCache ? baseline.public.id === final.public.id : null,
  },
  measured,
  integrity,
  baseline,
  final,
  wire,
  real,
  stress,
  resources,
  repeatedSeek: { final: seek.final, worstMarkerInBurst: seek.worstMarkerInBurst, long: seek.long },
  compositor: {
    events: trace.events,
    presentationObserved: Boolean(displayed),
    displayed,
    dropped: trace.flags,
  },
}
await writeFile(
  expanded ? 'docs/results/public-bench.json' : 'docs/results/summary.json',
  `${JSON.stringify(summary, (_, n) => (typeof n === 'number' && Math.abs(n) < 1e9 ? Math.round(n * 1000) / 1000 : n), 2)}\n`,
)
console.table(measured)
console.log('Measured desktop cadence', final.hz, 'Hz. Phone viewport uses the same GPU.')
if (integrity.length) throw Error(integrity.join('\n'))

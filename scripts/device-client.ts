import { distribution, orbitFrames, summarizeMotion } from './profile'

// Loaded only by the disposable device harness. Keep the production page
// free of overlays and test UI until all three camera runs have finished.
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
function message(title: string, body: string) {
  const card = document.createElement('section')
  card.id = 'device-report'
  card.style.cssText =
    'position:fixed;inset:0;z-index:2000;padding:30px 22px;color:#f3f5f7;background:#05080d;overflow:auto;line-height:1.55'
  const h = document.createElement('h1')
  h.textContent = title
  const detail = document.createElement('p')
  detail.textContent = body
  card.append(h, detail)
  document.body.append(card)
  return card
}

async function start() {
  if (location.search !== '?bench=30000') {
    location.replace('/?bench=30000')
    return
  }
  const t = performance.now()
  while (!window.__leoToGeo?.atlas.pair || !performance.getEntriesByName('leo-to-geo.globe').length) {
    if (performance.now() - t > 60000)
      throw Error('The production renderer did not become ready in 60 seconds.')
    await pause(100)
  }
  const { atlas: a, display: d } = window.__leoToGeo
  if (a.s.context !== 'globe' || d.stats().submitted !== 30000 || a.s.manifest?.kind !== 'benchmark')
    throw Error('Use WebGL2 with the 30,000-object benchmark fixture.')
  const gl = document.querySelector('canvas')?.getContext('webgl2')
  const extension = gl?.getExtension('WEBGL_debug_renderer_info')
  const longTasks = PerformanceObserver.supportedEntryTypes.includes('longtask')
  window.__perf = { long: [], cls: 0, lcp: 0, input: 0 }
  if (longTasks)
    new PerformanceObserver((list) => {
      for (const task of list.getEntries()) window.__perf.long.push(task.duration)
    }).observe({ type: 'longtask' })
  const machine = {
    started: new Date().toISOString(),
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    gpu: extension ? gl?.getParameter(extension.UNMASKED_RENDERER_WEBGL) : 'Unavailable',
    viewport: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    quality: a.s.prefs.quality,
    source: a.s.manifest,
    longTasks,
  }
  let disrupted = document.hidden
  for (const event of ['resize', 'pointerdown', 'keydown', 'wheel', 'visibilitychange']) {
    const target = event === 'visibilitychange' ? document : window
    target.addEventListener(
      event,
      () => {
        disrupted = true
      },
      { once: true },
    )
  }
  const runs = []
  for (let i = 0; i < 3; i++) {
    a.home()
    await pause(2700)
    const run = summarizeMotion(await orbitFrames(30))
    if (run.rate !== 1 || run.advanced < 29000 || run.after.submitted !== 30000 || run.missing)
      disrupted = true
    runs.push(run)
    document.title = `LEO to GEO · ${i + 1}/3 camera runs`
  }
  const frame = distribution(runs.flatMap((run) => run.intervals))
  const card = message(
    disrupted ? 'Run interrupted · repeat on a stable viewport' : 'LEO to GEO · 30,000 LEO objects',
    `${machine.viewport.join(' × ')} at DPR ${machine.dpr}. Frame intervals in ms — p50 ${frame.p50.toFixed(2)} · p95 ${frame.p95.toFixed(2)} · p99 ${frame.p99.toFixed(2)}. These animation callbacks are a proxy for presentation. Record your device model, display refresh and power mode with the results.`,
  )
  const data = { machine, disrupted, frame, runs }
  const report = document.createElement('a')
  report.download = 'leo-to-geo-device.json'
  report.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  report.textContent = 'Save raw results locally'
  card.append(report)
}
void start().catch((error) => message('Device benchmark unavailable', String(error)))

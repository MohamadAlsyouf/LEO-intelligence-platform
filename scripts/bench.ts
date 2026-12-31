import './local'
import { server } from './local'
import { cpus, version, release, totalmem } from 'node:os'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { chromium, type Browser, type Page } from '@playwright/test'
import { presentationTrace } from './trace'
import { startupScripts } from './entry'
import { measuredLink } from './network'
import { populationHeap } from './worker-heap'
import type { WorkerReply } from '../src/core/buffers'
import { BENCH_SEED } from '../src/core/generate'
import { legacyPrefix } from '../src/core/legacy'
import { distribution, pct, orbitFrames, summarizeMotion } from './profile'

const args = process.argv.slice(2)
const set = args
  .find((x) => x.startsWith('--only='))
  ?.split('=')[1]
  ?.split(',')
const phase = args.includes('--baseline')
  ? 'baseline'
  : args.includes('--trial') || set
    ? 'trial'
    : 'final'
const has = (s: string) => !set || set.includes(s)
const markPrefix = phase === 'baseline' ? legacyPrefix : 'leo-to-geo'
const service = await server(4197, phase === 'baseline')
// Keep the dated four-group benchmark intact when measuring the wider catalog.
const folder =
  phase === 'trial'
    ? '.cache/trial'
    : phase === 'final' && args.includes('--catalog')
      ? 'docs/results/public-run'
      : `docs/results/${phase}`
const html = phase === 'baseline' ? '.cache/baseline' : 'dist'
const url = service.url
const options = {
  headless: true,
  channel: 'chromium',
  args: ['--enable-precise-memory-info', '--force-display-refresh-rate=60'],
}
const errors: string[] = []
const desktop = { width: 1440, height: 900 }
const mobile = { width: 390, height: 844 }
const written = new Set<string>()
const save = async (name: string, value: unknown) => {
  await writeFile(
    `${folder}/${name}.json`,
    `${JSON.stringify(value, (_, v) => (typeof v === 'number' && Math.abs(v) < 1e9 ? Math.round(v * 1000) / 1000 : v), 2)}\n`,
  )
  written.add(name)
}
async function setup(browser: Browser, phone = false) {
  const ctx = await browser.newContext({
    viewport: phone ? mobile : desktop,
    deviceScaleFactor: phone ? 2 : 1,
    hasTouch: phone,
    isMobile: phone,
    timezoneId: 'UTC',
  })
  const page = await ctx.newPage()
  // The archived first build exposes its lab under the original name. Read
  // its native marks as recorded and only translate names in the report.
  if (phase === 'baseline') {
    await page.addInitScript((key) => {
      Object.defineProperty(window, '__leoToGeo', { get: () => Reflect.get(window, key) })
    }, `__${legacyPrefix}`)
  }
  // tsx preserves function names with this helper. Page evaluations run in
  // a separate realm with no transpiler prelude.
  await page.addInitScript({ content: 'window.__name = function(fn) { return fn }' })
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 280)))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && errors.length < 40) errors.push(msg.text().slice(0, 280))
  })
  await page.addInitScript(() => {
    const p = { long: [] as number[], cls: 0, lcp: 0, input: 0 }
    window.__perf = p
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) p.long.push(e.duration)
    }).observe({ type: 'longtask', buffered: true })
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & {
        hadRecentInput: boolean
        value: number
      })[])
        if (!e.hadRecentInput) p.cls += e.value
    }).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) p.lcp = e.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter') p.input = e.timeStamp
      },
      { capture: true },
    )
  })
  return page
}
async function load(page: Page, mode = '30000', base = url) {
  await page.goto(
    `${base}/?${mode === 'public' ? 'lab=1' : mode === 'wire' ? 'bench=30000&transfer=1' : `bench=${mode}`}`,
    { waitUntil: 'domcontentloaded' },
  )
  await page.waitForFunction(
    ({ target, markPrefix }) => {
      const a = window.__leoToGeo?.atlas
      return (
        a &&
        (target === 'public'
          ? a.s.manifest?.kind === 'public'
          : a.s.entries.length === Number(target)) &&
        a.pair &&
        !a.s.computing &&
        performance.getEntriesByName(`${markPrefix}.globe`).length > 0
      )
    },
    { target: mode === 'wire' ? '30000' : mode, markPrefix },
    { timeout: 25_000 },
  )
}
async function profile(page: Page) {
  return page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      userAgent: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      quality: window.__leoToGeo.atlas.s.prefs.quality,
      source: window.__leoToGeo.atlas.s.manifest,
      stats: window.__leoToGeo.display.stats(true),
    }
  })
}
async function cold(browser: Browser, mode = '30000') {
  const real = mode === 'public'
  const wire = mode === 'wire'
  const compression = args.includes('--gzip') ? 'gzip' : 'br'
  const link = real || wire ? await measuredLink(url, wire, compression) : undefined
  const runs: {
    warm: boolean
    marks: Record<string, number>
    toPick: number
    lcp: number
    cls: number
    run: number
  }[] = []
  try {
    for (let run = 0; run < 3; run++) {
      const page = await setup(browser)
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      if (!link)
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 40,
          downloadThroughput: 2_500_000,
          uploadThroughput: 2_500_000,
          connectionType: 'wifi',
        })
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
      for (const warm of [false, true]) {
        link?.reset()
        const workerSizes: Promise<{ file: string; encoded: number; transfer: number }>[] = []
        // Resource Timing on the main page omits worker-initiated requests.
        const record = (response: import('@playwright/test').Response) => {
          if (!/\/api\/(snapshots|benchmark)/.test(response.url())) return
          workerSizes.push(
            (async () => {
              const file = new URL(response.url()).pathname
              await response.finished()
              const sizes = await response
                .request()
                .sizes()
                .catch(() => undefined)
              return {
                file,
                encoded: Number(response.headers()['content-length']),
                transfer: sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0,
              }
            })(),
          )
        }
        page.on('response', record)
        if (warm) {
          await page.reload({ waitUntil: 'domcontentloaded' })
          await page.waitForFunction(
            ({ real, markPrefix }) =>
              window.__leoToGeo?.atlas.pair &&
              performance.getEntriesByName(`${markPrefix}.globe`).length &&
              (!real || window.__leoToGeo.atlas.s.manifest?.kind === 'public'),
            { real, markPrefix },
          )
        } else await load(page, mode, link?.url)
        await page.waitForTimeout(1600)
        page.off('response', record)
        const worker = await Promise.all(workerSizes)
        const result = await page.evaluate((markPrefix) => {
          const marks = Object.fromEntries(
            performance
              .getEntriesByType('mark')
              .map((e) => [e.name.replace(`${markPrefix}.`, 'leo-to-geo.'), e.startTime]),
          )
          const entries = [
            ...performance.getEntriesByType('navigation'),
            ...performance.getEntriesByType('resource'),
          ] as PerformanceResourceTiming[]
          const assets = entries.map((e) => ({
            file: new URL(e.name).pathname,
            bytes: e.transferSize,
            encoded: e.encodedBodySize,
            start: e.startTime,
            end: e.responseEnd,
          }))
          const critical = assets.filter((e) => e.end <= marks['leo-to-geo.pick'])
          return {
            origin: performance.timeOrigin,
            marks,
            assets,
            toPick: critical.reduce((s, e) => s + e.bytes, 0),
            initialJS: critical.filter((e) => e.file.endsWith('.js')).reduce((s, e) => s + e.encoded, 0),
            ...window.__perf,
            stats: window.__leoToGeo.display.stats(true),
          }
        }, markPrefix)
        const network = link?.report(
          result.origin,
          result.marks['leo-to-geo.pick'],
          result.marks[real ? 'leo-to-geo.catalog.public' : 'leo-to-geo.catalog'],
        )
        console.log(
          'Entry',
          mode,
          run + 1,
          warm ? 'warm' : 'cold',
          result.marks,
          network?.bodyToPick ?? result.toPick,
          worker,
        )
        runs.push(
          Object.assign({ run: run + 1, warm, worker, network }, result, {
            toPick: network?.bodyToPick ?? result.toPick,
          }),
        )
      }
      await page.context().close()
    }
    const summary = [false, true].map((warm) => {
      const v = runs.filter((r) => r.warm === warm)
      return {
        warm,
        medianGlobe: pct(
          v.map((r) => r.marks['leo-to-geo.globe']),
          0.5,
        ),
        medianPick: pct(
          v.map((r) => r.marks['leo-to-geo.pick']),
          0.5,
        ),
        medianCatalog: pct(
          v.map((r) => r.marks[real ? 'leo-to-geo.catalog.public' : 'leo-to-geo.catalog']),
          0.5,
        ),
        medianTransfer: pct(
          v.map((r) => r.toPick),
          0.5,
        ),
        lcpP75: pct(
          v.map((r) => r.lcp),
          0.75,
        ),
        clsP75: pct(
          v.map((r) => r.cls),
          0.75,
        ),
      }
    })
    await save(real ? 'entry-public' : wire ? `entry-wire-${compression}` : 'entry', {
      network: link
        ? 'Loopback 20 Mbps aggregate body budget across document + all workers, 40 ms request delay, 8192-byte blocks, body bytes to mark'
        : 'Chromium CDP 20 Mbps down and up, latency 40 ms, loopback',
      fixture: real
        ? 'Synthetic demo until local CelesTrak snapshot is ready.'
        : wire
          ? '30k deterministic GP CSV including download and parsing'
          : '30k in-worker deterministic generation, no serialized catalog on wire',
      summary,
      runs,
    })
  } finally {
    link?.close()
  }
}
async function motion(page: Page, seconds: number) {
  return summarizeMotion(await page.evaluate(orbitFrames, seconds))
}
async function camera(browser: Browser, mode: 'desktop' | 'mobile' | 'public') {
  const page = await setup(browser, mode === 'mobile')
  if (mode === 'public') {
    const response = await page.request.get(`${url}/api/manifest`)
    if (!(await response.json()).manifest) {
      console.log('Real dataset unavailable')
      await page.context().close()
      return
    }
  }
  await load(page, mode === 'public' ? 'public' : '30000')
  const machine = await profile(page)
  console.log(mode, machine.gpu, machine.stats)
  const runs = []
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.__leoToGeo.atlas.home())
    await page.waitForTimeout(2700)
    const m = await motion(page, 30)
    runs.push(m)
    console.log(mode, i + 1, m.frame, 'fps', m.fps, 'stalls', m.long)
    await save(`camera-${mode}`, {
      machine,
      runs,
      frame: distribution(runs.flatMap((r) => r.intervals)),
    })
  }
  await page.context().close()
}
async function interactions(browser: Browser) {
  const page = await setup(browser)
  await load(page)
  await page.waitForTimeout(2200)
  const raw = []
  for (let i = 0; i < 30; i++) {
    const id = await page.evaluate((i) => {
      const { display: d, atlas: a } = window.__leoToGeo
      const angle = i * 2.39996
      const { cx, cy, radius } = a.rig
      const pick = d as unknown as { pick: (x: number, y: number, r: number) => { index: number }[] }
      const hit = pick.pick(
        cx + 0.56 * radius * Math.cos(angle),
        cy + 0.56 * radius * Math.sin(angle),
        32,
      )[0]
      if (!hit) throw Error('Missing selection candidate')
      return a.s.entries[hit.index].id
    }, i)
    await page.keyboard.press('/')
    const search = page.getByRole('combobox', { name: /Search/i }).first()
    await search.fill(id)
    await page.locator('[role=option]').first().waitFor()
    await page.keyboard.press('Enter')
    const focus = await page.evaluate(async (id) => {
      const { atlas: a, display: d } = window.__leoToGeo
      const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
      const start = window.__perf.input
      while (performance.now() - start < 3000 && (a.s.selected?.id !== id || !d.stats().point))
        await frame()
      await frame()
      const visible = performance.now()
      while (d.stats().moving && performance.now() - start < 3000) await frame()
      if (a.s.selected?.id !== id || !d.stats().point) throw Error('Not visibly selected')
      return { selection: visible - start, settled: performance.now() - start }
    }, id)
    const sample = await page.evaluate(async (i) => {
      const { atlas: a, display: d } = window.__leoToGeo
      const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
      const start = performance.now()
      const before = a.s.members.mask
      const previousFrame = d.stats().frames
      const base = { scope: 'leo' as const, categories: a.s.filters.categories }
      a.filter({ ...base, altitude: [300 + i * 5, 620 + i * 10] })
      while (a.s.members.mask === before && performance.now() - start < 3000) await frame()
      await frame()
      const filter = performance.now() - start
      const matching = a.s.members.matches.length
      if (
        a.s.members.mask === before ||
        !matching ||
        matching === 30000 ||
        d.stats().frames <= previousFrame
      )
        throw Error('The filter did not update the rendered membership')
      a.filter(base)
      await frame()
      await frame()
      const target = a.anchor + (i % 2 ? 1 : -1) * (i + 1) * 170_000
      const seekStart = performance.now()
      a.seek(target)
      while (
        (!a.pair || a.t !== target || a.s.members.instant !== target) &&
        performance.now() - seekStart < 3000
      )
        await frame()
      await frame()
      if (!a.pair || a.t !== target || a.s.members.instant !== target) throw Error('Seek did not settle')
      const seek = performance.now() - seekStart
      a.rate(1)
      a.clear(false)
      await frame()
      return { filter, matching, seek, frames: d.stats().frames }
    }, i)
    raw.push({ ...focus, ...sample, id })
    await page.waitForTimeout(185)
    if ((i + 1) % 5 === 0) console.log('Interaction', i + 1, raw.at(-1))
  }
  await save('interactions', {
    method:
      'Keyboard Enter on focused exact match to visible point + RAF. Filter and seek start at controller commit, include matching frame plus next RAF.',
    raw,
    selection: distribution(raw.map((x) => x.selection)),
    settling: distribution(raw.map((x) => x.settled)),
    filter: distribution(raw.map((x) => x.filter)),
    seek: distribution(raw.map((x) => x.seek)),
  })
  await page.context().close()
}

async function main() {
  await mkdir(folder, { recursive: true })
  const browser = await chromium.launch(options)
  let completed = false
  try {
    await save('run', { completed, workloads: [] })
    const files = await readdir(`${html}/assets`)
    const startup = await startupScripts(html, files)
    const js = await Promise.all(
      files
        .filter((x) => x.endsWith('.js'))
        .map(async (file) => {
          const data = await readFile(`${html}/assets/${file}`)
          return {
            file,
            initial: startup.has(file),
            bytes: data.length,
            gzip: gzipSync(data, { level: 5 }).byteLength,
          }
        }),
    )
    await save('environment', {
      timestamp: new Date().toISOString(),
      cpu: cpus()[0].model,
      threads: cpus().length,
      ram: totalmem(),
      os: `${version()} ${release()}`,
      node: process.version,
      browser: browser.version(),
      options,
      seed: BENCH_SEED,
      desktop,
      mobile,
      js,
    })
    if (has('entry')) await cold(browser)
    if (has('wire')) await cold(browser, 'wire')
    if (has('entry-public') && (await (await fetch(`${url}/api/manifest`)).json()).manifest)
      await cold(browser, 'public')
    if (has('desktop')) await camera(browser, 'desktop')
    if (has('interactions')) await interactions(browser)
    if (has('mobile')) await camera(browser, 'mobile')
    if (has('public')) await camera(browser, 'public')
    if (has('trace')) await trace(browser)
    if (has('stress')) await stress(browser)
    if (has('soak') || (phase === 'trial' && set?.includes('memory'))) await soak(browser)
    if (errors.length) throw Error('The benchmark captured browser errors. Inspect errors.json.')
    completed = true
  } finally {
    await save('errors', errors)
    await save('run', { completed, workloads: [...written].filter((name) => name !== 'run') })
    await browser.close()
  }
}
async function stress(browser: Browser) {
  const page = await setup(browser)
  await load(page, '100000')
  const machine = await profile(page)
  if (machine.stats.submitted !== 100000) throw Error('100k population not submitted')
  for (const rate of [1, 60]) {
    const runs = []
    for (let i = 0; i < 3; i++) {
      await page.evaluate((rate) => {
        const a = window.__leoToGeo.atlas
        a.seek(a.anchor)
        a.rate(rate)
        a.home()
      }, rate)
      await page.waitForTimeout(3000)
      const m = await motion(page, 30)
      if (m.rate !== rate || m.advanced < 29_000 * rate) throw Error('Stress clock stalled')
      console.log('100k', rate, i + 1, m.frame, 'gaps', m.missing, 'stalls', m.long)
      runs.push(m)
      await save(`stress-${rate}`, {
        machine,
        runs,
        frame: distribution(runs.flatMap((r) => r.intervals)),
        buffer: distribution(runs.flatMap((r) => r.polls)),
        requestToReceipt: distribution(runs.flatMap((r) => r.delivery)),
      })
    }
  }
  const raw = await page.evaluate(async () => {
    const { atlas: a } = window.__leoToGeo
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const runs = []
    window.__perf.long = []
    for (let i = 0; i < 36; i++) {
      const id = a.s.entries[1 + ((i * 2731) % 99000)].id
      a.select({ id })
      a.follow()
      let depth = 0,
        analysisDepth = 0,
        maxLag = 0
      const start = a.anchor + (i % 2 ? -1 : 1) * (i + 1) * 2_300_000
      for (let j = 0; j < 8; j++) {
        const s = performance.now()
        const t = start + j * 31_000
        a.seek(t)
        while (a.sample?.t !== t && performance.now() - s < 500) await frame()
        if (a.sample?.t !== t) throw Error('Scrub marker lag')
        maxLag = Math.max(maxLag, performance.now() - s)
        depth = Math.max(depth, a.population?.depth ?? 0)
        analysisDepth = Math.max(analysisDepth, a.analysis.depth)
      }
      const target = start + 265000
      const last = performance.now()
      a.seek(target)
      while (
        (a.t !== target || a.s.members.instant !== target || !a.pair) &&
        performance.now() - last < 5000
      )
        await frame()
      await frame()
      const ms = performance.now() - last
      if (
        !a.pair ||
        a.sample?.t !== target ||
        a.t !== target ||
        a.s.members.instant !== target ||
        a.s.selected?.id !== id ||
        a.s.members.mask[a.selectedIndex] !== 2
      )
        throw Error('Old or missing 100k seek')
      runs.push({ id, ms, target, maxLag, depth, analysisDepth, discarded: a.population?.dropped })
      a.rate(60)
      await new Promise((r) => setTimeout(r, 220))
      a.clear(false)
    }
    return { runs, long: window.__perf.long }
  })
  console.log('100k repeated seeks', distribution(raw.runs.map((r) => r.ms)))
  await save('stress-seeks', {
    machine,
    ...raw,
    final: distribution(raw.runs.map((r) => r.ms)),
    worstMarkerInBurst: distribution(raw.runs.map((r) => r.maxLag)),
  })
  await page.context().close()
}
async function trace(browser: Browser) {
  const page = await setup(browser)
  await load(page)
  await page.waitForTimeout(2500)
  const machine = await profile(page)
  const measurement = await presentationTrace(page, () => motion(page, 5), phase)
  console.log('Trace', measurement.presentation, measurement.counts)
  await save('trace', { machine, ...measurement })
  await page.context().close()
}
async function soak(browser: Browser) {
  const page = await setup(browser)
  await load(page, '100000')
  const machine = await profile(page)
  const cdp = await page.context().newCDPSession(page)
  const population = await populationHeap(browser, url)
  await mkdir('.cache', { recursive: true })
  const read = async () => {
    const data = await page.evaluate(() => {
      const { atlas: a, display: d } = window.__leoToGeo
      return {
        stats: d.stats(true),
        matched: a.s.members.matches.length,
        depth: a.population?.depth,
        analysisDepth: a.analysis.depth,
        panel: a.s.panel,
        selection: a.s.selected?.id,
        rate: a.clock.rate,
        t: a.t,
        lastLatency: a.population?.lastLatency,
        lastCompute: a.population?.lastCompute,
        marks: performance.getEntriesByType('mark').length,
      }
    })
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    const workers = page.workers().length
    return { heap, dom, workers, populationHeap: await population.read(), ...data }
  }
  // The five-second heap probes can miss short, signaled gaps between buffers.
  // Distinguish time waiting after an explicit seek from ordinary playback.
  const monitor = await page.evaluateHandle(() => {
    const a = window.__leoToGeo.atlas
    const p = a.population
    if (!p) throw Error('No population to observe')
    const origin = performance.now()
    let start = 0
    const warmup: Delivery[] = []
    const last: Delivery[] = []
    type Delivery = {
      ms: number
      t: number
      rate: number
      pair: boolean
      seek: number
      interval: [number, number]
      latency: number
      compute: number
    }
    // Registration follows the controller's message handler, so lastLatency
    // includes delivery. Preserve only warmup and a short history on failure.
    const delivery = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type !== 'pair' || data.seek !== p.seek || data.catalog !== p.catalog) return
      const event: Delivery = {
        ms: performance.now() - origin,
        t: a.t,
        rate: a.clock.rate,
        pair: Boolean(a.pair),
        seek: data.seek,
        interval: [data.start, data.end],
        latency: p.lastLatency,
        compute: data.ms,
      }
      if (!start) warmup.push(event)
      last.push(event)
      if (last.length > 10) last.shift()
    }
    p.worker.addEventListener('message', delivery)
    let previousRate = 60
    const reductions: { ms: number; rate: number; receipts: Delivery[] }[] = []
    const gaps: {
      ms: number
      duration: number
      afterSeek: boolean
      receipts?: Delivery[]
    }[] = []
    function finishGap(elapsed: number) {
      if (!gap) return
      gap.duration = elapsed - gap.ms
      // Include the recovery delivery and preceding requests, relative
      // to measurement start so the receipt times align with the gap.
      if (!gap.afterSeek)
        gap.receipts = last.slice(-4).map((r) => ({ ...r, ms: r.ms - (start - origin) }))
      gap = undefined
    }
    const tasks: { ms: number; duration: number; panel: string | null; color: string }[] = []
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        tasks.push({
          ms: entry.startTime - start,
          duration: entry.duration,
          panel: a.s.panel,
          color: a.s.layers.color,
        })
      }
    })
    let generation = a.population?.seek
    let seeking = false
    let gap: (typeof gaps)[number] | undefined
    let frames = 0
    let missing = 0
    let stale = 0
    let wrongRate = 0
    let peakDepth = 0
    let peakAnalysis = 0
    let request = 0
    const sample = (now: number) => {
      request = requestAnimationFrame(sample)
      if (a.clock.rate !== previousRate) {
        previousRate = a.clock.rate
        if (previousRate !== 60)
          reductions.push({ ms: now - origin, rate: previousRate, receipts: last.slice() })
      }
      if (!start) return
      frames++
      if (a.population?.seek !== generation) {
        generation = a.population?.seek
        seeking = true
      }
      if (a.s.selected && a.sample?.t !== a.t) stale++
      if (a.clock.rate !== 60) wrongRate++
      peakDepth = Math.max(peakDepth, a.population?.depth ?? 0)
      peakAnalysis = Math.max(peakAnalysis, a.analysis.depth)
      if (!a.pair) {
        missing++
        if (!gap) {
          gap = { ms: now - start, duration: 0, afterSeek: seeking }
          gaps.push(gap)
        }
      } else {
        if (gap) finishGap(now - start)
        seeking = false
      }
    }
    request = requestAnimationFrame(sample)
    a.rate(60)
    a.select({ id: '25544' })
    a.follow()
    a.layer({ track: true })
    return {
      measure() {
        start = performance.now()
        observer.observe({ type: 'longtask' })
      },
      stop() {
        cancelAnimationFrame(request)
        observer.disconnect()
        p.worker.removeEventListener('message', delivery)
        if (gap) finishGap(performance.now() - start)
        return {
          warmupMs: start - origin,
          warmup,
          reductions,
          frames,
          missing,
          stale,
          wrongRate,
          peakDepth,
          peakAnalysis,
          gaps,
          tasks,
        }
      },
    }
  })
  await page.waitForTimeout(3300)
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.clear(false)
    a.home()
    window.__perf.long = []
  })
  await page.waitForTimeout(1000)
  await cdp.send('HeapProfiler.collectGarbage')
  await population.gc()
  const before = await read()
  if (phase === 'trial' && set?.includes('memory')) {
    console.log('Population memory probe', before.populationHeap)
    await population.close()
    await page.context().close()
    return
  }
  await monitor.evaluate((m) => m.measure())
  const samples = []
  const start = performance.now()
  for (let i = 0; i < 120; i++) {
    const step = i % 12
    const id = await page.evaluate(
      ({ step, i }) => {
        const a = window.__leoToGeo.atlas
        if (step === 0 || step === 4 || step === 8) {
          const id = a.s.entries[1 + ((i * 7537) % 99000)].id
          a.select({ id })
          if (a.s.selected?.id !== id) throw Error('The soak selection did not change')
          a.follow()
          a.layer({ track: true })
        }
        if (step === 1 || step === 5 || step === 9) {
          a.seek(a.anchor + ((i % 7) - 3) * 2400000)
          a.rate(60)
        }
        if (step === 2) a.open('altitude')
        if (step === 6) a.open('catalog')
        if (step === 10) a.open('layers')
        if (step % 4 === 3) {
          a.home()
          a.layer({ color: step === 3 ? 'inclination' : step === 7 ? 'group' : 'category' })
        }
        return a.s.selected?.id
      },
      { step, i },
    )
    await page.waitForTimeout(Math.max(0, start + (i + 1) * 5000 - performance.now()))
    const sample = await read()
    const ms = performance.now() - start
    if (
      sample.selection !== id ||
      sample.rate !== 60 ||
      sample.stats.submitted !== 100000 ||
      (sample.depth ?? 0) > 1 ||
      sample.analysisDepth > 4 ||
      sample.workers > 2
    ) {
      const coverage = await monitor.evaluate((m) => m.stop())
      await writeFile(
        '.cache/soak-failure.json',
        JSON.stringify({ machine, before, samples, ms, sample, coverage }, null, 2),
      )
      throw Error(`Soak invariant failed at ${i} ${JSON.stringify(sample)}`)
    }
    samples.push({ ms, ...sample })
    if (step === 11) {
      console.log(
        'Soak',
        Math.round(ms / 1000),
        's',
        sample.dom,
        sample.heap.usedSize,
        sample.stats.textures,
        sample.stats.geometries,
      )
      await writeFile('.cache/soak-progress.json', JSON.stringify({ machine, before, samples }, null, 2))
    }
  }
  const coverage = await monitor.evaluate((m) => m.stop())
  await monitor.dispose()
  const end = await read()
  await cdp.send('HeapProfiler.collectGarbage')
  await population.gc()
  const after = await read()
  const long = await page.evaluate(() => window.__perf.long)
  await save('soak', {
    durationMs: performance.now() - start,
    machine,
    before,
    samples,
    end,
    after,
    coverage,
    long,
  })
  if (coverage.stale) throw Error('A selected reading was stale during the soak')
  if (coverage.wrongRate || coverage.reductions.length)
    throw Error('Playback departed from 60× during warmup or the soak')
  if (coverage.peakDepth > 1 || coverage.peakAnalysis > 4)
    throw Error('Queue depth exceeded its bound during the soak')
  await population.close()
  await page.context().close()
}
try {
  await main()
} finally {
  service.close()
}

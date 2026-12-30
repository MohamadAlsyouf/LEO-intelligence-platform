import { BulkPropagator, createSingleThreadRuntime, EciBaseCalculator } from 'satellite.js'
import { generated, DEMO_UTC } from '../src/core/generate'
import { createOrbit, stateInto } from '../src/physics'

const port = self as unknown as DedicatedWorkerGlobalScope
const now = () => performance.now()
async function compare(n: number) {
  const stamp = now()
  const records = generated(n, true, n === 100000).records
  const model = records.map(createOrbit)
  const js = new Float32Array(6 * n)
  const wasm = new Float32Array(6 * n)
  const commonMs = now() - stamp
  const init = now()
  const runtime = await createSingleThreadRuntime()
  const bulk = new BulkPropagator({
    runtime,
    calculators: [new EciBaseCalculator()],
    satRecsCount: n,
    datesCount: 1,
  })
  try {
    bulk.setSatRecs(model)
    const wasmSetupMs = now() - init
    const raw: { js: number; wasm: number; t: number }[] = []
    function runJs(t: number) {
      const start = now()
      for (let i = 0; i < n; i++) stateInto(model[i], t, js, 6 * i)
      return now() - start
    }
    function runWasm(t: number) {
      const start = now()
      bulk.setDates([new Date(t)])
      bulk.run({ eci: { communityDecayCheckEnabled: true } })
      const { position: p, velocity: v, error } = bulk.getRawOutput().eci
      // The WASM heap views expire at the next run. Copy all components now.
      for (let i = 0; i < n; i++) {
        const j = i * 3,
          dst = i * 6
        if (
          error[i] ||
          !Number.isFinite(p[j] + p[j + 1] + p[j + 2] + v[j] + v[j + 1] + v[j + 2]) ||
          (p[j] ** 2 + p[j + 1] ** 2) / 6378.137 ** 2 + p[j + 2] ** 2 / 6356.752314245 ** 2 <= 1
        ) {
          wasm.fill(Number.NaN, dst, dst + 6)
          continue
        }
        wasm[dst] = p[j]
        wasm[dst + 1] = p[j + 1]
        wasm[dst + 2] = p[j + 2]
        wasm[dst + 3] = v[j]
        wasm[dst + 4] = v[j + 1]
        wasm[dst + 5] = v[j + 2]
      }
      return now() - start
    }
    let maxKm = 0,
      maxKmS = 0,
      failed = 0
    for (let i = -5; i < 30; i++) {
      const t = DEMO_UTC + (i % 2 ? -1 : 1) * (i + 12) * 431_000
      const first = i % 2 === 0
      const a = first ? runJs(t) : runWasm(t)
      const b = first ? runWasm(t) : runJs(t)
      if (i < 0) continue
      raw.push({ js: first ? a : b, wasm: first ? b : a, t })
      for (let j = 0; j < js.length; j += 6) {
        const pos = Math.hypot(js[j] - wasm[j], js[j + 1] - wasm[j + 1], js[j + 2] - wasm[j + 2])
        const vel = Math.hypot(js[j + 3] - wasm[j + 3], js[j + 4] - wasm[j + 4], js[j + 5] - wasm[j + 5])
        if (!Number.isFinite(pos + vel)) {
          failed++
          continue
        }
        maxKm = Math.max(maxKm, pos)
        maxKmS = Math.max(maxKmS, vel)
      }
    }
    function metrics(key: 'js' | 'wasm') {
      const list = raw.map((r) => r[key]).sort((a, b) => a - b)
      return { medianMs: list[14], p95Ms: list[28], maxMs: list[29] }
    }
    return {
      n,
      commonMs,
      wasmSetupMs,
      js: metrics('js'),
      wasm: metrics('wasm'),
      maxKm,
      maxKmS,
      failed,
      raw,
    }
  } finally {
    bulk.dispose()
    runtime.dispose()
  }
}
port.onmessage = ({ data }: MessageEvent<number>) => {
  compare(data)
    .then((r) => port.postMessage(r))
    .catch((error) => port.postMessage({ error: String(error) }))
}

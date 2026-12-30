import './local'
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import { BENCH_SEED } from '../src/core/generate'

// Compile the comparison separately so the measured science probe and WASM
// payload never enter the application. Every browser request is served in memory.
const output = await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: 'scripts/propagation.worker.ts', formats: ['es'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const result = Array.isArray(output) ? output[0] : output
if (!('output' in result) || result.output[0].type !== 'chunk') throw Error('Could not bundle worker')
const source = result.output[0].code
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const results = []
try {
  const page = await browser.newPage()
  await page.route('**/*', (route) =>
    route.request().url().endsWith('/probe.js')
      ? route.fulfill({ body: source, contentType: 'text/javascript' })
      : route.fulfill({
          body: '<!doctype html><title>Propagation comparison</title>',
          contentType: 'text/html',
        }),
  )
  await page.goto('http://127.0.0.1:4199/')
  for (const n of [30000, 100000]) {
    const answer = await page.evaluate(
      (n) =>
        new Promise<{ failed: number; error?: string; raw: unknown[] }>((resolve, reject) => {
          const worker = new Worker('/probe.js', { type: 'module' })
          const timeout = setTimeout(() => {
            worker.terminate()
            reject(Error('Propagation probe timeout'))
          }, 90000)
          worker.onmessage = ({ data }) => {
            clearTimeout(timeout)
            worker.terminate()
            resolve(data)
          }
          worker.onerror = (e) => {
            clearTimeout(timeout)
            worker.terminate()
            reject(Error(e.message))
          }
          worker.postMessage(n)
        }),
      n,
    )
    if (answer.error || answer.failed) throw Error(answer.error || 'Invalid outputs')
    const { raw, ...summary } = answer
    console.log(summary)
    results.push({ ...summary, raw })
  }
  await mkdir('docs/results', { recursive: true })
  await writeFile(
    'docs/results/propagation.json',
    `${JSON.stringify(
      {
        cpu: cpus()[0].model,
        browser: browser.version(),
        seed: BENCH_SEED,
        method:
          'Dedicated Chromium module worker, one date per batch, 5 warmups, 30 alternating timed trials with interleaved float32 output copy and decay checks. Independent from renderer.',
        results,
      },
      null,
      2,
    )}\n`,
  )
} finally {
  await browser.close()
}

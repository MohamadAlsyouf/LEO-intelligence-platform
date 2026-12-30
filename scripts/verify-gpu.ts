import './local'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium, firefox, webkit } from '@playwright/test'
import type { measure } from './gpu-probe'
import { DiskCache } from '../server/providers/cache'

async function publicFixture() {
  const cache = new DiskCache(resolve(process.env.LEO_TO_GEO_CACHE_DIR || '.cache/catalog'))
  const active = await cache.available(await cache.load())
  if (!active?.catalog?.satcatRows) throw Error('The public GPU check needs an expanded local cache')
  const bytes = await cache.read(active.id)
  if (!bytes) throw Error('The cached snapshot changed during the public GPU check')
  return { id: active.id, bytes: Buffer.from(bytes) }
}
const fixture = process.argv.includes('--public') ? await publicFixture() : undefined

const bundle = await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: 'scripts/gpu-probe.ts', formats: ['es'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const result = Array.isArray(bundle) ? bundle[0] : bundle
if (!('output' in result) || result.output[0].type !== 'chunk') throw Error('Could not bundle test')
const moduleCode = result.output[0].code
const origin = 'http://127.0.0.1'
const moduleUrl = `${origin}/probe.js`
const checks = []
const errors: string[] = []
for (const engine of [chromium, firefox, webkit]) {
  const name = engine.name()
  const browser = await engine.launch({
    headless: true,
    ...(name === 'chromium' ? { channel: 'chromium' } : {}),
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    // Intercept every request. The loopback origin provides a secure context
    // for snapshot validation without a live service or provider connection.
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === `${origin}/`)
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Position check</title>',
        })
      if (url === moduleUrl) return route.fulfill({ contentType: 'text/javascript', body: moduleCode })
      if (fixture && url === `${origin}/snapshot`)
        return route.fulfill({ contentType: 'application/octet-stream', body: fixture.bytes })
      return route.abort()
    })
    await page.goto(origin)
    const data: ReturnType<typeof measure> = await page.evaluate(
      async ({ url, id }) => {
        const mod = await import(url)
        if (!id) return mod.measure()
        const bytes = new Uint8Array(await (await fetch('/snapshot')).arrayBuffer())
        return mod.measure(await mod.validatePublicBytes(bytes, id))
      },
      { url: moduleUrl, id: fixture?.id },
    )
    checks.push({ engine: name, version: browser.version(), ...data })
    if (!data.available) {
      console.log(name, 'WebGL2 unavailable')
      continue
    }
    const spans = 'large' in data ? [data, data.large] : [data]
    if (
      'snapshot' in data &&
      (data.snapshot !== fixture?.id ||
        data.loaded !== data.validAtEpoch ||
        data.leo.records + data.deep.records + data.outside + data.boundary + data.unavailable !==
          data.loaded)
    )
      errors.push(`${name} publication or epoch mismatch`)
    for (const span of spans)
      console.log(name, data.renderer, span.intervalMs, span.leo.shaderMetres, span.deep.shaderMetres)
    for (const group of spans.flatMap((span) => [span.leo, span.deep])) {
      if (
        group.over100m ||
        !(group.shaderMetres.p99 < 100) ||
        group.visiblePixels.count < 1000 ||
        !(group.visiblePixels.max < 1) ||
        group.visibilityMismatches ||
        group.filterMismatches
      )
        errors.push(`${name} residual or visibility mismatch`)
    }
  } finally {
    await browser.close()
  }
}
await mkdir('docs/results', { recursive: true })
const file = fixture ? 'public-vertices' : 'vertices'
await writeFile(`docs/results/${file}.json`, `${JSON.stringify({ checks, errors }, null, 2)}\n`)
if (!checks.some((check) => check.available)) throw Error('No WebGL2 engine available')
if (errors.length) throw Error(errors.join('\n'))

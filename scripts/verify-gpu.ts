import './local'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { chromium, firefox, webkit } from '@playwright/test'
import type { measure } from './gpu-probe'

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
    const data: ReturnType<typeof measure> = await page.evaluate(async (source) => {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
      try {
        return (await import(url)).measure()
      } finally {
        URL.revokeObjectURL(url)
      }
    }, result.output[0].code)
    checks.push({ engine: name, version: browser.version(), ...data })
    if (!data.available) {
      console.log(name, 'WebGL2 unavailable')
      continue
    }
    for (const span of [data, data.large])
      console.log(name, data.renderer, span.intervalMs, span.leo.shaderMetres, span.deep.shaderMetres)
    for (const group of [data.leo, data.deep, data.large.leo, data.large.deep]) {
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
await writeFile('docs/results/vertices.json', `${JSON.stringify({ checks, errors }, null, 2)}\n`)
if (!checks.some((check) => check.available)) throw Error('No WebGL2 engine available')
if (errors.length) throw Error(errors.join('\n'))

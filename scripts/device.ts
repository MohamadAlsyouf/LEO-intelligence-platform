import './local'
import { server } from './local'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const self = process.argv.includes('--self-test')
const buildOutput = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: {
    target: 'es2022',
    write: false,
    lib: { entry: 'scripts/device-client.ts', formats: ['es'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const compiled = Array.isArray(buildOutput) ? buildOutput[0] : buildOutput
if (!('output' in compiled) || compiled.output[0].type !== 'chunk')
  throw Error('Device probe compilation failed')
const client = compiled.output[0]
await mkdir('.cache', { recursive: true })
const cwd = await mkdtemp(resolve('.cache/device-'))
const dist = resolve(cwd, 'dist')
const html = await readFile('dist/index.html', 'utf8')
await cp('dist', dist, { recursive: true })
const name = `assets/probe-${Date.now()}.js`
await writeFile(resolve(dist, name), client.code)
await writeFile(
  resolve(dist, 'index.html'),
  html.replace('</body>', `<script type="module" src="/${name}"></script></body>`),
)
const service = await server(4193, false, true, false, cwd)
const url = `${service.url}/?bench=30000`
if (!self) {
  console.log(
    `Open ${url} on the test display. Keep the tab visible, leave the viewport unchanged and wait about 100 seconds. Save the report on the device. Press Ctrl+C here to stop the loopback server.`,
  )
  process.once('SIGINT', () => service.close())
  process.once('SIGTERM', () => service.close())
} else {
  // A smoke test of the on-device instrument. A desktop browser with a phone
  // viewport does not establish performance on physical mobile hardware.
  const browser = await chromium.launch({ headless: true, channel: 'chromium' })
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    page.on('pageerror', (error) => console.error(error.message))
    await page.goto(url)
    const result = page.locator('#device-report')
    await result.waitFor({ timeout: 170000 })
    console.log(await result.innerText())
    if (!(await result.locator('a').count())) throw Error('The measurement did not finish')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      result.getByRole('link').click(),
    ])
    const report = JSON.parse(await readFile(await download.path(), 'utf8'))
    if (!report || report.disrupted || report.runs.length !== 3 || !report.frame.p95)
      throw Error('Device instrument failed its self-test')
    await writeFile(
      '.cache/emulated-device-check.json',
      JSON.stringify({ ...report, emulated: true }, null, 2),
    )
  } finally {
    await browser.close()
    service.close()
  }
}

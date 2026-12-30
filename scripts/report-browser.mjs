import { readFile, writeFile, mkdir } from 'node:fs/promises'

const { stats, suites, config } = JSON.parse(await readFile('test-results/browser.json', 'utf8'))
const checks = []
const axe = {}
const textures = {}
const engines = {}
function collect(suite, section = '') {
  const name = [section, suite.title].filter(Boolean).join(' / ')
  for (const spec of suite.specs || []) {
    for (const test of spec.tests) {
      const engine = test.projectName
      const result = test.results.at(-1)
      if (!result) throw Error(`Missing result for ${spec.title}`)
      engines[engine] =
        test.annotations.find((item) => item.type === 'engine')?.description ?? engines[engine]
      const audit = result.attachments.find((a) => a.name === 'axe-summary')
      if (audit) axe[engine] = JSON.parse(Buffer.from(audit.body, 'base64').toString())
      const images = result.attachments.find((a) => a.name === 'earth-textures')
      if (images) textures[engine] = JSON.parse(Buffer.from(images.body, 'base64').toString())
      checks.push({
        engine,
        section: name,
        test: spec.title,
        status: result.status,
        ms: result.duration,
      })
    }
  }
  for (const child of suite.suites || []) collect(child, name)
}
for (const s of suites) collect(s)
const partial =
  config.shard ||
  config.argv?.some((v) =>
    /^(?:-g|--grep(?:-invert)?|--last-failed|--only-changed|--test-list)(?:=|$)|\.spec\.ts/.test(v),
  )
if (
  partial ||
  !checks.length ||
  stats.unexpected ||
  stats.flaky ||
  stats.skipped ||
  ['chromium', 'firefox', 'webkit'].some((engine) => !engines[engine] || !axe[engine]?.length)
)
  throw Error('Run the complete browser matrix successfully before publishing its summary.')
await mkdir('docs/results', { recursive: true })
await writeFile(
  'docs/results/browsers.json',
  `${JSON.stringify({ stats, engines, axe, textures, checks }, null, 2)}\n`,
)
console.log(stats, engines)

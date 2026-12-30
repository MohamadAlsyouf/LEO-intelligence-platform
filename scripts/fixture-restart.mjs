import assert from 'node:assert/strict'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

// Preload only in the test's production server children. No fetch falls through.
assert.match(basename(process.cwd()), /^leo-to-geo-restart-/)
assert.equal(process.env.LEO_TO_GEO_CACHE_DIR, resolve('catalog'))
const time = Number(process.env.LEO_TO_GEO_TEST_TIME)
const version = Number(process.env.LEO_TO_GEO_TEST_VERSION)
assert.ok(Number.isSafeInteger(time) && Number.isSafeInteger(version))
const stamp = new Date(version).toISOString().slice(0, 19)
const [header, row] = readFileSync(new URL('../tests/fixtures/tiny.csv', import.meta.url), 'utf8').split(
  /\r?\n/,
)
Date.now = () => time

globalThis.fetch = async (url, options) => {
  const target = new URL(String(url))
  const route = target.pathname + target.search
  const key =
    route === '/NORAD/elements/jsonDir.php'
      ? 'gp'
      : route === '/NORAD/elements/gp.php?GROUP=active&FORMAT=CSV'
        ? 'gp-active'
        : 'unexpected'
  appendFileSync('requests.txt', `${time} ${key}\n`)
  assert.equal(target.origin, 'https://celestrak.org')
  assert.equal(options.method, 'GET')
  assert.equal(options.redirect, 'manual')
  if (key === 'gp') {
    return Response.json([{ FILE_NAME: 'gp-data.csv', FILE_MTIME: `${stamp.replace('T', ' ')} UTC` }])
  }
  assert.equal(key, 'gp-active')
  if (process.env.LEO_TO_GEO_TEST_HOLD === '1') {
    console.log('Fixture holding GP response')
    return new Promise(() => {})
  }
  const records = Array.from({ length: 1042 }, (_, i) =>
    row.replace('900000001', String(100000 + i)).replace('2026-01-03T00:00:00', stamp),
  )
  return new Response([header, ...records, ''].join('\n'))
}

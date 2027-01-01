import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync, gunzipSync } from 'node:zlib'
import worker from './worker.mjs'

const origin = 'https://leotogeo.space'
const id = 'ct-0123456789abcdef0123456789abcdef'
const manifest = { id, kind: 'public', valid: 33123, retain: true }
const request = (path, options) => new Request(origin + path, options)

test('static requests go to Pages and API requests are read-only and same-origin', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'))
  const env = { ASSETS: { fetch: () => new Response('atlas') } }
  const page = await worker.fetch(request('/'), env)
  assert.equal(await page.text(), 'atlas')
  const forbidden = [
    ['/api/manifest', { method: 'POST' }, 405],
    ['/api/manifest', { headers: { Origin: 'https://example.org' } }, 403],
    ['/api/manifest', { headers: { 'Sec-Fetch-Site': 'cross-site' } }, 403],
    ['/api/editions', {}, 403],
    ['/api/snapshots/updates.json', {}, 404],
    [`/api/snapshots/${id}.json.gz`, {}, 404],
  ]
  for (const [path, options, status] of forbidden) {
    const response = await worker.fetch(request(path, options), env)
    assert.equal(response.status, status)
  }
})

test('returns the previous public manifest during a release update', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('/manifest.previous.json')
      ? Response.json({ manifest, status: 'Ready' })
      : new Response(null, { status: 404 }),
  )
  const r = await worker.fetch(request('/api/manifest'))
  assert.equal(r.status, 200)
  assert.match(r.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await r.json(), { manifest, status: 'Ready', refreshing: false })
})

test('streams the original gzip bytes without forwarding client credentials or filters', async (t) => {
  const bytes = gzipSync('public fixture')
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.endsWith(`/orbit-catalog/${id}.json.gz`))
    assert.equal(new Headers(options.headers).get('cookie'), null)
    return new Response(bytes)
  })
  const r = await worker.fetch(request(`/api/snapshots/${id}?a=1`, { headers: { cookie: 'x=y' } }))
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-encoding'), 'gzip')
  assert.equal(gunzipSync(new Uint8Array(await r.arrayBuffer())).toString(), 'public fixture')
})

test('rejects demo manifests and reports missing snapshots without substituting data', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('.gz')
      ? new Response(null, { status: 404 })
      : Response.json({ manifest: { ...manifest, kind: 'demo' } }),
  )
  assert.equal((await worker.fetch(request('/api/manifest'))).status, 503)
  assert.equal((await worker.fetch(request(`/api/snapshots/${id}`))).status, 404)
})

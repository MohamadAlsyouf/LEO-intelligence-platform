// Cloudflare serves the Vite assets directly. Only the API reads the public release.
const catalog =
  'https://github.com/MohamadAlsyouf/LEO-intelligence-platform/releases/download/orbit-catalog/'
const snapshotPath = /^\/api\/snapshots\/(ct-[0-9a-f]{32})$/

function reply(status, body = null, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
    encodeBody: 'manual',
  })
}

async function download(name) {
  // Never forward a visitor's headers, cookies, or query string to GitHub.
  return fetch(catalog + name, {
    headers: { 'User-Agent': 'LEO-to-GEO/1.0', 'Accept-Encoding': 'identity' },
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  })
}

async function latest() {
  // The publisher keeps the prior pointer across its two asset renames.
  for (const name of ['manifest.json', 'manifest.previous.json']) {
    const file = await download(name)
    if (file.status !== 200) {
      await file.body?.cancel()
      continue
    }
    const data = await file.json()
    const m = data.manifest
    if (m?.kind === 'public' && /^ct-[0-9a-f]{32}$/.test(m.id) && m.valid > 0 && m.retain) {
      return JSON.stringify({ manifest: m, status: data.status, refreshing: false })
    }
  }
  throw Error('No public catalog available')
}

export default {
  async fetch(request, env) {
    const { origin, pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const from = request.headers.get('Origin')
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return reply(405, null, { Allow: 'GET, HEAD' })
    }
    if (
      (from && from !== origin) ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      pathname === '/api/editions'
    )
      return reply(403)

    const head = request.method === 'HEAD'
    try {
      if (pathname === '/api/manifest') {
        const data = await latest()
        return reply(200, head ? null : data)
      }
      const id = snapshotPath.exec(pathname)?.[1]
      if (!id) return reply(404)
      const file = await download(`${id}.json.gz`)
      if (file.status !== 200 || head) {
        await file.body?.cancel()
        if (file.status !== 200) return reply(file.status === 404 ? 404 : 503)
      }
      // Stream the compressed bytes. The browser checks the uncompressed snapshot ID.
      return reply(200, head ? null : file.body, {
        'Content-Encoding': 'gzip',
        'Cache-Control': 'private, max-age=7200, immutable',
      })
    } catch {
      return reply(503, null, { 'Retry-After': '60' })
    }
  },
}

// Cloudflare serves the Vite assets directly. Only the API reads the public release.
const catalog =
  'https://github.com/MohamadAlsyouf/LEO-intelligence-platform/releases/download/orbit-catalog/'
const snapshotPath = /^\/api\/snapshots\/(ct-[0-9a-f]{32})$/
// Match the document paths in src/core/routes.ts without rewriting missing assets.
const documentPath = /^\/(?:guide(?:\/[a-z][a-z0-9-]{0,63})?|directory|rankings|object\/[1-9]\d{0,8})$/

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

async function download(name, timeout, retry = true) {
  // Never forward a visitor's headers, cookies, or query string to GitHub.
  const get = (ms) =>
    fetch(catalog + name, {
      headers: { 'User-Agent': 'LEO-to-GEO/1.0', 'Accept-Encoding': 'identity' },
      // Release pointers change in place. Only content-addressed snapshots
      // are safe to reuse across requests.
      ...(name.endsWith('.json') && { cache: 'no-store' }),
      redirect: 'follow',
      signal: AbortSignal.timeout(ms),
    })
  if (!retry) return get(timeout)

  // Retry a connection failure or 5xx once, before streaming any bytes.
  const deadline = Date.now() + timeout
  const first = await get(Math.floor(timeout * 0.6)).catch(() => null)
  if (first && first.status < 500) return first
  await first?.body?.cancel()
  return get(Math.max(1, deadline - Date.now()))
}

async function readManifest(name, timeout, retry) {
  try {
    const file = await download(name, timeout, retry)
    if (file.status !== 200) {
      await file.body?.cancel()
      return null
    }
    const data = await file.json()
    const m = data.manifest
    if (m?.kind === 'public' && /^ct-[0-9a-f]{32}$/.test(m.id) && m.valid > 0 && m.retain) {
      return JSON.stringify({ manifest: m, status: data.status, refreshing: false })
    }
  } catch {
    // A timed-out or truncated manifest must not prevent reading the previous one.
    return null
  }
  return null
}

export default {
  async fetch(request, env) {
    const { origin, pathname } = new URL(request.url)
    if (documentPath.test(pathname) && (request.method === 'GET' || request.method === 'HEAD'))
      return env.ASSETS.fetch(new Request(`${origin}/`, request))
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
        // Leave time for the previous publication within the browser's five-second limit.
        const data =
          (await readManifest('manifest.json', 3000, true)) ??
          (await readManifest('manifest.previous.json', 1100, false))
        if (!data) return reply(503, null, { 'Retry-After': '60' })
        return reply(200, head ? null : data)
      }
      const id = snapshotPath.exec(pathname)?.[1]
      if (!id) return reply(404)
      const file = await download(`${id}.json.gz`, 26_000)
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

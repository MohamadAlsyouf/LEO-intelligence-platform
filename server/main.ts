import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { loadEnvFile } from 'node:process'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { parsePath } from '../src/core/routes'
import type { createProvider } from './providers'

if (existsSync('.env')) loadEnvFile()
const dev = process.argv.includes('--dev')
const ingest = process.argv.includes('--ingest')
const resume = process.argv.includes('--resume')
const disabled = process.env.LEO_TO_GEO_OFFLINE === '1' || Boolean(process.env.CI)
const cacheOnly = process.env.LEO_TO_GEO_CACHE_ONLY === '1'
const port = Number(process.env.PORT ?? (dev ? 5173 : 4173))
const host = '127.0.0.1'
const loopback = new Set([`http://localhost:${port}`, `http://${host}:${port}`, `http://[::1]:${port}`])
const compress = promisify(gzip)
const baseline = process.argv.includes('--baseline')
const dist = resolve(baseline ? '.cache/baseline' : 'dist')
const favicon = baseline ? `${(await import('../src/core/legacy')).legacyPrefix}.svg` : 'leo-to-geo.svg'
const cacheDir = resolve(process.env.LEO_TO_GEO_CACHE_DIR || '.cache/catalog')
const additional = process.env.LEO_TO_GEO_ORIGIN ? new URL(process.env.LEO_TO_GEO_ORIGIN) : undefined
if (
  additional &&
  (additional.origin !== process.env.LEO_TO_GEO_ORIGIN || additional.protocol !== 'https:')
)
  throw Error('LEO_TO_GEO_ORIGIN must be an HTTPS origin with no path or trailing slash.')
for (const folder of [resolve('src/public'), resolve('dist'), dist]) {
  if ((cacheDir + sep).toLowerCase().startsWith((folder + sep).toLowerCase()))
    throw Error('Place LEO_TO_GEO_CACHE_DIR outside the public and build directories.')
}
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
}
let provider: ReturnType<typeof createProvider> | undefined
if (!disabled) {
  const { createProvider } = await import('./providers/index')
  provider = createProvider({
    cacheDir,
    catalog: process.env.LEO_TO_GEO_CATALOG === 'groups' ? 'groups' : 'public',
    debris:
      process.env.LEO_TO_GEO_DEBRIS === 'iridium' ? 'iridium' : process.env.LEO_TO_GEO_DEBRIS !== '0',
    satcat: process.env.LEO_TO_GEO_SATCAT !== '0',
  })
}

const cache = new Map<string, Promise<{ body: Uint8Array; zipped?: Uint8Array; etag?: string }>>()
async function serve(
  req: IncomingMessage,
  res: ServerResponse,
  name: string,
  load: () => Promise<Uint8Array | null>,
  type: string,
  policy: string,
) {
  let file = cache.get(name)
  if (!file) {
    file = (async () => {
      const body = await load()
      if (!body) throw Error('missing')
      // Stable URLs such as /maps/day.webp revalidate across deployments.
      // The same weak validator applies to the identity and gzip variants.
      const etag =
        policy === 'no-cache'
          ? `W/"${createHash('sha256').update(body).digest('base64url')}"`
          : undefined
      if (body.byteLength < 1024 || !/javascript|json|text|svg|wasm/.test(type)) return { body, etag }
      return {
        body,
        etag,
        zipped: await compress(body, { level: /javascript|text\/css/.test(type) ? 9 : 5 }),
      }
    })()
    if (cache.size >= 64) cache.clear()
    cache.set(name, file)
  }
  const result = await file.catch(() => null)
  if (!result) {
    cache.delete(name)
    res.writeHead(404)
    res.end('Not found')
    return
  }
  if (result.etag) {
    res.setHeader('ETag', result.etag)
    const validators = req.headers['if-none-match']
      ?.split(',')
      .map((tag) => tag.trim().replace(/^W\//, ''))
    if (validators?.some((tag) => tag === '*' || tag === result.etag?.slice(2))) {
      res.writeHead(304, { 'Cache-Control': policy, Vary: 'Accept-Encoding' })
      res.end()
      return
    }
  }
  const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && result.zipped
  if (zipped) res.setHeader('Content-Encoding', 'gzip')
  const data = zipped || result.body
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.byteLength,
    'Cache-Control': policy,
    Vary: 'Accept-Encoding',
  })
  res.end(req.method === 'HEAD' ? undefined : data)
}

async function start() {
  if (!dev && !existsSync(resolve(dist, 'index.html'))) throw Error('Run npm run build first.')
  const server = createServer()
  const vite = dev
    ? await (await import('vite')).createServer({
        configFile: 'scripts/config/vite.config.ts',
        server: {
          middlewareMode: true,
          hmr: { server },
          // Local catalogs, offline fixtures and browser artifacts are never
          // modules. Avoid resetting an open scene when a test copy changes.
          watch: { ignored: ['**/.cache/**', '**/test-results/**'] },
          fs: {
            deny: [
              '**/.env',
              '**/.env.*',
              '**/*.{crt,pem,key}',
              '**/.git/**',
              '**/.cache/**',
              `${cacheDir.split(sep).join('/')}/**`,
              '**/docs/brief/**',
              '**/server/**',
              '**/tests/**',
            ],
          },
        },
      })
    : undefined
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()')
    if (!dev)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      )
    if (!['GET', 'HEAD'].includes(req.method || '')) {
      res.writeHead(405)
      res.end()
      return
    }
    const proxy = additional && !dev && additional.host === req.headers.host
    const origin = proxy ? additional.origin : `http://${req.headers.host}`
    if (
      (!proxy && !loopback.has(origin)) ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] === 'cross-site' && req.url?.startsWith('/api/'))
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    const url = new URL(req.url || '/', 'http://localhost')
    const path = url.pathname
    if (path === '/api/editions') {
      res.setHeader('Cache-Control', 'private, no-store')
      // A reverse proxy can rewrite Host and omit Origin on a GET. Keep
      // history private even when such a proxy reaches the loopback port.
      if ((!dev && additional) || req.headers['sec-fetch-site'] === 'cross-site') {
        res.writeHead(403)
        res.end()
        return
      }
      const object = url.searchParams.get('object') ?? undefined
      if (
        url.searchParams.size &&
        (url.searchParams.size !== 1 || !object || !/^[1-9]\d{0,8}$/.test(object))
      ) {
        res.writeHead(400)
        res.end()
        return
      }
      try {
        const history = provider
          ? await provider.editions(object)
          : { editions: [], comparison: null, ...(object && { matches: [] }) }
        res.writeHead(200, { 'Content-Type': mime['.json'] })
        res.end(req.method === 'HEAD' ? undefined : JSON.stringify(history))
      } catch {
        res.writeHead(503)
        res.end()
      }
      return
    }
    if (path === '/api/manifest') {
      // Read the publication last. If a writer finishes between the reads,
      // the browser gets either its new edition or another short poll.
      const busy = updating || Boolean(await provider?.refreshing())
      const status = (await provider?.status()) ?? 'Offline mode'
      const manifest = (await provider?.manifest()) ?? null
      res.writeHead(200, { 'Content-Type': mime['.json'], 'Cache-Control': 'private, no-store' })
      res.end(JSON.stringify({ manifest, status, refreshing: busy || updating }))
      return
    }
    const id = /^\/api\/snapshots\/(ct-[0-9a-f]{32})$/.exec(path)?.[1]
    if (id && provider) {
      const p = provider
      if (!(await p.retains(id))) {
        cache.delete(path)
        res.writeHead(404)
        res.end()
        return
      }
      if (!cache.has(path)) {
        const previous = [...cache.keys()].filter((key) => key.startsWith('/api/snapshots/'))
        if (previous.length >= 3) cache.delete(previous[0])
      }
      return serve(req, res, path, () => p.read(id), mime['.json'], 'private, max-age=7200, immutable')
    }
    if (path.startsWith('/api/')) {
      res.writeHead(404)
      res.end()
      return
    }
    if (vite) {
      vite.middlewares(req, res)
      return
    }
    const local = parsePath(path) ? 'index.html' : path.slice(1)
    const type = mime[extname(local)]
    if (
      !type ||
      !/^[\w./-]+$/.test(local) ||
      local.includes('..') ||
      (local !== favicon &&
        !/^(index\.html|assets\/|maps\/|licenses\/)/.test(local) &&
        !/^catalog\/(manifest\.json|ct-[a-f0-9]{32}\.bin)$/.test(local))
    ) {
      res.writeHead(404)
      res.end('Not found')
      return
    }
    await serve(
      req,
      res,
      local,
      () => readFile(resolve(dist, local)),
      type,
      local.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    )
  }
  const respond = (req: IncomingMessage, res: ServerResponse) =>
    handler(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end('Local service error')
    })
  server.on('request', respond)
  // Some hosts resolve localhost exclusively to ::1. Keep both listeners
  // on explicit loopback addresses and share the one provider and scheduler.
  server.listen(port, host)
  await once(server, 'listening')
  const ipv6 = createServer(respond)
  if (vite) {
    ipv6.on('upgrade', (request, socket, head) => {
      if (!server.emit('upgrade', request, socket, head)) socket.destroy()
    })
  }
  try {
    ipv6.listen({ port, host: '::1', ipv6Only: true })
    await once(ipv6, 'listening')
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (
      !['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EPROTONOSUPPORT', 'EADDRINUSE', 'EACCES'].includes(code ?? '')
    )
      throw error
    console.warn('IPv6 loopback unavailable. Use the IPv4 address below.')
  }
  console.log(`LEO to GEO  http://${host}:${port}/  ${dev ? 'development' : 'production'}`)
  if (provider && !cacheOnly) void update()
}

let updating = false
async function update() {
  if (updating || !provider) return
  updating = true
  let next: number | undefined
  try {
    next = await provider.check()
    console.log('Catalog', await provider.status())
  } catch {
    console.warn('Catalog check failed. Verify local cache access and provider status.')
    if (ingest) process.exitCode = 1
  } finally {
    updating = false
    if (!ingest) {
      // Recheck local state at least hourly. Wake sooner for the end of an
      // interruption hold or a dataset due between hourly ticks.
      const hour = 3_600_000
      const delay = next ? Math.min(hour, Math.max(1000, next - Date.now())) : hour
      setTimeout(update, delay).unref()
    }
  }
}
if (ingest || resume) {
  if (!provider || cacheOnly) throw Error('Network ingestion is disabled in CI and offline mode.')
  if (resume) {
    await provider.resume()
    console.log(await provider.status())
  } else {
    await update()
    const manifest = await provider.manifest()
    console.log(manifest)
    const status = await provider.status()
    const healthy = /^CelesTrak(?: and SatTrack)? snapshot available\b/.test(status)
    // An optional supplement outage can still produce a validated edition
    // with newer CelesTrak elements. Preserve provider stops and cooldowns.
    const degraded = status.startsWith('SatTrack update unavailable')
    if (!manifest || (!healthy && !degraded) || process.exitCode) {
      process.exitCode = 1
      if (process.env.GITHUB_ACTIONS) console.error(`::error::Catalog ingestion failed. ${status}`)
    } else if (degraded && process.env.GITHUB_ACTIONS) {
      console.warn(`::warning::${status}`)
    }
  }
} else await start()

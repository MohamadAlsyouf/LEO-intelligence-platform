import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { networkInterfaces, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Ledger } from '../server/providers/cache'
import { validatePublicBytes } from '../src/catalog/snapshot'
import { decodeHistory } from '../src/editions'
import type { Manifest } from '../src/shared'

const base = Date.UTC(2026, 0, 3)
const hour = 3_600_000
const start = base + 2 * hour
const holdEnd = start + 16 * 60_000
const next = start + 2 * hour
const fresh = next + 2 * hour
const temporary = await realpath(tmpdir())
const root = await mkdtemp(join(temporary, 'leo-to-geo-restart-'))
const cache = join(root, 'catalog')
const lock = join(cache, 'ingest.lock')
const ledger = async (): Promise<Ledger> =>
  JSON.parse(await readFile(join(cache, 'updates.json'), 'utf8'))
const requests = async () => (await readFile(join(root, 'requests.txt'), 'utf8')).trim().split(/\r?\n/)
const servers = new Set<() => Promise<void>>()
type Reply = { manifest: Manifest | null; refreshing: boolean; status: string }

// Use the actual production listener and its startup scheduling. Only the
// provider transport and wall clock are substituted, before the entry loads.
async function boot(time: number, { port = 4213, version = time, hold = false, proxy = false } = {}) {
  const origin = `http://127.0.0.1:${port}`
  const child = spawn(
    process.execPath,
    [
      '--import',
      import.meta.resolve('tsx'),
      '--import',
      new URL('./fixture-restart.mjs', import.meta.url).href,
      fileURLToPath(new URL('../server/main.ts', import.meta.url)),
    ],
    {
      cwd: root,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        CI: '',
        LEO_TO_GEO_OFFLINE: '0',
        LEO_TO_GEO_CACHE_ONLY: '0',
        LEO_TO_GEO_ORIGIN: proxy ? 'https://example.invalid' : '',
        LEO_TO_GEO_CACHE_DIR: cache,
        LEO_TO_GEO_DEBRIS: '0',
        LEO_TO_GEO_SATCAT: '0',
        PORT: String(port),
        LEO_TO_GEO_TEST_TIME: String(time),
        LEO_TO_GEO_TEST_VERSION: String(version),
        LEO_TO_GEO_TEST_HOLD: hold ? '1' : '0',
      },
    },
  )
  const closed = new Promise<void>((done) => child.once('close', () => done()))
  async function stop() {
    if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await closed
    servers.delete(stop)
  }
  servers.add(stop)
  let output = ''
  // Wait for the peer's own startup check to finish before testing the
  // shared lock. Its local 'updating' flag alone must not satisfy the test.
  await new Promise<void>((ready, fail) => {
    const timeout = setTimeout(() => fail(Error(`LEO to GEO startup timed out. ${output}`)), 15_000)
    const collect = (chunk: Buffer) => {
      output = (output + chunk).slice(-4096)
      if (
        output.includes(origin) &&
        output.includes(hold ? 'Fixture holding GP response' : 'Catalog ')
      ) {
        clearTimeout(timeout)
        ready()
      }
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.once('error', fail)
    child.once('close', (code) => {
      clearTimeout(timeout)
      fail(Error(`LEO to GEO exited before readiness. ${String(code)} ${output}`))
    })
  })
  async function get(path: string) {
    const reply = await fetch(origin + path, {
      redirect: 'error',
      cache: 'no-store',
      headers: { Connection: 'close' },
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(reply.status, 200, `${path} ${output}`)
    return reply
  }
  const manifest = async (): Promise<Reply> => (await get('/api/manifest')).json()
  async function verified(id: string) {
    const body = await (await get(`/api/snapshots/${id}`)).arrayBuffer()
    const snapshot = await validatePublicBytes(new Uint8Array(body), id)
    assert.equal(snapshot.records.length, 1042)
    return snapshot.manifest
  }
  async function editions(object?: string) {
    const response = await get(object ? `/api/editions?object=${object}` : '/api/editions')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    return decodeHistory(await response.json(), object)
  }
  return { stop, manifest, verified, pid: child.pid, editions, origin }
}

async function restart(time: number, version = time) {
  const app = await boot(time, { version })
  const reply = await app.manifest()
  assert.equal(reply.refreshing, false)
  assert.ok(reply.manifest)
  assert.deepEqual(await app.verified(reply.manifest.id), reply.manifest)
  assert.ok(!(await readdir(cache)).some((name) => name.includes('ingest')))
  await app.stop()
  return { manifest: reply.manifest, status: reply.status }
}

try {
  // An isolated working directory avoids real caches and .env, and gives
  // the production listener an index even before a project build.
  await mkdir(join(root, 'dist'))
  await writeFile(join(root, 'dist', 'index.html'), '<!doctype html>')
  const first = await restart(base)
  assert.equal(first.manifest.generated, base)
  const writer = await boot(start, { hold: true })
  const [owner] = await readdir(lock)
  assert.ok(owner.startsWith(`${writer.pid}.`))
  const peer = await boot(start, { port: 4214 })
  const busy = await peer.manifest()
  assert.equal(busy.refreshing, true)
  assert.match(busy.status, /update in progress/i)
  assert.deepEqual(busy.manifest, first.manifest)
  assert.deepEqual(await peer.verified(first.manifest.id), first.manifest)
  const during = await peer.editions()
  assert.deepEqual(
    during.editions.map((e) => e.id),
    [first.manifest.id],
  )
  assert.equal(during.comparison, null)
  assert.deepEqual(await readdir(lock), [owner])
  const initial = [`${base} gp`, `${base} gp-active`, `${start} gp`, `${start} gp-active`]
  assert.deepEqual(await requests(), initial)
  console.log(
    'Second server detected the writer, served the previous snapshot and made no duplicate requests.',
  )

  // Interrupt the writer inside its fetch, leaving a real dead PID and
  // durable request marker. No test rewrites the lock or update ledger.
  await writer.stop()
  assert.deepEqual(await readdir(lock), [owner])
  const interrupted = await ledger()
  assert.equal(interrupted.pending, 'gp-active')
  const attempt = interrupted.attempts['gp-active']
  assert.ok(attempt?.marker && !attempt.hash)
  assert.equal(attempt.at, start)
  assert.equal((await peer.manifest()).refreshing, false)
  const waiting = await restart(start + 60_000)
  assert.deepEqual(waiting.manifest, first.manifest)
  assert.ok(waiting.status.includes(new Date(holdEnd).toISOString()))
  assert.equal((await ledger()).pending, 'gp-active')
  assert.deepEqual(await requests(), initial)
  const recovered = await restart(holdEnd)
  assert.deepEqual(recovered.manifest, first.manifest)
  const after = await ledger()
  assert.equal(after.pending, undefined)
  assert.equal(after.pause, undefined)
  assert.deepEqual(after.attempts['gp-active'], attempt)
  assert.equal(after.nextCheck, next)
  assert.deepEqual(await requests(), initial)

  // A directory check becomes due, but that same dataset marker must
  // never be replayed after the outcome of its earlier request was lost.
  assert.deepEqual((await restart(next, start)).manifest, first.manifest)
  assert.deepEqual(await requests(), [...initial, `${next} gp`])
  console.log(
    'Recovered the abandoned lock and preserved the 16-minute hold, GP cadence and dataset marker.',
  )

  const latest = await restart(fresh)
  assert.notEqual(latest.manifest.id, first.manifest.id)
  assert.equal(latest.manifest.gpUpdated, fresh)
  assert.equal((await restart(fresh)).manifest.id, latest.manifest.id)
  assert.deepEqual((await peer.manifest()).manifest, latest.manifest)
  assert.deepEqual(await peer.verified(latest.manifest.id), latest.manifest)
  assert.deepEqual(await peer.verified(first.manifest.id), first.manifest)
  const saved = await peer.editions('100000')
  assert.deepEqual(
    saved.editions.map((e) => e.id),
    [latest.manifest.id, first.manifest.id],
  )
  assert.deepEqual(
    saved.matches?.map((r) => r.snapshot),
    [latest.manifest.id, first.manifest.id],
  )
  assert.equal(saved.comparison?.added.total, 0)
  assert.equal(saved.comparison?.removed.total, 0)
  assert.deepEqual(saved.comparison?.epochs, { newer: 1042, older: 0, same: 0, excluded: 0 })
  const names = ['localhost']
  if (
    Object.values(networkInterfaces())
      .flat()
      .some((ip) => ip?.internal && ip.address === '::1')
  )
    names.push('[::1]')
  for (const address of names) {
    const local = peer.origin.replace('127.0.0.1', address)
    const response = await fetch(`${local}/api/manifest`, {
      headers: { Origin: local },
      redirect: 'error',
    })
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).manifest, latest.manifest)
  }
  const endpoint = `${peer.origin}/api/editions`
  for (const term of [
    '?object=',
    '?object=01',
    '?object=0',
    '?object=1000000000',
    '?extra=1',
    '?object=1&object=2',
    '?object=1&x=2',
  ]) {
    assert.equal((await fetch(endpoint + term)).status, 400)
  }
  const head = await fetch(endpoint, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  assert.equal((await fetch(endpoint, { method: 'POST' })).status, 405)
  assert.equal((await fetch(endpoint, { headers: { Origin: 'https://other.invalid' } })).status, 403)
  assert.equal((await fetch(endpoint, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
  assert.deepEqual(await requests(), [...initial, `${next} gp`, `${fresh} gp`, `${fresh} gp-active`])
  const behindProxy = await boot(fresh, { proxy: true })
  assert.equal((await fetch(`${behindProxy.origin}/api/editions`)).status, 403)
  assert.deepEqual((await behindProxy.manifest()).manifest, latest.manifest)
  await behindProxy.stop()
  assert.deepEqual(await requests(), [...initial, `${next} gp`, `${fresh} gp`, `${fresh} gp-active`])
  console.log(
    'Verified two editions of 1,042 objects across restarts with seven fixture requests and zero upstream calls.',
  )
} finally {
  await Promise.all(Array.from(servers, (stop) => stop()))
  assert.equal(dirname(root), temporary)
  assert.match(basename(root), /^leo-to-geo-restart-/)
  await rm(root, { recursive: true, force: true, maxRetries: 4 })
}

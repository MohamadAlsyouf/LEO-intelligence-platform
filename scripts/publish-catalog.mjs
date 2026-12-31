import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import { tsImport } from 'tsx/esm/api'

const { DiskCache } = await tsImport('../server/providers/cache.ts', import.meta.url)
const { validateManifest, validatePublicBytes } = await tsImport(
  '../src/catalog/snapshot.ts',
  import.meta.url,
)
const { values } = parseArgs({ options: { output: { type: 'string' } } })
const cache = new DiskCache(resolve(process.env.LEO_TO_GEO_CACHE_DIR || '.cache/catalog'))
const current = await cache.available(await cache.load())
const bytes = current && (await cache.read(current.id))
if (!bytes) throw Error('No verified public catalog available')
const { manifest } = await validatePublicBytes(bytes, current.id)
const status = manifest.catalog?.satTrack
  ? 'CelesTrak and SatTrack snapshot available'
  : 'CelesTrak snapshot available'
const pointer = Buffer.from(JSON.stringify({ manifest, status, refreshing: false }))
const filename = `${manifest.id}.json.gz`
const compressed = gzipSync(bytes)

const tag = 'orbit-catalog'
const label = 'LEO to GEO catalog'
const repo = process.env.GITHUB_REPOSITORY
const token = process.env.GH_TOKEN
const api = `https://api.github.com/repos/${repo}/releases`

async function request(
  url,
  method = 'GET',
  body,
  type = 'application/json',
  accept = 'application/vnd.github+json',
) {
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, accept, 'content-type': type },
    body,
    signal: AbortSignal.timeout(90_000),
    redirect: 'manual',
  })
  if (response.status === 404 && url === `${api}/tags/${tag}`) return null
  if (accept === 'application/octet-stream') {
    // Release downloads usually redirect to signed storage. Do not forward credentials.
    if (response.status === 302) {
      const location = new URL(response.headers.get('location'))
      if (location.protocol !== 'https:') throw Error('Invalid release redirect')
      const file = await fetch(location, { signal: AbortSignal.timeout(30_000) })
      if (!file.ok) throw Error(`Manifest download failed (HTTP ${file.status})`)
      return file.json()
    }
  }
  if (!response.ok)
    throw Error(`GitHub ${method} ${new URL(url).pathname} failed (HTTP ${response.status})`)
  return response.status === 204 ? null : response.json()
}

async function publish() {
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Set GH_TOKEN and GITHUB_REPOSITORY')
  const release =
    (await request(`${api}/tags/${tag}`)) ??
    (await request(
      api,
      'POST',
      JSON.stringify({
        tag_name: tag,
        name: label,
        body: 'Rolling public orbital data for leotogeo.space. The atlas verifies each snapshot before use.',
        prerelease: true,
        make_latest: 'false',
      }),
    ))
  if (
    release.tag_name !== tag ||
    release.name !== label ||
    !release.prerelease ||
    release.draft ||
    release.immutable
  )
    throw Error('Expected a mutable catalog prerelease')
  const assets = release.assets
  function find(name) {
    const asset = assets.find((item) => item.name === name)
    if (asset && asset.label !== label) throw Error(`Unmanaged asset: ${name}`)
    return asset
  }
  const path = (asset) => `${api}/assets/${asset.id}`
  const remove = (asset) => request(path(asset), 'DELETE')
  const rename = (asset, name) => request(path(asset), 'PATCH', JSON.stringify({ name, label }))
  async function upload(name, data, type) {
    const existing = find(name)
    const digest = `sha256:${createHash('sha256').update(data).digest('hex')}`
    if (existing?.state === 'uploaded' && existing.digest === digest) return existing
    if (existing) {
      if (name === filename && existing.state !== 'starter') throw Error('Conflicting snapshot asset')
      await remove(existing)
    }
    const query = new URLSearchParams({ name, label })
    const url = `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?${query}`
    const asset = await request(url, 'POST', data, type)
    if (asset.state !== 'uploaded' || asset.size !== data.length || asset.digest !== digest)
      throw Error(`Upload verification failed: ${name}`)
    return asset
  }

  const previous = find('manifest.previous.json')
  let active = find('manifest.json')
  // Recover a process interruption between the two pointer renames.
  if (!active && previous) active = await rename(previous, 'manifest.json')
  if (active) {
    const remote = await request(path(active), 'GET', undefined, undefined, 'application/octet-stream')
    const prior = validateManifest(remote.manifest)
    if (prior.kind !== 'public' || !prior.retain) throw Error('Unexpected published manifest')
    if (prior.id === manifest.id) {
      if (!find(filename)) await upload(filename, compressed, 'application/gzip')
      return console.log('Already published', manifest.id)
    }
    if (prior.generated >= manifest.generated) return console.log('Keeping newer catalog', prior.id)
  }

  await upload(filename, compressed, 'application/gzip')
  const staged = await upload('manifest.next.json', pointer, 'application/json')
  if (previous && previous.id !== active.id) await remove(previous)
  if (active) await rename(active, 'manifest.previous.json')
  try {
    await rename(staged, 'manifest.json')
  } catch (error) {
    if (active) await rename(active, 'manifest.json')
    throw error
  }
  console.log('Published', manifest.id, manifest.valid, 'records')

  // Keep at least six preceding editions and every snapshot from the last day.
  const old = assets
    .filter(
      (a) => a.label === label && /^ct-[a-f0-9]{32}\.json\.gz$/.test(a.name) && a.name !== filename,
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  for (const asset of old.slice(6)) {
    if (Date.parse(asset.created_at) < Date.now() - 86_400_000) await remove(asset)
  }
}

if (values.output !== undefined) {
  const target = resolve(values.output)
  await mkdir(target)
  await writeFile(join(target, filename), compressed, { flag: 'wx' })
  await writeFile(join(target, 'manifest.json'), pointer, { flag: 'wx' })
  console.log('Prepared', manifest.id, manifest.valid, 'records', compressed.length, 'compressed bytes')
} else {
  await publish()
}

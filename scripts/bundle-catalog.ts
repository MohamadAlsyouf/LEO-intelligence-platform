import { mkdir, writeFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { MAX_SNAPSHOT_BYTES, validateManifest, validatePublicBytes } from '../src/catalog/snapshot'
import { stale } from '../src/core/policy'

// Only the already-public release is eligible. Never package the runner's
// local provider directory, even if it happens to contain a newer edition.
const release =
  'https://github.com/MohamadAlsyouf/LEO-intelligence-platform/releases/download/orbit-catalog/'

async function download(name: string) {
  const response = await fetch(release + name, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw Error(`${name} returned HTTP ${response.status}`)
  return response
}

async function edition(pointer: string) {
  const meta = validateManifest((await (await download(pointer)).json()).manifest)
  if (meta.kind !== 'public' || !meta.retain) throw Error('Expected a retained public edition')
  const file = await download(`${meta.id}.json.gz`)
  const bytes = gunzipSync(await file.arrayBuffer(), { maxOutputLength: MAX_SNAPSHOT_BYTES })
  const { manifest } = await validatePublicBytes(bytes, meta.id)
  if (!manifest.retain) throw Error('Cannot retain this edition')
  return { manifest, bytes }
}

const { manifest, bytes } = await edition('manifest.json').catch(async (error) => {
  console.warn('Current release unavailable, checking its predecessor.', error.message)
  return edition('manifest.previous.json')
})
if (stale(manifest.generated))
  console.warn(
    `::warning::Catalog publication is over six hours old. Check the refresh workflow. Last publication ${new Date(manifest.generated).toISOString()}`,
  )
await mkdir('dist/catalog')
await writeFile(`dist/catalog/${manifest.id}.bin`, gzipSync(bytes))
await writeFile('dist/catalog/manifest.json', JSON.stringify(manifest))
console.log('Bundled verified public backup', manifest.id, manifest.valid, 'records')

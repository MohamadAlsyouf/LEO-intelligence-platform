// Optional, offline-only audit of an existing local public snapshot. This
// file has no ingest entry point and records aggregates, never catalog rows.
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { DiskCache } from '../../server/providers/cache'
import { updateMarker } from '../../server/providers/data'
import { validatePublicBytes } from '../../src/catalog'
import { leo } from '../../src/core/filters'
import { inSpan } from '../../src/core/policy'
import { createOrbit, epochMs, meanOrbit, stateAt } from '../../src/physics'
import type { Category } from '../../src/shared'

const path = resolve(process.env.LEO_TO_GEO_CACHE_DIR ?? '.cache/catalog')
const cache = new DiskCache(path)
const ledger = await cache.load()
const manifest = await cache.available(ledger)
if (!manifest) throw new Error('No local public snapshot to audit')
const bytes = await cache.read(manifest.id)
if (!bytes) throw new Error('Missing local snapshot bytes')
const { records } = await validatePublicBytes(bytes, manifest.id)

async function sourceTime(family: 'gp' | 'satcat') {
  const hash = ledger.attempts[family]?.hash
  if (!hash) return null
  const raw = (await cache.raw(hash)).toString('utf8')
  const { marker, updated } = updateMarker(raw, family)
  const matches = Object.entries(ledger.attempts)
    .filter(([key]) => key.startsWith(`${family}-`))
    .every(([, item]) => item.marker === marker)
  const transfer = ledger.attempts[`${family}-active`]?.at
  const expected = family === 'gp' ? manifest?.fetched : manifest?.metadataTime
  return matches && transfer === expected ? updated : null
}

const iso = (t: number | null | undefined) => (t == null ? null : new Date(t).toISOString())
const byType: Record<Category, number> = { Payload: 0, 'Rocket body': 0, Debris: 0, Unknown: 0 }
const t = manifest.generated
const checks = {
  parsed: records.length,
  rejected: manifest.rejected,
  uniqueIds: new Set(records.map((r) => r.id)).size,
  sixDigitIds: records.filter((r) => r.id.length === 6).length,
  missingOwner: records.filter((r) => !r.owner).length,
  futureEpochs: records.filter((r) => r.epoch > t).length,
  byType,
  maxEpochResidualMs: 0,
  failedToInitialize: 0,
  outsideModelSpan: 0,
  propagationFailuresInSpan: 0,
  validStates: 0,
  validLeo: 0,
}
for (const r of records) {
  byType[r.category]++
  let orbit: ReturnType<typeof createOrbit>
  try {
    orbit = createOrbit(r)
  } catch {
    checks.failedToInitialize++
    continue
  }
  checks.maxEpochResidualMs = Math.max(checks.maxEpochResidualMs, Math.abs(epochMs(orbit) - r.epoch))
  if (!inSpan(r.epoch, t)) {
    checks.outsideModelSpan++
    continue
  }
  if (!stateAt(orbit, t)) {
    checks.propagationFailuresInSpan++
    continue
  }
  checks.validStates++
  if (leo({ ...r, ...meanOrbit(r) })) checks.validLeo++
}
const report = {
  command: 'node --import tsx tests/catalog/cache-audit.ts',
  source: manifest.source,
  coverage: manifest.coverage,
  snapshot: manifest.id,
  gpDirectoryUtc: iso(manifest.gpUpdated ?? (await sourceTime('gp'))),
  metadataDirectoryUtc: iso(manifest.metadataUpdated ?? (await sourceTime('satcat'))),
  gpTransferUtc: iso(manifest.fetched),
  metadataTransferUtc: iso(manifest.metadataTime),
  generatedAndEvaluatedUtc: iso(t),
  jsonBytes: bytes.byteLength,
  gzipLevel5Bytes: gzipSync(bytes, { level: 5 }).byteLength,
  checks,
}
const json = JSON.stringify(report, null, 2)
console.log(json)
if (process.argv.includes('--record')) {
  await writeFile(new URL('./cache-audit.json', import.meta.url), `${json}\n`)
}

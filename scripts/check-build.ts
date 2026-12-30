import { lstat, readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { startupScripts } from './entry'

// The same sentinel is injected into the server-only environment in verification.
const sentinel = 'APSE_DONT_EXPORT_ZZ7462'
const startup = await startupScripts('dist', await readdir('dist/assets'))
let bytes = 0,
  js = 0
for (const entry of await readdir('dist', { recursive: true, withFileTypes: true })) {
  const path = join(entry.parentPath, entry.name)
  const local = relative('dist', path).replaceAll('\\', '/')
  // Dirent can mark a synced file as a link on Windows. Verify the actual
  // node so no local asset can silently escape the scan or the byte count.
  const info = await lstat(path)
  if (info.isDirectory()) continue
  if (!info.isFile()) throw Error(`Unexpected public file type ${local}`)
  const contents = await readFile(path)
  if (
    !/^(?:index\.html|apse\.svg|assets\/[\w.-]+|maps\/[\w.-]+|licenses\/[\w.-]+)$/.test(local) ||
    /(?:apse-brief|\.env\b|\.map$|ct-[a-f0-9]{32})/i.test(local)
  )
    throw Error(`Unexpected public file ${local}`)
  if (contents.includes(sentinel)) throw Error('Exposed server test marker')
  if (local.endsWith('.js')) {
    if (
      /node:(?:worker_threads|module)|\/NORAD\/elements\/gp\.php|\/data\/v1\/objects\/latest\.json|\/pub\/satcat\.csv|APSE_CACHE_DIR|LEOLABS_TOKEN/.test(
        contents.toString(),
      )
    )
      throw Error(`Server-only code reached ${local}`)
    const size = gzipSync(contents, { level: 5 }).length
    if (startup.has(entry.name)) bytes += size
    js += size
  }
}
if (!bytes || bytes > 500 * 1024) throw Error('Initial script budget exceeded or missing bundle')
console.log(
  'Checked build for private files, ingestion URLs, Node imports and test marker. JS gzip level 5',
  bytes,
  'initial bytes,',
  js,
  'overall.',
)

import type { Manifest } from '../shared'
import { legacyPrefix } from './legacy'

// Keep just one validated public snapshot. Address the small manifest separately
// so the UI thread never copies the entire catalog to inspect its timestamp.
function storage<T>(
  mode: IDBTransactionMode,
  action: string | ((store: IDBObjectStore) => void),
  previous = false,
) {
  return new Promise<T>((resolve, reject) => {
    const req = indexedDB.open(previous ? `${legacyPrefix}.public` : 'leo-to-geo.public', 1)
    let closed = false
    let value: T
    let tx: IDBTransaction | undefined
    const finish = (error?: unknown) => {
      if (closed) return
      closed = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(
      () => {
        finish(Error('Storage timeout'))
        try {
          tx?.abort()
        } catch {
          /* Already closed. */
        }
      },
      action === 'meta' ? 1800 : 10_000,
    )
    req.onupgradeneeded = () => {
      if (previous) {
        // A new installation has no earlier cache. Never create one.
        req.transaction?.abort()
        finish()
      } else req.result.createObjectStore('snapshot')
    }
    req.onerror = () => finish(req.error || Error('Storage unavailable'))
    req.onblocked = () => finish(new Error('Storage unavailable'))
    req.onsuccess = () => {
      const db = req.result
      if (closed) {
        db.close()
        return
      }
      try {
        tx = db.transaction('snapshot', mode)
        tx.oncomplete = () => {
          db.close()
          finish()
        }
        tx.onabort = () => {
          db.close()
          finish(tx?.error || Error('Storage failed'))
        }
        const store = tx.objectStore('snapshot')
        if (typeof action === 'string') {
          const result = store.get(action)
          result.onsuccess = () => {
            value = result.result
          }
        } else action(store)
      } catch (error) {
        db.close()
        finish(error)
      }
    }
  })
}
export const saveSnapshot = (manifest: Manifest, bytes: Uint8Array) =>
  storage<void>('readwrite', (store) => {
    if (!manifest.retain || manifest.kind !== 'public') return
    const existing = store.get('meta')
    existing.onsuccess = () => {
      const replace = () => {
        store.put(manifest, 'meta')
        store.put({ id: manifest.id, bytes }, 'last')
      }
      // Keep a newer publication from another tab. Check its matching body
      // inside the same transaction so an orphaned header cannot permanently
      // prevent a verified fallback from being stored.
      const prior = existing.result
      if (prior?.generated > manifest.generated && prior.id !== manifest.id) {
        const body = store.get('last')
        body.onsuccess = () => {
          if (body.result?.id !== prior.id || !(body.result?.bytes instanceof Uint8Array)) replace()
        }
      } else replace()
    }
  })
type Cached = { id: string; bytes: Uint8Array }
export async function cachedSnapshot() {
  const current = await storage<Cached | undefined>('readonly', 'last')
  if (current) return { ...current, previous: false }
  const previous = await storage<Cached | undefined>('readonly', 'last', true)
  if (previous) return { ...previous, previous: true }
}
export async function cachedManifest() {
  return (
    (await storage<Manifest | undefined>('readonly', 'meta')) ??
    storage<Manifest | undefined>('readonly', 'meta', true)
  )
}

// A damaged, newer edition would otherwise permanently block a validated
// replacement. Compare again inside the transaction in case another tab
// repaired the same edition or stored a new one during validation.
export const discardBrokenCopy = ({ id, bytes, previous }: Cached & { previous: boolean }) =>
  storage<void>(
    'readwrite',
    (store) => {
      const current = store.get('last')
      current.onsuccess = () => {
        const other = current.result
        if (
          other?.id !== id ||
          !(other.bytes instanceof Uint8Array) ||
          other.bytes.length !== bytes.length ||
          !bytes.every((x, i) => x === other.bytes[i])
        )
          return
        store.delete('last')
        store.delete('meta')
      }
    },
    previous,
  )

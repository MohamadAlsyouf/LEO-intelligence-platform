// The original v1 storage and share formats use this exact four-byte prefix.
// Only consult those keys, never other apps' data on a shared origin.
export const legacyPrefix = new TextDecoder().decode(Uint8Array.of(97, 112, 115, 101))

export function readStored<T>(key: string, decode: (raw: string | null) => T): T {
  const current = localStorage.getItem(key)
  if (current !== null) return decode(current)
  const previousKey = legacyPrefix + key.slice(key.indexOf('.'))
  const previous = localStorage.getItem(previousKey)
  const value = decode(previous)
  if (previous !== null) {
    try {
      localStorage.setItem(key, JSON.stringify(value))
      localStorage.removeItem(previousKey)
    } catch {
      // Read-only or full storage can still supply the original profile.
    }
  }
  return value
}

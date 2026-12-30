export const DAY = 86_400_000
export const SPAN = 14 * DAY
export const stale = (fetched: number, now = Date.now()) => now - fetched > 6 * 3600_000
export const inSpan = (epoch: number, t: number) => Math.abs(t - epoch) <= SPAN
export const ago = (t: number, now = Date.now()) => {
  const m = Math.floor((now - t) / 60_000)
  if (m < -1) return 'future timestamp'
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 1440) return `${Math.floor(m / 60)} h ago`
  return `${Math.floor(m / 1440)} d ago`
}
export const utc = (t: number) => `${new Date(t).toISOString().slice(0, 19).replace('T', ' ')} UTC`
export const date = (t: number) => new Date(t).toISOString().slice(0, 10)
export const count = new Intl.NumberFormat('en-US').format

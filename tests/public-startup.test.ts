import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/core/atlas'
import type { WorkerRequest } from '../src/core/buffers'
import { clean } from '../src/core/filters'
import { DEMO_ID, DEMO_UTC, generated } from '../src/core/generate'
import { defaultLayers, encodeScene } from '../src/core/preferences'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('starts without a demo and retries a failed public edition without substituting data', async () => {
  const id = 'ct-0123456789abcdef0123456789abcdef'
  const manifest = { ...generated(1).manifest, id, kind: 'public', bytes: 1024 }
  const loads: string[] = []
  class FailedDownload {
    onerror?: () => void
    postMessage(m: WorkerRequest) {
      if (m.type !== 'load') return
      loads.push(m.source.kind)
      if (m.source.kind === 'public') queueMicrotask(() => this.onerror?.())
    }
    terminate() {}
  }
  vi.stubEnv('VITE_PUBLIC_CATALOG_ONLY', '1')
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }))
  vi.stubGlobal('matchMedia', () => new EventTarget())
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  vi.stubGlobal('Worker', FailedDownload)
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ manifest: null }))
      .mockImplementation(() => Promise.resolve(Response.json({ manifest }))),
  )
  const url = new URL('http://localhost/?bench=30000')
  url.hash = encodeScene({
    v: 1,
    snapshot: DEMO_ID,
    t: DEMO_UTC,
    filters: clean(),
    layers: defaultLayers(),
    frame: 'fixed',
    units: 'metric',
  })
  vi.stubGlobal('location', url)
  const atlas = new Atlas()
  try {
    atlas.start()
    await vi.waitFor(() => expect(atlas.s.busy).toBe(''))
    expect(loads).toEqual([])
    atlas.switchSource({ kind: 'demo' })
    for (let attempt = 1; attempt <= 2; attempt++) {
      await atlas.refresh(true)
      await vi.waitFor(() => expect(atlas.retryPublic).toBe(true))
      expect(atlas.s.manifest).toBeNull()
      expect(loads).toEqual(Array(attempt).fill('public'))
    }
  } finally {
    atlas.dispose()
  }
})

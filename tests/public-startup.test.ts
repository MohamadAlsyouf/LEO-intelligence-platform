import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/core/atlas'
import type { WorkerRequest } from '../src/core/buffers'
import { clean } from '../src/core/filters'
import { DEMO_ID, DEMO_UTC, generated } from '../src/core/generate'
import { defaultLayers, encodeScene } from '../src/core/preferences'
import Panels from '../src/ui/Panels'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it.each([true, false])('offers only supported catalog actions when public-only is %s', (hosted) => {
  vi.stubEnv('VITE_PUBLIC_CATALOG_ONLY', hosted ? '1' : '0')
  vi.stubGlobal('location', new URL(hosted ? 'https://leotogeo.space/' : 'http://localhost/'))
  vi.stubGlobal('matchMedia', () => new EventTarget())
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  const a = new Atlas()
  a.s.manifest = {
    ...generated(1).manifest,
    kind: 'public',
    id: 'ct-0123456789abcdef0123456789abcdef',
  }
  const render = (panel: 'sources' | 'share') =>
    renderToStaticMarkup(createElement(Panels, { a, s: a.s, panel }))
  const sources = render('sources')
  expect(sources).toContain('Check for updates')
  expect(sources.includes('Saved editions')).toBe(!hosted)
  expect(sources.includes('Synthetic demo</button>')).toBe(!hosted)
  const share = render('share')
  expect(share).toContain('View link')
  expect(share.includes('A local address')).toBe(!hosted)
  expect(share.includes('Older snapshots')).toBe(hosted)
})

it('retries a failed worker once per public load without substituting demo data', async () => {
  const id = 'ct-0123456789abcdef0123456789abcdef'
  const manifest = { ...generated(1).manifest, id, kind: 'public', bytes: 1024 }
  const loads: string[] = []
  const urls: string[] = []
  class FailedWorker {
    onerror?: (event: Event) => void
    constructor(url: string) {
      urls.push(url)
    }
    postMessage(m: WorkerRequest) {
      if (m.type !== 'load') return
      loads.push(m.source.kind)
      if (m.source.kind === 'public')
        queueMicrotask(() => this.onerror?.(new Event('error', { cancelable: true })))
    }
    terminate() {}
  }
  vi.stubEnv('VITE_PUBLIC_CATALOG_ONLY', '1')
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }))
  vi.stubGlobal('matchMedia', () => new EventTarget())
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  vi.stubGlobal('Worker', FailedWorker)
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
      expect(loads).toEqual(Array(attempt * 2).fill('public'))
      expect(urls.at(-1)).toMatch(/[?&]retry=\d+$/)
      expect(urls.at(-1)?.replace(/[?&]retry=\d+$/, '')).toBe(urls.at(-2))
    }
  } finally {
    atlas.dispose()
  }
})

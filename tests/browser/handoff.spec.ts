import type { WorkerRequest } from '../../src/core/buffers'
import { DEMO_ID } from '../../src/core/generate'
import { expect, mock, open, pause, ready, test, wall } from './model'

for (const action of ['wait', 'pause', 'boundary'] as const) {
  test(`keep positions during a slow public update · ${action}`, async ({ page }) => {
    await open(page)
    const next = await mock(page)
    // Hold just the incoming worker's propagation requests. The source,
    // validation, computed positions and UI all use the normal data path.
    const boundary = action === 'boundary'
    await page.evaluate(async (boundary) => {
      const post = Worker.prototype.postMessage
      let incoming: Worker | undefined
      let advances = 0
      Worker.prototype.postMessage = function (this: Worker, msg: WorkerRequest, ...args: unknown[]) {
        if (msg.type === 'load' && msg.source.kind === 'public') incoming = this
        if (this === incoming && msg.type === 'advance') {
          advances++
          if (!boundary || advances === 2) Worker.prototype.postMessage = post
          document.documentElement.dataset.held = String(advances)
          window.addEventListener('release-positions', () => Reflect.apply(post, this, [msg, ...args]), {
            once: true,
          })
          return
        }
        Reflect.apply(post, this, [msg, ...args])
      }
      await window.__leoToGeo.atlas.refresh()
    }, boundary)
    await page.waitForFunction(() => document.documentElement.dataset.held === '1')
    const current = () =>
      page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        return {
          id: a.s.manifest?.id,
          latest: a.s.latest?.id,
          live: a.clock.live,
          rate: a.clock.rate,
          covered: Boolean(a.pair && a.pair.start <= a.t && a.t <= a.pair.end),
          matches: a.s.members.matches.length,
          calculating: a.s.computing,
        }
      })
    const before = await current()
    expect(before).toMatchObject({ id: DEMO_ID, latest: next.id, covered: true, calculating: false })
    expect(before.matches).toBeGreaterThan(0)
    if (action === 'pause') await pause(page)
    // A pair delivered exactly at its inclusive end cannot cover the next
    // paint. Keep the outgoing scene even while the second pair is pending.
    await page.clock.setFixedTime(wall + (boundary ? 20_000 : 60_000))
    await page.evaluate(() => window.dispatchEvent(new Event('release-positions')))
    if (boundary) {
      await page.waitForFunction(() => document.documentElement.dataset.held === '2')
      expect(await current()).toMatchObject({ id: DEMO_ID, covered: true, calculating: false })
      await page.evaluate(() => window.dispatchEvent(new Event('release-positions')))
    }
    await page.waitForFunction(() => !window.__leoToGeo.atlas.s.busy)
    const after = await current()
    expect(after).toMatchObject({
      id: action === 'pause' ? DEMO_ID : next.id,
      latest: next.id,
      covered: true,
      calculating: false,
      rate: action === 'pause' ? 0 : 1,
      live: action !== 'pause',
    })
    expect(after.matches).toBeGreaterThan(0)
  })
}

for (const action of ['adopt', 'search'] as const) {
  test(`public worker can finish before the first demo · ${action}`, async ({ page }) => {
    await page.clock.setFixedTime(wall)
    // Delay the first worker only. Let the other load, verify and index the
    // entire public fixture before the user can see either catalog.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, msg: WorkerRequest, ...args: unknown[]) {
        if (msg.type === 'load') {
          if (msg.source.kind === 'demo') {
            window.addEventListener('start-demo', () => Reflect.apply(post, this, [msg, ...args]), {
              once: true,
            })
            return
          }
          if (msg.source.kind === 'public') {
            this.addEventListener('message', ({ data }) => {
              if (data.type === 'ready') document.documentElement.dataset.prepared = data.manifest.id
            })
          }
        }
        Reflect.apply(post, this, [msg, ...args])
      }
    })
    let calls = 0
    const feed = await mock(page, undefined, () => calls++)
    await page.goto('/?lab=1')
    await expect(page.locator('html')).toHaveAttribute('data-prepared', feed.id)
    await page.evaluate(() => window.__leoToGeo.atlas.refresh())
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest)).toBeNull()
    if (action === 'search') {
      await page.keyboard.press('Control+k')
      await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
    }
    await page.evaluate(() => window.dispatchEvent(new Event('start-demo')))
    await ready(page, action === 'search' ? 'demo' : 'public')
    await page.waitForFunction(() => !window.__leoToGeo.atlas.s.busy)
    const current = await page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      return { selected: a.s.manifest?.id, latest: a.s.latest?.id, canSwitch: a.canSwitch }
    })
    expect(current).toEqual({
      selected: action === 'search' ? DEMO_ID : feed.id,
      latest: feed.id,
      canSwitch: action === 'search',
    })
    if (action === 'search')
      await expect(page.getByRole('combobox', { name: /Search name/ })).toHaveValue('ISS')
    expect(calls).toBe(1)
  })
}

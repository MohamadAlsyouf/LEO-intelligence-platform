import type { Page } from '@playwright/test'
import { StagedCatalog } from '../../server/providers/data'
import { DAY, utc } from '../../src/core/policy'
import type { Change, EditionHistory } from '../../src/editions'
import type { Snapshot } from '../../src/shared'
import { button, expect, pause, ready, records, test, wall } from './model'

const stage = '950002'
const temporary = '950006'
const fragment = '950003'
const oldTime = wall - 8 * 3600_000
const epoch = wall - DAY + 1213
const description = [
  ['25544', 'ISS (ZARYA)', '1998-067A', 'PAY'],
  [stage, 'SAMPLE R/B', '2023-012B', 'R/B'],
  [fragment, 'SAMPLE DEB', '2023-012C', 'DEB'],
  [temporary, 'TBA - TO BE ASSIGNED', '', 'UNK'],
]

async function edition(old: boolean) {
  const time = old ? oldTime : wall
  const staged = new StagedCatalog(true)
  const csv = (...indices: number[]) =>
    [
      Object.keys(records[0].omm).join(','),
      ...indices.map((i) => {
        const [id, name, designator] = description[i]
        return Object.values({
          ...records[0].omm,
          OBJECT_NAME: name,
          OBJECT_ID: designator,
          NORAD_CAT_ID: id,
          EPOCH: new Date(epoch + (!old && i === 0 ? 1 : 0)).toISOString().replace('Z', ''),
        }).join(',')
      }),
    ].join('\n')
  staged.add('gp', 'active', csv(0, old ? 1 : 2), time, 1)
  if (old) staged.add('gp', 'analyst', csv(3), time, 1)
  staged.fullCatalog(
    [
      'NORAD_CAT_ID,OBJECT_NAME,OBJECT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,DECAY_DATE,ORBIT_CENTER,ORBIT_TYPE',
      ...description.map((row) => `${row.join(',')},,US,2023-02-01,,EA,ORB`),
    ].join('\n'),
    time,
    1,
  )
  const file = await staged.encode(time)
  const data = JSON.parse(Buffer.from(file.bytes).toString('utf8')) as Snapshot
  const track = (id: string): Change => {
    const found = data.records.find((row) => row.id === id)
    if (!found) throw Error('Missing fixture record')
    const { name, category, designator, epoch } = found
    return {
      id,
      name,
      category,
      designator,
      epoch,
      provisional: id === temporary,
      state: id === temporary ? 'unconfirmed' : 'unplaced',
    }
  }
  return { ...file, track }
}

async function setup(page: Page) {
  const [latest, prior] = await Promise.all([edition(false), edition(true)])
  const removed = prior.track(stage)
  const added = latest.track(fragment)
  const history: EditionHistory = {
    editions: [latest, prior].map(({ manifest: { id, valid, generated } }) => ({
      id,
      valid,
      generated,
    })),
    comparison: {
      from: prior.manifest.id,
      to: latest.manifest.id,
      epochs: { newer: 1, older: 0, same: 0, excluded: 0 },
      subsecond: { newer: 1, older: 0 },
      removed: { total: 2, rows: [removed, prior.track(temporary)] },
      added: { total: 1, rows: [added] },
    },
  }
  const match = Object.assign(removed, { snapshot: prior.manifest.id })
  const path = `/api/snapshots/${prior.manifest.id}`
  const reads: string[] = []
  await page.clock.setFixedTime(wall)
  await page.route('**/api/manifest', (r) =>
    r.fulfill({ json: { manifest: latest.manifest, status: 'Ready' } }),
  )
  await page.route('**/api/snapshots/*', (r) => {
    const target = r.request().url().endsWith(path) ? prior : latest
    return r.fulfill({ body: target.bytes, contentType: 'application/json' })
  })
  await page.route('**/api/editions*', (r) => {
    const url = new URL(r.request().url())
    reads.push(url.search)
    // A lookup may disagree with the live directory while remaining
    // internally consistent with its change list.
    removed.state = match.provisional ? 'unconfirmed' : 'unplaced'
    return r.fulfill({ json: url.search ? { ...history, matches: [match] } : history })
  })
  await page.goto('/?lab=1&graphics=map')
  await ready(page, 'public')
  await pause(page)
  return { latest, prior, history, match, path, reads }
}

async function sources(page: Page) {
  await page.locator('button.source').click()
  await button(page, 'Saved editions').click()
}

async function directory(page: Page, id = stage) {
  await page.locator('button.source').click()
  await page.getByRole('button', { name: /^Object directory/ }).click()
  const dialog = page.locator('dialog.workspace')
  await dialog.getByRole('searchbox').fill(id)
  // The ID also exists before the deferred search moves it to the first row.
  const results = dialog.locator('.dir-record')
  await expect(results).toHaveCount(1)
  await expect(results).toContainText(id)
  await results.click()
  await expect(results).toHaveAttribute('aria-expanded', 'true')
  await expect(dialog.locator('.dir-facts')).toContainText('No usable orbital elements')
  await expect(dialog.locator('.dir-inspect')).toHaveCount(0)
  return dialog
}

async function replayed(page: Page, id: string, utc: number, selection?: string) {
  await page.waitForFunction(
    ([id, t, selection]) => {
      const a = window.__leoToGeo.atlas
      return (
        a.s.manifest?.id === id &&
        a.t === t &&
        a.clock.rate === 0 &&
        !!a.pair &&
        !a.s.computing &&
        !a.s.busy &&
        !a.s.workspace &&
        a.s.selected?.id === selection &&
        (!selection || a.sample?.t === t)
      )
    },
    [id, utc, selection] as const,
  )
  await expect(button(page, 'Play')).toBeVisible()
}

test('a saved edition opens paused, the current file is retained, and a latest track opens at epoch', async ({
  page,
}) => {
  const { latest, prior, reads, match } = await setup(page)
  const rate = page.getByRole('combobox', { name: 'Playback speed and direction' })
  await rate.selectOption('-10')
  await pause(page)
  await expect(rate).toHaveValue('-10')
  expect(reads).toEqual([])
  await sources(page)
  const history = page.locator('.edition-list')
  await expect(history).toContainText('Gained elements · 1')
  await expect(history).toContainText('Lost elements · 2')
  await expect(history).toContainText('Same epoch')
  await expect(history).toContainText('Shifts under one second · 1 newer, 0 older. Included above.')
  await expect(history).toContainText('Temporary 950006')
  await expect(history).toContainText('identity unconfirmed')
  expect(reads).toEqual([''])
  await history.getByRole('button', { name: new RegExp(utc(oldTime)) }).click()
  await replayed(page, prior.manifest.id, oldTime)
  await expect(rate).toHaveValue('1')
  await button(page, 'Play').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.clock.rate)).toBe(1)
  await pause(page)
  await expect(page.locator('button.source')).toContainText('Earlier GP')
  await page.route(
    '**/api/manifest',
    (r) => r.fulfill({ json: { manifest: prior.manifest, status: 'Recovered older file' } }),
    { times: 1 },
  )
  await page.evaluate(() => window.__leoToGeo.atlas.refresh())
  await expect(page.locator('button.source')).toContainText('Earlier GP')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.latest?.id)).toBe(latest.manifest.id)
  await button(page, 'Return to latest').click()
  await page.waitForFunction((id) => window.__leoToGeo.atlas.s.manifest?.id === id, latest.manifest.id)
  await expect(button(page, 'Pause')).toBeVisible()
  await sources(page)
  await history.getByRole('button', { name: /SAMPLE DEB/ }).click()
  await replayed(page, latest.manifest.id, match.epoch, fragment)
  await expect(button(page, 'Now')).toBeVisible()
})

test('the stale edition label fits beside the action tray on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { prior } = await setup(page)
  await sources(page)
  await page
    .locator('.edition-list')
    .getByRole('button', { name: new RegExp(utc(oldTime)) })
    .click()
  await replayed(page, prior.manifest.id, oldTime)
  const label = page.locator('.source-block button.source')
  await expect(label).toContainText('Earlier GP')
  await expect(label).toContainText('Stale')
  await expect(label).toContainText('Modeled')
  const bounds = await label.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const tray = document.querySelector('.mobile-tray')?.getBoundingClientRect()
    return {
      overflow: node.scrollWidth - node.clientWidth,
      gap: (tray?.left ?? 0) - box.right,
      height: box.height,
    }
  })
  expect(bounds.overflow).toBeLessThanOrEqual(1)
  expect(bounds.gap).toBeGreaterThanOrEqual(7)
  expect(bounds.height).toBeGreaterThanOrEqual(44)
  await label.click()
  await expect(button(page, 'Saved editions')).toBeVisible()
})

test('unplaced stage opens only an exact earlier match and returns through the phone time strip', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const { latest, prior, reads, match } = await setup(page)
  const dialog = await directory(page)
  expect(reads).toEqual([])
  await button(page, 'Check earlier editions').click()
  const link = dialog.getByRole('button', { name: /View earlier orbit/ })
  await expect(link).toContainText(utc(match.epoch))
  expect(reads).toEqual(['?object=950002'])
  expect(
    await dialog.locator('.directory').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await link.click()
  await replayed(page, prior.manifest.id, match.epoch, stage)
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText('SAMPLE R/B')
  await page.locator('.ap-sections').getByRole('button', { name: 'Rankings', exact: true }).click()
  await expect(page.locator('.work-edition')).toContainText(utc(oldTime))
  const tabs = page.getByRole('navigation', { name: 'Workspace', exact: true })
  await tabs.getByRole('button', { name: 'Directory', exact: true }).click()
  await expect(page.locator('.directory')).toBeVisible()
  await expect(page.locator('.work-edition')).toContainText('Earlier edition')
  await tabs.getByRole('button', { name: 'Field guide', exact: true }).click()
  await expect(page.locator('.guide-main')).toBeVisible()
  await expect(page.locator('.work-edition')).toContainText(utc(oldTime))
  await page.keyboard.press('Escape')
  await button(page, 'Latest').click()
  await page.waitForFunction((id) => window.__leoToGeo.atlas.s.manifest?.id === id, latest.manifest.id)
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(button(page, 'Now')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.selected)).toBeNull()
})

test('a removed provisional track opens only in its own edition and its unplaced row cannot link it', async ({
  page,
}) => {
  const { prior, reads } = await setup(page)
  const dialog = await directory(page, temporary)
  await expect(dialog.locator('.editions')).toHaveCount(0)
  expect(reads).toHaveLength(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await button(page, 'Saved editions').click()
  await page
    .locator('.edition-list')
    .getByRole('button', { name: /Temporary 950006/ })
    .click()
  await replayed(page, prior.manifest.id, prior.track(temporary).epoch, temporary)
  await expect(page.locator('[data-leo-to-geo-panel=inspect]')).toContainText(/provisional|temporary/i)
})

test('a changed designator, a provisional match or a different type cannot supply a directory track', async ({
  page,
}) => {
  const { match } = await setup(page)
  const dialog = await directory(page)
  const open = button(page, 'Check earlier editions')
  const original = { ...match }
  for (const overrides of [
    { designator: '2023-012X' },
    { provisional: true },
    { category: 'Payload' },
  ]) {
    Object.assign(match, original, overrides)
    await open.click()
    await expect(dialog.locator('.edition-list')).toContainText('No earlier orbit')
    await expect(dialog.locator('.edition-action')).toHaveCount(0)
    await open.click()
  }
})

test('an expired or mismatched replay preserves the active catalog, time and directory until retry', async ({
  page,
}) => {
  const { latest, prior, path, match } = await setup(page)
  const real = match.epoch
  const dialog = await directory(page)
  const current = () =>
    page.evaluate(() => {
      const a = window.__leoToGeo.atlas
      return {
        id: a.s.manifest?.id,
        t: a.t,
        rate: a.clock.rate,
        filters: a.s.filters,
        active: a.s.workspace?.page,
      }
    })
  const expected = await current()
  expect(expected.id).toBe(latest.manifest.id)
  await page.route(`**${path}`, (r) => r.fulfill({ status: 404 }), { times: 1 })
  await button(page, 'Check earlier editions').click()
  const view = dialog.getByRole('button', { name: /View earlier orbit/ })
  for (const next of [real + 1, real]) {
    await view.click()
    await expect(dialog.getByRole('alert')).toContainText('unchanged')
    expect(await current()).toEqual(expected)
    match.epoch = next
    await button(page, 'Check again').click()
  }
  await view.click()
  await replayed(page, prior.manifest.id, real, stage)
})

test('closing the history while loading a stage cannot replace a newer selection', async ({ page }) => {
  const { latest, path } = await setup(page)
  const pausedAt = await page.evaluate(() => window.__leoToGeo.atlas.clock.at())
  let release = () => {},
    entered = false
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**${path}`, async (r) => {
    entered = true
    await gate
    await r.fallback()
  })
  await sources(page)
  try {
    await page.getByRole('button', { name: /^SAMPLE R\/B/ }).click()
    await expect.poll(() => entered).toBe(true)
    await button(page, 'Saved editions').click()
    await page.waitForFunction(() => !window.__leoToGeo.atlas.s.busy)
    await page.evaluate(() => window.__leoToGeo.atlas.select({ id: '25544' }))
  } finally {
    release()
  }
  await page.waitForTimeout(450)
  const state = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    return [a.s.manifest?.id, a.s.selected?.id, a.t, a.clock.rate]
  })
  expect(state).toEqual([latest.manifest.id, '25544', pausedAt, 0])
})

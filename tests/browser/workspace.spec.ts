import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { type Group, publicGroups, StagedCatalog } from '../../server/providers/data'
import { DEMO_ID, generated, ORIGINAL_DEMO_ID, ORBITS_DEMO_ID } from '../../src/core/generate'
import { encodeScene } from '../../src/core/preferences'
import { meanOrbit } from '../../src/physics'
import { hasOrbitTag } from '../../src/physics/regimes'
import {
  button,
  expect,
  historical,
  open,
  pause,
  ready,
  records,
  settle,
  station,
  test,
  wall,
} from './model'

// Tiny explicitly mocked catalog. Simulated elements are intentional.
// Parent mission evidence requires both the catalog name and launch.
async function loadKnown(page: Page, expanded = false) {
  const rows = [
    ['25544', 'ISS (ZARYA)', '1998-067A', 'ISS', 'PAY'],
    ['900001', 'STARLINK-3210', '2021-037C', 'US', 'PAY'],
    ['900002', 'STARLINK-4321', '2022-040A', 'US', 'PAY'],
    ['900003', 'FALCON 9 R/B', '2022-040B', 'US', 'R/B'],
    ['900004', 'IRIDIUM 33 DEB', '1997-051ZX', 'US', 'DEB'],
    ['900005', 'TEST UNRESOLVED', '2026-111A', '', 'UNK'],
    ['900006', 'TEST CHINA', '2026-142C', 'PRC', 'PAY'],
  ]
  if (expanded)
    rows.push(
      ['900007', 'COSMOS 2251 DEB', '1993-036CG', 'CIS', 'DEB'],
      ['900008', 'FENGYUN 1C DEB', '1999-025ZA', 'PRC', 'DEB'],
      ['900009', 'FENGYUN 1C DEB', '1999-025ZB', 'PRC', 'DEB'],
      ['900010', 'UNRESOLVED DEB', '2026-003B', '', 'DEB'],
    )
  const result = new StagedCatalog()
  const groups = expanded ? publicGroups : publicGroups.slice(0, 2)
  const groupOf = (r: string[]): Group => {
    if (r[1].startsWith('IRIDIUM')) return 'iridium-33-debris'
    if (r[1].startsWith('COSMOS')) return 'cosmos-2251-debris'
    if (r[1].startsWith('FENGYUN')) return 'fengyun-1c-debris'
    return 'active'
  }
  for (const group of groups) {
    const source = rows.filter((r) => groupOf(r) === group)
    const raw = source.map(([id, name, d], i) => ({
      ...records[i].omm,
      NORAD_CAT_ID: id,
      OBJECT_NAME: name,
      OBJECT_ID: d,
    }))
    result.add(
      'gp',
      group,
      [Object.keys(raw[0]).join(','), ...raw.map((r) => Object.values(r).join(','))].join('\n'),
      wall,
      1,
    )
  }
  for (const group of groups) {
    const source = rows.filter((r) => groupOf(r) === group)
    result.add(
      'satcat',
      group,
      [
        'OBJECT_NAME,NORAD_CAT_ID,OWNER,OBJECT_TYPE,PERIOD,LAUNCH_SITE',
        ...source.map(([id, name, , owner, kind]) => [name, id, owner, kind, 93, 'TEST'].join(',')),
      ].join('\n'),
      wall,
      1,
    )
  }
  const { bytes, manifest } = await result.encode(wall)
  await page.clock.setFixedTime(wall)
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest, status: 'Fixture', refreshing: false } }),
  )
  await page.route('**/api/snapshots/*', (route) =>
    route.fulfill({ body: bytes, contentType: 'application/json' }),
  )
  await page.goto('/?lab=1')
  await ready(page, 'public')
  await pause(page)
}
const desk = (page: Page) => page.locator('dialog.workspace')
const action = (page: Page, name: string) => desk(page).getByRole('button', { name, exact: true })
const enter = (page: Page, name: 'Rankings' | 'Field guide') =>
  page.locator('.ap-sections').getByRole('button', { name, exact: true }).click()

test('orbit indicators, guided comparisons, Earth rotation and exact catalog filtering', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  await station(page)
  const panel = page.locator('.dossier')
  await expect(panel.locator('.orbit-tags')).toHaveText('LEO')
  await expect(panel.locator('.tag-summary')).toContainText('2,000 km')
  await panel.locator('.orbit-facts summary').click()
  await button(page, 'Study LEO').click()
  await expect(desk(page).locator('h1')).toContainText('LEO')
  await action(page, 'GEO').click()
  await expect(desk(page).locator('.lab-values')).toContainText('35,786 km')
  await expect(desk(page).locator('.lab-values')).toContainText('1436.1 min')
  await action(page, 'Example ground track').click()
  const slider = desk(page).getByRole('slider')
  await slider.focus()
  await slider.press('Home')
  const atStart = await desk(page).locator('.lab-values').textContent()
  await slider.press('End')
  expect(await desk(page).locator('.lab-values').textContent()).toEqual(atStart)
  await action(page, 'GSO').click()
  await slider.press('Home')
  const first = await desk(page).locator('.lab-values').textContent()
  await slider.press('PageUp')
  expect(await desk(page).locator('.lab-values').textContent()).not.toEqual(first)
  await action(page, 'Play example orbit').click()
  await expect(action(page, 'Pause example')).toBeVisible()
  await action(page, 'Pause example').click()
  await page.keyboard.press('Escape')
  await expect(desk(page)).toHaveCount(0)
  await expect(page.locator('[data-object]')).toContainText('ISS')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-leo-to-geo-panel]')).toHaveCount(0)
  await button(page, 'Filters').click()
  const select = page.getByLabel('Orbit type', { exact: true })
  const catalog = generated().records.map((r) => ({ ...r, ...meanOrbit(r) }))
  for (const code of ['LEO', 'MEO', 'GEO', 'GSO', 'HEO', 'Polar', 'SSO'] as const) {
    const expected = catalog.filter((r) => hasOrbitTag(r, code))
    expect(expected.length).toBeGreaterThan(0)
    await select.selectOption(code)
    await expect(page.locator('[data-count]')).toHaveAttribute('data-count', String(expected.length))
  }
  await page.keyboard.press('Escape')
  await enter(page, 'Rankings')
  await desk(page).getByLabel('Ranking scope').selectOption('globe')
  await expect(desk(page).getByLabel('Rank by orbit type')).toBeDisabled()
  await action(page, 'Show on atlas').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.filters.orbit)).toBe('SSO')
})

test('debris parent ranking separates fragments from the same event, with a direct return to the source', async ({
  page,
}) => {
  await loadKnown(page, true)
  await enter(page, 'Rankings')
  await expect(action(page, 'Parents')).toHaveCount(0)
  await action(page, 'Debris 5').click()
  await action(page, 'Parents').click()
  const rows = desk(page).locator('.rank-result')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Fengyun 1C')
  await expect(rows.first().locator('strong')).toHaveText('2')
  await expect(desk(page).locator('.rank-coverage')).toContainText('4 of 5 grouped')
  await expect(desk(page).locator('.rank-foot')).toContainText('Unknown parent · 1')
  await expect(desk(page).locator('.fragment-event')).toContainText('NORAD 25730')
  await expect(desk(page).locator('.detail-heading p')).toContainText('2 debris objects ·')
  await rows.filter({ hasText: 'Cosmos 2251' }).click()
  await expect(desk(page).locator('.detail-heading p')).toContainText('1 debris object ·')
  await expect(desk(page).locator('.fragment-event')).toContainText('2009 collision with Iridium 33')
  await action(page, 'Study space debris').click()
  await expect(desk(page).locator('.catalog-case')).toContainText('COSMOS 2251 DEB')
  await action(page, 'Compare parent spacecraft').click()
  await expect(desk(page).locator('.detail-heading h2')).toHaveText('Cosmos 2251')
  await action(page, 'Browse objects').click()
  await desk(page).locator('.roster-rows button').first().click()
  await expect(page.locator('.origin-facts')).toContainText('From Cosmos 2251')
  await page.locator('.origin-facts summary').click()
  await expect(page.locator('.origin-facts')).not.toContainText('Mission association')
  await page.locator('.origin-row').filter({ hasText: 'Parent spacecraft' }).click()
  await expect(desk(page).locator('.detail-heading h2')).toHaveText('Cosmos 2251')
  await action(page, 'Payloads 4').click()
  await expect(action(page, 'Parents')).toHaveCount(0)
  await expect(action(page, 'Countries')).toHaveAttribute('aria-pressed', 'true')
  await action(page, 'Debris 5').click()
  await action(page, 'Parents').click()
  await desk(page).locator('.rank-foot button').click()
  await action(page, 'Show on atlas').click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '1')
  const frozen = await page.evaluate(() => window.__leoToGeo.atlas.scene())
  expect(frozen.filters.associations).toEqual([{ by: 'parent', id: null }])
  await page.goto(`/?lab=1&replay=1${encodeScene(frozen)}`)
  await ready(page, 'public')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        return a.s.members.matches.map((i) => a.s.entries[i].id)
      }),
    )
    .toEqual(['900010'])
})

test('public association ranks, exact category counts, red debris, object lineage and scene restoration', async ({
  page,
}) => {
  await loadKnown(page)
  await enter(page, 'Rankings')
  await expect(action(page, 'All objects 7')).toContainText('7')
  await expect(action(page, 'Rocket bodies 1')).toContainText('1')
  await expect(action(page, 'Unknown 1')).toContainText('1')
  await expect(desk(page).locator('.rank-result')).toHaveCount(2)
  await expect(desk(page).locator('.rank-result').first()).toContainText('United States')
  await expect(desk(page).locator('.rank-result').first().locator('strong')).toHaveText('4')
  await expect(desk(page).locator('.rank-coverage')).toContainText('5 of 7 grouped')
  await action(page, 'Companies').click()
  await expect(desk(page).locator('.rank-result').first()).toContainText('SpaceX')
  await expect(desk(page).locator('.rank-result').first().locator('strong')).toHaveText('3')
  await action(page, 'Organizations').click()
  await expect(desk(page).locator('.rank-result')).toContainText('ISS partnership')
  await action(page, 'Agencies').click()
  await expect(desk(page).locator('.rank-empty')).toContainText('No supported matches')
  await action(page, 'Source codes').click()
  await action(page, 'Unknown 1').click()
  await desk(page).locator('.rank-foot button').click()
  await expect(desk(page).locator('.detail-heading p')).toContainText('1 object of unknown type ·')
  await action(page, 'Browse objects').click()
  await expect(desk(page).locator('.roster-rows')).toContainText('TEST UNRESOLVED')
  await action(page, 'Companies').click()
  await action(page, 'Debris 1').click()
  await expect(desk(page).locator('.rank-result')).toContainText('Iridium')
  await action(page, 'Show on atlas').click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '1')
  const snapshot = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    const idx = a.s.members.matches[0]
    return {
      id: a.s.entries[idx].id,
      rgba: [...a.s.members.rgba.slice(idx * 4, idx * 4 + 4)],
      spec: a.scene(),
    }
  })
  expect(snapshot.id).toEqual('900004')
  expect(snapshot.rgba).toEqual([255, 64, 75, 255])
  expect(snapshot.spec.filters.associations).toEqual([{ by: 'company', id: 'iridium' }])
  await page.goto(`/?lab=1&replay=1${encodeScene(snapshot.spec)}`)
  await ready(page, 'public')
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '1')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.filters)).toEqual(snapshot.spec.filters)
  await page.evaluate((spec) => {
    const a = window.__leoToGeo.atlas
    a.home()
    a.restore(spec)
  }, snapshot.spec)
  await button(page, 'Catalog').click()
  await page.locator('button.object-row').first().click()
  await expect(page.locator('.origin-facts')).toContainText('From Iridium 33')
  await page.locator('.origin-facts summary').click()
  await expect(page.locator('.origin-facts')).toContainText('2009 collision')
  await expect(page.locator('.origin-facts a').first()).toHaveAttribute('href', /^https:\/\//)
  await page.locator('.origin-facts button').filter({ hasText: 'Mission association' }).click()
  await expect(desk(page).locator('.detail-heading h2')).toHaveText('Iridium')
  await action(page, 'Browse objects').click()
  await desk(page).locator('.roster-rows button').first().click()
  await expect(page.locator('[data-object="900004"]')).toBeVisible()
})

test('globe rankings carry an unapplied altitude window into the selected group', async ({ page }) => {
  await open(page)
  await pause(page)
  await button(page, 'Altitude').click()
  await page.getByLabel('Minimum altitude in km').fill('500')
  await page.getByLabel('Maximum altitude in km').fill('600')
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.preview)).toEqual([500, 600])
  await enter(page, 'Rankings')
  await desk(page).getByLabel('Ranking scope').selectOption('globe')
  await expect(desk(page).locator('.rank-foot')).toContainText('Altitude preview')
  const total = Number(
    (await desk(page).locator('.rank-result strong').first().innerText()).replaceAll(',', ''),
  )
  expect(total).toBeGreaterThan(1)
  await action(page, 'Show on atlas').click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', String(total))
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.filters.altitude)).toEqual([500, 600])
})

test('a roster selection keeps the chosen preview instead of disappearing at the previous bounds', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    a.filter({ ...a.s.filters, altitude: [500, 600] })
  })
  await settle(page)
  await button(page, 'Altitude').click()
  await page.getByLabel('Maximum altitude in km').fill('900')
  await page.getByLabel('Minimum altitude in km').fill('800')
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.preview)).toEqual([800, 900])
  await enter(page, 'Rankings')
  await desk(page).getByLabel('Ranking scope').selectOption('globe')
  await action(page, 'Browse objects').click()
  await desk(page).locator('.roster-rows button').first().click()
  await expect(page.locator('[data-object]')).toBeVisible()
  await settle(page)
  const result = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    return [a.s.filters.altitude, a.s.members.mask[a.selectedIndex], a.s.selected?.id]
  })
  expect(result).toEqual([[800, 900], 2, expect.any(String)])
})

test('a saved organization search does not silently expand on a different source', async ({ page }) => {
  await loadKnown(page)
  await enter(page, 'Rankings')
  await action(page, 'Companies').click()
  await action(page, 'Show on atlas').click()
  await button(page, 'Filters').click()
  await page.getByPlaceholder('Search name', { exact: true }).fill('One space company')
  await button(page, 'Save filters').click()
  await page.keyboard.press('Escape')
  await historical(page)
  await button(page, 'Profile · Guest').click()
  await button(page, 'One space company').click()
  await expect(page.locator('.toast')).toContainText('unavailable in the current catalog')
  await expect(page.locator('[data-leo-to-geo-panel="profile"]')).toBeVisible()
})

test('study links distinguish inclined GSO from GEO, account for missing rows and split the polar track', async ({
  page,
}) => {
  await open(page)
  await pause(page)
  const example = generated().records.find((r) => {
    const e = { ...r, ...meanOrbit(r) }
    return hasOrbitTag(e, 'GSO') && !hasOrbitTag(e, 'GEO')
  })
  expect(example).toBeDefined()
  await page.evaluate((id) => window.__leoToGeo.atlas.select({ id, reveal: true }), example?.id ?? '')
  await page.locator('.orbit-facts summary').click()
  await button(page, 'Study GSO').click()
  await expect(action(page, 'GSO')).toHaveAttribute('aria-pressed', 'true')
  await action(page, 'Polar').click()
  await action(page, 'Example ground track').click()
  const slider = desk(page).getByRole('slider')
  await slider.evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(el, '250')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(desk(page).locator('.lab-values')).toContainText('Undefined')
  await page.keyboard.press('Escape')
  await historical(page)
  for (const lesson of ['rocket', 'geo']) {
    await page.evaluate((lesson) => window.__leoToGeo.atlas.workspace({ page: 'guide', lesson }), lesson)
    await expect(desk(page).locator('.activity-challenge')).toContainText('Choose a source')
    await page.keyboard.press('Escape')
  }
})

test('study guide links, glossary, answer feedback, bookmarks, and private local progress', async ({
  page,
}) => {
  await open(page)
  await enter(page, 'Field guide')
  await action(page, 'Save lesson').click()
  await desk(page)
    .getByRole('button', { name: /Gravity ends/ })
    .click()
  await expect(desk(page).locator('.quiz-result')).toContainText('Review')
  await action(page, 'Try again').click()
  await desk(page)
    .getByRole('button', { name: /Both fall/ })
    .click()
  await expect(desk(page).locator('.quiz-result')).toContainText('Correct')
  await action(page, 'Glossary').click()
  await desk(page).getByLabel('Search field guide').fill('SSO')
  await desk(page).locator('.vocabulary summary').first().click()
  await expect(desk(page).locator('.vocabulary')).toContainText(/Sun-synchronous/i)
  await action(page, 'Read lesson').first().click()
  await expect(desk(page).locator('h1')).toContainText('SSO')
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('leo-to-geo.study.1') ?? '{}'),
  )
  expect(stored).toEqual({ current: 'sso', saved: ['orbit'], answers: { orbit: 1 } })
  expect(page.url()).not.toContain('sso')
  await page.reload()
  await ready(page, 'demo')
  await enter(page, 'Field guide')
  await expect(desk(page).locator('h1')).toContainText('SSO')
  await expect(desk(page).locator('.guide-practice')).toContainText('1 of 24 correct')
  await action(page, 'Saved').click()
  await desk(page).locator('.lesson-index').first().click()
  await expect(desk(page).locator('h1')).toContainText('How to fall')
  await action(page, 'Glossary').click()
  await desk(page)
    .getByRole('button', { name: /Practice .*flashcards/ })
    .click()
  await desk(page).locator('.flashcard').click()
  await expect(desk(page).locator('.flashcard')).toContainText('Hide definition')
  await action(page, 'Review later').click()
  await action(page, 'Review 1 flagged').click()
  await expect(desk(page).locator('.review-heading')).toContainText('1 / 1')
  await desk(page).locator('.flash-links').getByText('Practice questions').click()
  await expect(desk(page).locator('.study-review')).toContainText('Question 1 / 23')
  await action(page, 'Reset practice').click()
  await action(page, 'Clear answers').click()
  await expect(desk(page).locator('.guide-practice')).toContainText('0 of 24 correct')
})

test('shared scenes retain the original and deep orbit editions of the offline demo', async ({
  page,
}) => {
  await open(page)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toEqual(DEMO_ID)
  await page.evaluate((id) => {
    const a = window.__leoToGeo.atlas
    a.restore({ ...a.scene(), snapshot: id, selection: '900000003' })
  }, ORBITS_DEMO_ID)
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.selected?.id)).toBe('900000003')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id)).toEqual(ORBITS_DEMO_ID)
  await page.evaluate((id) => {
    const a = window.__leoToGeo.atlas
    a.restore({ ...a.scene(), snapshot: id, selection: '900000024' })
  }, ORIGINAL_DEMO_ID)
  await expect
    .poll(() => page.evaluate(() => window.__leoToGeo.atlas.s.manifest?.id))
    .toEqual(ORIGINAL_DEMO_ID)
  const old = generated(25, false, true, ORIGINAL_DEMO_ID).records[24]
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.entries[24].omm)).toEqual(old.omm)
  expect(old.omm.INCLINATION).toEqual(1.2)
})

test.describe('phone study and rankings', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true })
  test('counts a single rocket body and distinguishes one fragment from several', async ({ page }) => {
    await loadKnown(page, true)
    await enter(page, 'Rankings')
    const row = desk(page).locator('.rank-result')
    const detail = desk(page).locator('.detail-heading p')
    await action(page, 'Rockets 1').tap()
    await row.first().tap()
    await expect(detail).toContainText('1 rocket body ·')
    await action(page, 'All countries').tap()
    await action(page, 'Debris 5').tap()
    await action(page, 'Parents').tap()
    await row.filter({ hasText: 'Fengyun 1C' }).tap()
    await expect(detail).toContainText('2 debris objects ·')
    await action(page, 'All parents').tap()
    await row.filter({ hasText: 'Cosmos 2251' }).tap()
    await expect(detail).toContainText('1 debris object ·')
  })

  test('opens interactive diagrams and turns a ranking into a real selection', async ({ page }) => {
    await loadKnown(page)
    await enter(page, 'Field guide')
    const menu = desk(page).locator('.guide-bar')
    await menu.getByText('Lessons').tap()
    await action(page, 'Satellite missions').tap()
    await action(page, 'Inside a satellite').tap()
    await desk(page)
      .getByRole('button', { name: /6\. Camera payload/ })
      .tap()
    await expect(desk(page).locator('.guide-anatomy')).toContainText('Camera payload')
    await menu.getByText('Lessons').tap()
    await desk(page).locator('.lesson-index').filter({ hasText: 'Will I see' }).tap()
    const angle = desk(page).getByRole('slider', { name: /Observer elevation/ })
    await angle.press('End')
    await expect(angle).toBeFocused()
    await expect(desk(page).locator('.guide-link')).toContainText('2.35 ms')
    await menu.getByText('Lessons').tap()
    await action(page, 'Launch & flight').tap()
    await action(page, 'From liftoff to orbit').tap()
    await desk(page)
      .getByRole('button', { name: /6\. Engine nozzle/ })
      .tap()
    await expect(desk(page).locator('.guide-anatomy')).toContainText('Engine nozzle')
    await action(page, 'Rankings').tap()
    await expect(action(page, 'Rockets 1')).toBeVisible()
    await action(page, 'Companies').tap()
    await desk(page).locator('.rank-result').first().tap()
    await action(page, 'Browse objects').tap()
    await desk(page).getByLabel('Find an object').fill('4321')
    await desk(page).locator('.roster-rows button').first().tap()
    await expect(page.locator('[data-object]')).toContainText('STARLINK-4321')
    await expect(page.locator('.origin-facts')).toContainText('SpaceX')
    const positions = await page.evaluate(() => ({
      bottom: document.querySelector('.ap-follow')?.getBoundingClientRect().bottom,
      deck: document.querySelector('.ap-deck')?.getBoundingClientRect().top,
    }))
    expect(positions.bottom).toBeLessThanOrEqual(positions.deck ?? 0)
  })
})

test('phone ranking panels return keyboard focus to their own opener', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await loadKnown(page)
  await enter(page, 'Rankings')
  const row = desk(page).locator('.rank-result').nth(1)
  await row.press('Enter')
  const back = action(page, 'All countries')
  await expect(back).toBeFocused()
  const browse = action(page, 'Browse objects')
  await browse.press('Enter')
  await expect(action(page, 'Group overview')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(browse).toBeFocused()
  await back.press('Enter')
  await expect(row).toBeFocused()
  for (const opener of [
    action(page, 'How rankings work'),
    desk(page).locator('.rank-coverage button'),
  ]) {
    await opener.press('Enter')
    await expect(action(page, 'Back to rankings')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(opener).toBeFocused()
  }
})

test('large text and narrow workspaces keep counts, labels and lessons readable', async ({ page }) => {
  await loadKnown(page, true)
  await enter(page, 'Rankings')
  await desk(page).locator('.rank-types').waitFor()
  async function checkWidths() {
    await page.evaluate(() => document.fonts.ready)
    const clipped = await desk(page).evaluate((root) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          '.work-header,.work-header nav,.rank-tabs,.rank-types,.rank-types button,.rank-labels,.rank-rows,.ranking-root,.detail-breakdown,.guide-main,.guide-bar,.lab-toolbar,.lab-bands button',
        ),
      ]
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
        .map((el) => [el.className, el.scrollWidth - el.clientWidth]),
    )
    expect(clipped).toEqual([])
  }
  for (const [width, height, scale] of [
    [320, 650, 100],
    [390, 844, 100],
    [480, 824, 100],
    [720, 450, 100],
    [910, 720, 100],
    [1024, 768, 100],
    [1240, 750, 100],
    [1000, 800, 200],
    [390, 844, 200],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(
      (p) => document.documentElement.style.setProperty('font-size', `${p}%`, 'important'),
      scale,
    )
    await checkWidths()
    await action(page, 'Debris 5').click()
    await action(page, 'Parents').click()
    await checkWidths()
    await action(page, 'All objects 11').click()
  }
  await action(page, 'Field guide').click()
  await desk(page).locator('.orbit-lab').waitFor()
  await checkWidths()
  await action(page, 'Polar').click()
  const views = await desk(page).locator('.lab-views').boundingBox()
  const scene = await desk(page).locator('.lab-scene').boundingBox()
  expect(views && scene && views.y + views.height <= scene.y + 1).toBe(true)
})

test('keyboard and WCAG inspection across desktop and mobile workspaces', async ({ page }) => {
  test.setTimeout(90000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await loadKnown(page)
  async function scan(name: string) {
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect
      .soft(
        audit.violations.map((v) => ({
          rule: v.id,
          targets: v.nodes.map((n) => [n.target, n.failureSummary]),
        })),
        name,
      )
      .toEqual([])
  }
  await enter(page, 'Field guide')
  await desk(page).locator('.orbit-lab').waitFor()
  await scan('Guide')
  await action(page, 'Acronyms').click()
  await scan('Acronyms')
  await action(page, 'Study 41 cards').click()
  await action(page, 'Show answer').click()
  await scan('Acronym answer')
  await page.keyboard.press('Control+k')
  await expect(desk(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(desk(page)).toHaveCount(0)
  await enter(page, 'Rankings')
  await desk(page).locator('.rank-result').first().waitFor()
  await scan('Rankings')
  await page.setViewportSize({ width: 360, height: 800 })
  await desk(page).locator('.rank-result').first().click()
  await scan('Phone ranking detail')
  await action(page, 'Field guide').click()
  await desk(page).locator('.guide-bar').waitFor()
  await scan('Phone guide')
  await desk(page).locator('.guide-bar button').first().click()
  await expect(desk(page).locator('.guide-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(desk(page)).toBeVisible()
  await expect(desk(page).locator('.guide-menu')).not.toBeVisible()
})

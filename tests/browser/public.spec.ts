import type { Page } from '@playwright/test'
import { StagedCatalog } from '../../server/providers/data'
import { parseBulk } from '../../server/providers/expanded'
import { DAY } from '../../src/core/policy'
import { button, expect, pause, ready, records, test, wall } from './model'

type Scenario = 'default' | 'fragment' | 'legacy' | 'stage' | 'batches'
const oldEpoch = wall - 30 * DAY

// Synthetic GP and metadata. The duplicate ISS has newer CelesTrak elements.
// SATCAT retires a recent GP for 950008 and supplies two additional identities.
async function loadExpanded(page: Page, scenario: Scenario = 'default') {
  const rows = [
    ['25544', 'ISS (ZARYA)', '1998-067A', 'PAY', '+', 'ISS', '1998-11-20', '', 'EA', 'ORB'],
    ['950001', 'DORMANT DEMO', '2023-012A', 'PAY', '-', 'US', '2023-02-01', '', 'EA', 'ORB'],
    ['950002', 'DEMO R/B', '2023-012B', 'R/B', '', 'US', '2023-02-01', '', 'EA', 'ORB'],
    ['950003', 'DEMO DEB', '2023-012C', 'DEB', '', 'US', '2023-02-01', '', 'EA', 'ORB'],
    ['950004', 'UNKNOWN STATUS', '2024-020A', 'PAY', '?', 'PRC', '2024-02-12', '', 'EA', 'ORB'],
    ['950005', 'STANDBY DEMO', '2022-023A', 'PAY', 'B', 'ESA', '2022-03-04', '', 'EA', 'ORB'],
    ['950006', 'UNIDENTIFIED', '', 'UNK', '', '', '', '', 'EA', 'ORB'],
    ['950007', 'UNPLACED DEMO', '2024-020B', 'PAY', '-', 'PRC', '2024-02-12', '', 'EA', 'ORB'],
    ['950008', 'RETURNED DEMO', '2020-025A', 'PAY', 'D', 'FR', '2020-05-07', '2026-07-11', 'EA', 'ORB'],
    ['950009', 'LUNAR DEMO', '2024-055A', 'PAY', '+', 'US', '2024-03-17', '', 'MO', 'ORB'],
  ]
  if (scenario === 'stage') {
    // Real catalog identities with synthetic test orbits. One named parent and its fragment.
    rows[2] = ['54236', 'CZ-6A R/B', '2022-151B', 'R/B', '', 'PRC', '2022-11-11', '', 'EA', 'ORB']
    rows[3] = ['54262', 'CZ-6A DEB', '2022-151D', 'DEB', '', 'PRC', '2022-11-11', '', 'EA', 'ORB']
  }
  if (scenario === 'legacy') {
    rows[4] = ['20479', 'ORIZURU (DEBUT)', '1990-013B', 'PAY', '', 'JPN', '1990-02-07', '', 'EA', 'ORB']
    rows[6][1] = 'TBA - TO BE ASSIGNED'
  }
  if (scenario === 'fragment') {
    rows[7] = [
      '950007',
      'FENGYUN 1C DEB',
      '1999-025ZY',
      'DEB',
      '',
      'PRC',
      '1999-05-10',
      '',
      'EA',
      'ORB',
      'NEA',
    ]
  }
  const catalog = new StagedCatalog(true)
  const station = records[0].omm
  catalog.add(
    'gp',
    'active',
    [Object.keys(station).join(','), Object.values(station).join(',')].join('\n'),
    wall,
    1,
  )
  const bulk = rows
    .filter(([id]) => id !== '950007' && id !== '950009')
    .map(([id, name, designator, category], i) => ({
      ...Object.fromEntries(
        Object.entries(records[i].omm).map(([key, value]) => [key.toLowerCase(), value]),
      ),
      satcat_id: id,
      object_id: designator,
      object_name: name,
      object_type: category,
      epoch: new Date(id === '950005' ? oldEpoch : wall - 2 * DAY).toISOString(),
    }))
  catalog.mergeBulk(
    parseBulk(
      Buffer.from(
        JSON.stringify({
          dataset: 'objects',
          key: 'satcat_id',
          count: bulk.length,
          run_id: 'run_2026-07-12T1436Z',
          generated_at: new Date(wall).toISOString(),
          records: bulk,
        }),
      ),
      bulk.length,
    ),
    wall,
  )
  // Three catalog-only identities plus 1,022 more cross a worker message boundary.
  const extra = scenario === 'batches' ? 1022 : 0
  for (let i = 0; i < extra; i++) {
    rows.push([String(960000 + i), `LISTED ${i}`, '', 'DEB', '', 'US', '', '', 'EA', 'ORB'])
  }
  catalog.fullCatalog(
    [
      'NORAD_CAT_ID,OBJECT_NAME,OBJECT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,DECAY_DATE,ORBIT_CENTER,ORBIT_TYPE,DATA_STATUS_CODE',
      ...rows.map((row) => (row.length === 10 ? `${row.join(',')},` : row.join(','))),
    ].join('\n'),
    wall,
    rows.length,
  )
  const { manifest, bytes } = await catalog.encode(wall)
  expect(manifest).toMatchObject({
    valid: 7,
    rejected: 0,
    catalog: { satcatRows: rows.length, merged: 1, retired: 1, unplaced: 1 + extra, decayed: 1, other: 1 },
  })
  await page.clock.setFixedTime(wall)
  await page.route('**/api/manifest', (route) =>
    route.fulfill({ json: { manifest, status: 'Fixture', refreshing: false } }),
  )
  await page.route('**/api/snapshots/*', (route) =>
    route.request().url().endsWith(manifest.id)
      ? route.fulfill({ body: bytes, contentType: 'application/json' })
      : route.fulfill({ status: 404 }),
  )
  await page.goto('/?lab=1')
  await ready(page, 'public')
  await pause(page)
  return bytes
}

test('directory preserves order across a worker batch boundary and an offline reload', async ({
  page,
}) => {
  const bytes = await loadExpanded(page, 'batches')
  const expected = JSON.parse(bytes.toString('utf8')).directory as { id: string }[]
  expect(expected).toHaveLength(1025)
  const ids = expected.map((row) => row.id)
  expect(new Set(ids).size).toBe(ids.length)
  const read = () => page.evaluate(() => window.__leoToGeo.atlas.s.directory.map((row) => row.id))
  expect(await read()).toEqual(ids)

  await page.unrouteAll()
  await page.route('**/api/manifest', (r) => r.fulfill({ json: { manifest: null, status: 'Offline' } }))
  let snapshots = 0
  await page.route('**/api/snapshots/*', (r) => {
    snapshots++
    return r.fulfill({ status: 404 })
  })
  await page.reload()
  await ready(page, 'public')
  expect(await read()).toEqual(ids)
  expect(snapshots).toBe(0)
})

async function openDirectory(page: Page, scenario: Scenario = 'default') {
  await loadExpanded(page, scenario)
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '6')
  await page.locator('.ap-sections').getByRole('button', { name: 'Rankings', exact: true }).click()
  const dialog = page.locator('dialog.workspace')
  await dialog
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Directory' })
    .click()
  await expect(dialog.getByRole('heading', { name: 'Object directory' })).toBeVisible()
  return dialog
}

test('directory searches all identities without offering positions for catalog-only records', async ({
  page,
}) => {
  const dialog = await openDirectory(page)
  const results = dialog.getByRole('list', { name: 'Directory results' })
  const rows = results.getByRole('listitem')
  const search = dialog.getByRole('searchbox')
  await expect(dialog.getByRole('button', { name: /^Earth orbit/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(dialog.locator('.dir-scopes strong')).toHaveText(['8', '7', '1', '1', '1', '10'])
  await expect(rows).toHaveCount(8)
  await expect(results.getByRole('button', { name: /^Inspect / })).toHaveCount(7)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.entries.map((e) => e.id).sort())).toEqual([
    '25544',
    '950001',
    '950002',
    '950003',
    '950004',
    '950005',
    '950006',
  ])
  await search.fill('1998-067a')
  await expect(rows).toHaveCount(1)
  await rows.getByRole('button', { name: /^ISS/ }).click()
  await expect(rows).toContainText('CelesTrak GP')
  await expect(rows).toContainText('2026-07-12 14:36:00 UTC')
  await search.fill('#0950007')
  await rows.getByRole('button', { name: /^UNPLACED DEMO/ }).click()
  await expect(rows).toContainText('No usable orbital elements')
  await expect(rows).toContainText('China')
  await expect(results.getByRole('button', { name: /^Inspect / })).toHaveCount(0)
  await search.fill('returned demo')
  await rows.getByRole('button', { name: /^RETURNED DEMO/ }).click()
  await expect(rows.locator('.dir-facts')).toContainText('2026-07-11')
  await expect(results.getByRole('button', { name: /^Inspect / })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Clear directory search' }).click()
  await page.setViewportSize({ width: 360, height: 800 })
  await dialog.getByRole('button', { name: /^Other\s*1$/ }).click()
  await expect(rows).toHaveCount(1)
  await rows.getByRole('button', { name: /^LUNAR DEMO/ }).click()
  await expect(rows.locator('.dir-facts').getByText('MO', { exact: true })).toBeVisible()
  await expect(results.getByRole('button', { name: /^Inspect / })).toHaveCount(0)
  await expect
    .poll(() => dialog.locator('.directory').evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
})

test('an unplaced fragment retains its origin, catalog status and references on a phone', async ({
  page,
}) => {
  const dialog = await openDirectory(page, 'fragment')
  await page.setViewportSize({ width: 360, height: 800 })
  await dialog.getByRole('button', { name: /^Unplaced/ }).click()
  await dialog.getByRole('button', { name: /^FENGYUN 1C DEB/ }).click()
  const details = dialog.locator('.dir-facts')
  await expect(details).toContainText('Fengyun 1C · NORAD 25730')
  await expect(details).toContainText('No elements available (NEA)')
  await details.locator('summary').click()
  await expect(details).toContainText('11 January 2007')
  await expect(details.getByRole('link', { name: /NASA/ })).toHaveAttribute(
    'href',
    /^https:\/\/orbitaldebris\.jsc\.nasa\.gov\//,
  )
  await expect(dialog.locator('.dir-inspect')).toHaveCount(0)
  expect(await details.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

test('a cataloged fragment links back to the exact rocket stage through directory, atlas, rankings and study', async ({
  page,
}) => {
  const dialog = await openDirectory(page, 'stage')
  await dialog.getByRole('button', { name: /^CZ-6A DEB/ }).click()
  await expect(dialog.locator('.dir-facts')).toContainText('Parent rocket stage')
  await expect(dialog.locator('.dir-facts')).toContainText('CZ-6A Y2 Stage 2 · NORAD 54236')
  await dialog.getByRole('button', { name: /^Inspect CZ-6A DEB/ }).click()
  await page.locator('.origin-facts summary').click()
  await expect(page.locator('.origin-facts')).toContainText('GCAT')
  await page.locator('.origin-row').filter({ hasText: 'Parent rocket stage' }).click()
  const rows = dialog.locator('.rank-result')
  await expect(rows).toHaveCount(1)
  await expect(rows.getByAltText('Rocket stage')).toBeVisible()
  await expect(dialog.locator('.fragment-event')).toContainText('Parent rocket stage · NORAD 54236')
  await dialog.getByRole('button', { name: 'Study space debris', exact: true }).click()
  await expect(dialog.locator('.catalog-case')).toContainText('Parent rocket stage')
  await dialog.getByRole('button', { name: 'Compare parent stages', exact: true }).click()
  await expect(dialog.locator('.detail-heading h2')).toHaveText('CZ-6A Y2 Stage 2')
})
test('mission history is distinct from the reported status and provisional IDs cannot be bookmarked', async ({
  page,
}) => {
  const dialog = await openDirectory(page, 'legacy')
  await dialog.getByLabel('Payload activity').selectOption('silent')
  await expect(dialog.locator('.dir-note')).toContainText('SATCAT supplies no status code')
  await expect(dialog.locator('.dir-object strong')).toHaveText(['ORIZURU (DEBUT)'])
  await dialog.locator('.dir-record').click()
  await expect(dialog.locator('.mission-history')).toContainText('End of contact · 1990-02-17')
  await expect(dialog.locator('.dir-facts')).toContainText('Status unavailable')
  await dialog.locator('.dir-inspect').click()
  await expect(page.locator('.status-mark')).toHaveText('Status unknown')
  await page.locator('.origin-facts summary').click()
  await expect(page.locator('.mission-history')).toContainText('J. McDowell')
  const field = page.getByRole('combobox', { name: 'Search name or NORAD ID' })
  await field.fill('950006')
  await page.getByRole('option', { name: /TBA - TO BE ASSIGNED.*Provisional 950006/ }).click()
  await expect(page.locator('.ap-identifiers')).toContainText('Provisional 950006')
  await expect(page.locator('.origin-facts summary')).toContainText('Provisional track')
  await button(page, 'Add to watchlist').click()
  await expect(page.locator('.toast')).toContainText('provisional ID can be reassigned')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.prefs.watch)).not.toContain('950006')
  expect(await page.evaluate(() => window.__leoToGeo.atlas.scene().selection)).toBe('950006')
})

test('directory filters by SATCAT activity independently of GP, source and object type', async ({
  page,
}) => {
  const dialog = await openDirectory(page)
  const activity = dialog.getByLabel('Payload activity')
  const category = dialog.getByLabel('Object type')
  const names = dialog.locator('.dir-object strong')
  await activity.selectOption('active')
  await expect(names).toHaveText(['ISS (ZARYA)', 'STANDBY DEMO'])
  await activity.selectOption('unknown')
  await expect(names).toHaveText(['UNKNOWN STATUS'])
  await category.selectOption('Rocket body')
  await expect(activity).toHaveValue('')
  await expect(names).toHaveText(['DEMO R/B'])
  await category.selectOption('Debris')
  await expect(names).toHaveText(['DEMO DEB'])
  await activity.selectOption('inactive')
  await expect(category).toHaveValue('Payload')
  await expect(names).toHaveText(['DORMANT DEMO', 'UNPLACED DEMO'])
  await dialog.getByLabel('Sort directory').selectOption('descending')
  await expect(names).toHaveText(['UNPLACED DEMO', 'DORMANT DEMO'])
  await dialog.getByLabel('Catalog source').selectOption('US')
  await expect(names).toHaveText(['DORMANT DEMO'])
  await dialog.getByRole('button', { name: /^DORMANT DEMO/ }).click()
  await expect(dialog.locator('.dir-facts')).toContainText('Nonoperational')
  await expect(dialog.locator('.dir-facts')).toContainText('Space-Track via SatTrack')
  await button(page, 'Inspect DORMANT DEMO · NORAD 950001').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-object="950001"]')).toHaveText('DORMANT DEMO')
  await expect.poll(() => page.evaluate(() => Boolean(window.__leoToGeo.atlas.sample))).toBe(true)
})

test('phone rankings distinguish the expired track from the catalog-only payload and open the matching directory', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await loadExpanded(page)
  await page.locator('.ap-sections').getByRole('button', { name: 'Rankings', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^Payloads/ }).click()
  const available = dialog.getByRole('region', { name: 'Orbit availability' })
  await expect(available).toContainText('3 modeled')
  await expect(available).toContainText('1 outside ±14 d')
  await dialog
    .getByRole('group', { name: 'Rank by payload status' })
    .getByRole('button', { name: /^Inactive/ })
    .click()
  await expect(available).toContainText('1 modeled')
  await expect(available).not.toContainText('outside')
  await available.getByRole('button', { name: '+1 unplaced' }).click()
  await expect(dialog.getByRole('heading', { name: 'Object directory' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Unplaced/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByLabel('Object type')).toHaveValue('Payload')
  await expect(dialog.getByLabel('Payload activity')).toHaveValue('inactive')
  await expect(dialog.locator('.dir-object strong')).toHaveText(['UNPLACED DEMO'])
  await expect(dialog.locator('.dir-inspect')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(dialog.locator('.dir-object strong')).toHaveCount(8)
})

test('tracked archive stays inspectable when its epoch falls outside the globe window', async ({
  page,
}) => {
  const dialog = await openDirectory(page)
  await dialog.getByRole('button', { name: /^Tracked/ }).click()
  await expect(dialog.getByRole('listitem')).toHaveCount(7)
  await expect(dialog.getByRole('button', { name: /^STANDBY DEMO/ })).toContainText('±14 d limit')
  await button(page, 'Inspect STANDBY DEMO · NORAD 950005').click()
  await expect(page.locator('[data-object="950005"]')).toBeVisible()
  await expect(page.locator('.ap-unavailable')).toBeVisible()
  expect(await page.evaluate(() => window.__leoToGeo.atlas.sample)).toBeNull()
  await button(page, 'Go to element epoch').click()
  await expect.poll(() => page.evaluate(() => window.__leoToGeo.atlas.sample?.t)).toBe(oldEpoch)
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '1')
})

test('ranking a payload status filters the atlas, keeps unknowns separate and exposes element origin', async ({
  page,
}) => {
  await loadExpanded(page)
  await page.locator('.ap-sections').getByRole('button', { name: 'Rankings', exact: true }).click()
  const dialog = page.locator('dialog.workspace')
  await dialog.getByRole('button', { name: /^Payloads\s*4$/ }).click()
  const status = dialog.getByRole('group', { name: 'Rank by payload status' })
  await expect(status.getByRole('button', { name: /^Active\s*2$/ })).toBeVisible()
  await expect(status.getByRole('button', { name: /^Unknown\s*1$/ })).toBeVisible()
  await status.getByRole('button', { name: /^Unknown/ }).click()
  await expect(dialog.locator('.detail-heading')).toContainText('1 payload with unknown status')
  await expect(
    dialog.getByRole('button', { name: 'View payloads with unknown status on atlas' }),
  ).toBeVisible()
  await status.getByRole('button', { name: /^Inactive\s*1$/ }).click()
  await expect(dialog.locator('.detail-heading')).toContainText('1 inactive payload')
  await dialog.getByRole('button', { name: 'View inactive payloads on atlas' }).click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', '1')
  const foreground = () =>
    page.evaluate(() => {
      const { members, entries } = window.__leoToGeo.atlas.s
      return members.matches.map((i) => entries[i].id)
    })
  expect(await foreground()).toEqual(['950001'])
  await expect(page.locator('.group-focus')).toContainText('Inactive payloads')
  await page.getByRole('combobox', { name: 'Search name or NORAD ID' }).fill('950001')
  await page.getByRole('option', { name: /DORMANT DEMO/ }).click()
  await expect(page.locator('.status-mark')).toHaveText('Inactive')
  await page.locator('.origin-facts > summary').click()
  await expect(page.locator('.origin-facts')).toContainText('Nonoperational')
  await page.locator('.ap-more > summary').click()
  await expect(page.locator('.ap-more')).toContainText('Space-Track via SatTrack')
})

test('the search box hands off a missing orbit to the full catalog and history', async ({ page }) => {
  await loadExpanded(page)
  const field = page.getByRole('combobox', { name: 'Search name or NORAD ID' })
  await field.fill('950008')
  await field.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Object directory' })
  await expect(dialog.locator('.dir-object strong')).toHaveText('RETURNED DEMO')
  await dialog.getByRole('button', { name: 'Back to atlas' }).click()
  await page.locator('.source-block button.source').click()
  await expect(page.locator('.coverage-totals')).toContainText('Modeled at selected UTC6')
  await expect(page.locator('.coverage-totals')).toContainText('Outside ±14 days1')
  await expect(page.locator('.coverage-totals')).toContainText('Earth orbit without elements1')
  await expect(page.locator('.stack')).toContainText('USSPACECOM')
})

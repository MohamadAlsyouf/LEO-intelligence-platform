import { generated } from '../../src/core/generate'
import { count } from '../../src/core/policy'
import { meanOrbit } from '../../src/physics'
import { hasOrbitTag } from '../../src/physics/regimes'
import { categories } from '../../src/shared'
import { button, expect, open, pause, ready, test } from './model'

const catalog = generated().records.map((row) => ({ ...row, ...meanOrbit(row) }))

test('a conflicting local record keeps its own name and type instead of a station label', async ({
  page,
}) => {
  await open(page, false, '&graphics=map')
  const data = {
    ...catalog[0].omm,
    NORAD_CAT_ID: '48274',
    OBJECT_NAME: 'TEST FRAGMENT',
    OBJECT_TYPE: 'DEBRIS',
  }
  await page.setInputFiles('#local-gp', {
    name: 'fragment.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([data])),
  })
  await ready(page, 'import')
  await expect(button(page, 'Find Tiangong')).toBeHidden()
  await button(page, 'Directory').click()
  const search = page.getByRole('searchbox', { name: /Search directory/ })
  await search.fill('Tiangong')
  await expect(page.getByRole('heading', { name: 'No matching objects' })).toBeVisible()
  await search.fill('48274')
  await page.getByRole('button', { name: /^Inspect TEST FRAGMENT/ }).click()
  await expect(page.locator('[data-object]')).toHaveText('TEST FRAGMENT')
  await expect(page.locator('.target-art')).toHaveAttribute('data-kind', 'debris')
  await expect(page.locator('.target-label strong')).toHaveText('TEST FRAGMENT')
})

test('short windows keep both stations and the orbit menu in reach', async ({ page }) => {
  await open(page, false, '&graphics=map')
  const station = button(page, 'Find Tiangong')
  const orbits = page.locator('.scope-button')
  for (const [width, height] of [
    [1024, 658],
    [800, 360],
    [568, 320],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(station).toBeInViewport({ ratio: 0.99 })
    await expect(orbits).toBeInViewport({ ratio: 0.99 })
    await station.click({ trial: true })
    await orbits.click({ trial: true })
    const tray = await page.locator('.mobile-tray').boundingBox()
    const target = await station.boundingBox()
    if (tray && target) expect(tray.y).toBeGreaterThan(target.y + target.height)
  }
  await orbits.click()
  const menu = page.getByRole('group', { name: 'Choose orbit' })
  await menu.getByRole('button', { name: /^MEO/ }).click()
  await expect(orbits).toContainText('MEO')
  await expect(menu).toBeHidden()
  await expect(station).toBeHidden()
})

test('Directory opens directly from the demo atlas on desktop and phone', async ({ page }) => {
  await open(page)
  const directory = page.locator('.ap-sections').getByRole('button', { name: 'Directory' })
  const dialog = page.getByRole('dialog', { name: 'Object directory' })
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(directory).toBeInViewport()
    await directory.click()
    await expect(dialog.getByRole('heading', { name: 'Object directory' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Directory', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await dialog.getByRole('searchbox').fill('Tianhe')
    await expect(dialog.getByRole('listitem')).toHaveCount(1)
    await expect(dialog.getByRole('button', { name: /^Inspect .*48274$/ })).toBeVisible()
    await dialog.getByRole('button', { name: 'Back to atlas' }).click()
  }
  await button(page, 'Find Tiangong').click()
  await expect(page.locator('[data-object]')).toHaveAttribute('data-object', '48274')
})

test('station shortcuts respect the legend and its counts survive toggling a type', async ({ page }) => {
  await open(page)
  await pause(page)
  const leo = catalog.filter((row) => hasOrbitTag(row, 'LEO'))
  const totals = categories.map((category) =>
    count(leo.filter((row) => row.category === category).length),
  )
  const legend = page.getByRole('group', { name: 'Toggle object types' })
  const payload = legend.getByRole('button', { name: 'Payload' })
  const stations = page.getByRole('group', { name: 'Space stations' })
  for (const [name, id] of [
    ['ISS', '25544'],
    ['Tiangong', '48274'],
  ]) {
    await stations.getByRole('button', { name: `Find ${name}` }).click()
    await expect(page.locator('[data-object]')).toHaveAttribute('data-object', id)
    await page.keyboard.press('Escape')
  }
  await expect(legend.locator('small')).toHaveText(totals)
  await payload.click()
  const remaining = leo.filter((row) => row.category !== 'Payload').length
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', String(remaining))
  await expect(payload).toHaveAttribute('aria-pressed', 'false')
  await expect(legend.locator('small')).toHaveText(totals)
  await expect(stations).toBeHidden()
  await button(page, 'Filters').click()
  await expect(page.getByRole('checkbox', { name: /^Payload/ })).toBeChecked({ checked: false })
  await page.keyboard.press('Escape')
  await button(page, 'Reset').click()
  await expect(page.locator('[data-count]')).toHaveAttribute('data-count', String(leo.length))
  await expect(payload).toHaveAttribute('aria-pressed', 'true')
  await expect(stations.getByRole('button')).toHaveCount(2)
})

test('orbit shortcuts, the full orbit menu and Filters drive the same population', async ({ page }) => {
  await open(page)
  await pause(page)
  const quick = page.getByRole('group', { name: 'Orbit shortcuts' })
  const picker = page.locator('.scope-button')
  const total = page.locator('[data-count]')
  for (const code of ['MEO', 'GSO', 'GEO', 'Polar', 'SSO', 'HEO', 'All', 'LEO'] as const) {
    const expected = code === 'All' ? catalog : catalog.filter((row) => hasOrbitTag(row, code))
    await quick.getByRole('button', { name: code, exact: true }).click()
    await expect(quick.locator('[aria-pressed="true"]')).toHaveText(code)
    await expect(picker).toContainText(code)
    await expect(total).toHaveAttribute('data-count', String(expected.length))
    if (code === 'MEO') await expect(button(page, 'Find ISS')).toBeHidden()
  }
  await picker.click()
  const menu = page.getByRole('group', { name: 'Choose orbit' })
  await expect(menu.getByRole('button', { name: /^LEO/ })).toHaveAttribute('aria-pressed', 'true')
  await menu.getByRole('button', { name: /^Retrograde/ }).click()
  await expect(picker).toContainText('Retrograde')
  await expect(quick.locator('[aria-pressed="true"]')).toHaveCount(0)
  await button(page, 'Filters').click()
  const select = page.getByLabel('Orbit type', { exact: true })
  await expect(select).toHaveValue('Retrograde')
  await select.selectOption('GSO')
  await page.keyboard.press('Escape')
  await expect(quick.locator('[aria-pressed="true"]')).toHaveText('GSO')
  await picker.click()
  await expect(menu.getByRole('button', { name: /^GSO/ })).toHaveAttribute('aria-pressed', 'true')
})

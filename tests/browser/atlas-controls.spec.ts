import { generated } from '../../src/core/generate'
import { meanOrbit } from '../../src/physics'
import { button, expect, open, ready, test } from './model'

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
})

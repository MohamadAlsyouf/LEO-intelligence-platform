import type { Page } from '@playwright/test'
import { expect, open, station, test } from './model'

async function delayModule(page: Page, name: string) {
  const path = `**/assets/${name}-*.js`
  let resume!: () => void
  const hold = new Promise<void>((resolve) => {
    resume = resolve
  })
  let requests = 0
  await page.route(path, async (route) => {
    requests++
    await hold
    await route.continue()
  })
  return {
    requests: () => requests,
    async finish() {
      const response = page.waitForResponse(path)
      resume()
      expect(await (await response).finished()).toBeNull()
      // The globe suspends while the workspace is open. Wait on the
      // browser's DOM updates, independent of the camera and renderer.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      )
    },
    resume,
  }
}

test('the first workspace download is modal and cancellable by keyboard or button', async ({ page }) => {
  await open(page)
  const download = await delayModule(page, 'Workspace')
  const openRankings = page
    .locator('.ap-sections')
    .getByRole('button', { name: 'Rankings', exact: true })
  const waiting = page.getByRole('dialog', { name: 'Opening workspace' })
  const cancel = waiting.getByRole('button', { name: 'Cancel' })
  try {
    await openRankings.focus()
    await page.keyboard.press('Enter')
    await expect.poll(download.requests).toBe(1)
    await expect(cancel).toBeFocused()
    expect(await waiting.evaluate((el) => el.matches(':modal'))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(waiting).toHaveCount(0)
    await expect(openRankings).toBeFocused()
    await page.keyboard.press('Enter')
    await cancel.click()
    await expect(waiting).toHaveCount(0)
    await station(page)
    await download.finish()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    expect(await page.evaluate(() => window.__leoToGeo.atlas.s.workspace)).toBeUndefined()
    await expect(page.locator('[data-object="25544"]')).toBeVisible()
    await openRankings.click()
    await expect(page.locator('dialog.workspace .rank-result').first()).toBeVisible()
    expect(download.requests()).toBe(1)
  } finally {
    download.resume()
  }
})

test('moving focus during a download keeps it on the chosen control', async ({ page }) => {
  await open(page)
  const download = await delayModule(page, 'Rankings')
  const dialog = page.locator('dialog.workspace')
  try {
    await page.locator('.ap-sections').getByRole('button', { name: 'Rankings' }).click()
    await expect.poll(download.requests).toBe(1)
    await dialog.getByRole('button', { name: 'Rankings' }).focus()
    const guide = dialog.getByRole('button', { name: 'Field guide' })
    await guide.focus()
    await download.finish()
    await expect(dialog.locator('.rank-result').first()).toBeVisible()
    await expect(guide).toBeFocused()
  } finally {
    download.resume()
  }
})

test('a delayed Rankings module cannot steal a newer guide selection or keyboard focus', async ({
  page,
}) => {
  await open(page)
  const download = await delayModule(page, 'Rankings')
  const nav = page.locator('.ap-sections')
  await nav.getByRole('button', { name: 'Rankings', exact: true }).click()
  const dialog = page.locator('dialog.workspace')
  const tabs = dialog.getByRole('navigation', { name: 'Workspace' })
  const guide = tabs.getByRole('button', { name: 'Field guide' })
  try {
    await expect.poll(download.requests).toBe(1)
    await expect(dialog.getByRole('status')).toContainText('Opening rankings')
    await guide.click()
    await expect(dialog.locator('.guide-main')).toBeVisible()
    await guide.focus()
    await download.finish()
  } finally {
    download.resume()
  }
  await expect(guide).toBeFocused()
  await expect(dialog.locator('.rank-top')).toHaveCount(0)
  await tabs.getByRole('button', { name: 'Rankings' }).click()
  await expect(dialog.locator('.rank-result').first()).toBeVisible()
  await expect(dialog.locator('.rank-top h1')).toBeFocused()
  expect(download.requests()).toBe(1)
})

test('an unavailable workspace module leaves the atlas usable and reports the problem', async ({
  page,
}) => {
  await open(page)
  await page.route('**/assets/Workspace-*.js', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: 'throw new Error("Unavailable test view")',
    }),
  )
  await page.locator('.ap-sections').getByRole('button', { name: 'Rankings' }).click()
  await expect(page.locator('.toast')).toContainText('This view could not load')
  await expect(page.locator('dialog.workspace')).toHaveCount(0)
  expect(await page.evaluate(() => window.__leoToGeo.atlas.s.workspace)).toBeUndefined()
  await station(page)
  await expect(page.locator('[data-object="25544"]')).toBeVisible()
})

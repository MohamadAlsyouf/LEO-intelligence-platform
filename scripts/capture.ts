import './local'
import { server } from './local'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, type Page } from '@playwright/test'
import sharp from 'sharp'
import type { Manifest } from '../src/shared'

const catalogOnly = process.argv.includes('--catalog')
const service = await server(4198)
const folder = process.env.LEO_TO_GEO_GALLERY || 'docs/gallery'
const publish = folder === 'docs/gallery'
await mkdir(folder, { recursive: true })
const errors: string[] = []
const scenes: unknown[] = []
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const { manifest } = (await (await fetch(`${service.url}/api/manifest`)).json()) as {
  manifest: Manifest | null
}
const epoch = manifest?.generated ?? Date.UTC(2026, 6, 12, 14, 36)
const day = Math.floor(epoch / 86400000) * 86400000
const settled = async (page: Page) => {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await page.waitForFunction(() => {
    const lab = window.__leoToGeo
    return (
      lab?.atlas.pair &&
      !lab.atlas.s.computing &&
      !lab.atlas.reveal &&
      !lab.display.stats().moving &&
      !lab.atlas.s.busy
    )
  })
  await page.waitForTimeout(240)
}
async function open(
  width: number,
  height: number,
  { demo = false, map = false, delay = false, stale = false } = {},
) {
  const phone = width <= 760
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    deviceScaleFactor: phone ? 2 : 1,
    timezoneId: 'UTC',
  })
  page.setDefaultTimeout(12000)
  // Anchor the local capture to the ingest without freezing a playing scene's wall clock.
  await page.addInitScript(
    (wall) => {
      const original = Date.now
      const offset = wall - original()
      Date.now = () => original() + offset
    },
    epoch + (stale ? 8 * 3600_000 : 0),
  )
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  page.on('pageerror', (e) => errors.push(e.message))
  if (demo)
    await page.route('**/api/manifest', (route) =>
      route.fulfill({ json: { manifest: null, status: 'Offline mode' } }),
    )
  if (delay)
    await page.route('**/api/snapshots/*', async (route) => {
      await new Promise((r) => setTimeout(r, 1700))
      await route.continue().catch(() => {})
    })
  await page.goto(`${service.url}/?lab=1${map ? '&graphics=map' : ''}`)
  if (delay && manifest) {
    await page.waitForFunction(() => window.__leoToGeo?.atlas.s.busy.includes('public snapshot'))
    await page.waitForTimeout(580)
    await save(page, 'loading')
  }
  await page.waitForFunction(
    (kind) => window.__leoToGeo?.atlas.s.manifest?.kind === kind,
    manifest && !demo ? 'public' : 'demo',
  )
  await settled(page)
  await page.evaluate(() => document.fonts.ready)
  return page
}
async function save(page: Page, name: string) {
  const shot = await page.screenshot({
    path: publish ? undefined : `${folder}/${name}.png`,
    scale: 'css',
  })
  if (publish) await sharp(shot).webp({ quality: 91 }).toFile(`${folder}/${name}.webp`)
  const rec = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    return {
      at: new Date(a.t).toISOString(),
      wall: new Date(Date.now()).toISOString(),
      snapshot: a.s.manifest?.id,
      count: a.s.members.matches.length,
      selection: a.s.selected?.id,
      workspace: a.s.workspace,
      context: a.s.context,
      camera: a.rig.snapshot,
      view: [innerWidth, innerHeight],
      sheet: a.s.panel,
      dpr: devicePixelRatio,
      point: window.__leoToGeo.display.stats().point,
    }
  })
  scenes.push({ name, ...rec })
  console.log(name, rec.at, rec.count, rec.point)
}
async function motion(page: Page) {
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
  await page.getByRole('option').first().waitFor()
  const images: { input: Buffer; top: number; left: number }[] = []
  const frames = []
  const start = await page.evaluate(() => performance.now())
  await page.keyboard.press('Enter')
  let i = 0
  for (const goal of [0, 105, 221, 350, 505, 760]) {
    const elapsed = await page.evaluate((start) => performance.now() - start, start)
    if (elapsed < goal) await page.waitForTimeout(goal - elapsed)
    const before = await page.evaluate((start) => {
      const { atlas: a, display: d } = window.__leoToGeo
      return {
        ms: performance.now() - start,
        camera: a.rig.snapshot,
        point: d.stats().point,
        moving: d.stats().moving,
      }
    }, start)
    const input = await page.screenshot({ scale: 'css' })
    const end = await page.evaluate((start) => performance.now() - start, start)
    frames.push({ ...before, end })
    images.push({ input, top: Math.floor(i / 2) * 720, left: (i % 2) * 1280 })
    i++
  }
  const sheet = await sharp({
    create: { width: 2560, height: 2160, channels: 3, background: '#05080d' },
  })
    .composite(images)
    .png()
    .toBuffer()
  const resized = sharp(sheet).resize(1440)
  if (publish) await resized.webp({ quality: 92 }).toFile(`${folder}/motion.webp`)
  else await resized.png().toFile(`${folder}/motion.png`)
  scenes.push({ name: 'motion', frames })
  console.log(
    'motion',
    frames.map((f) => Math.round(f.ms)),
  )
}
async function station(page: Page) {
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: /Search name/ }).fill('ISS')
  await page.keyboard.press('Enter')
  await page.locator('[data-leo-to-geo-panel=inspect]').waitFor()
  await settled(page)
}
async function band(page: Page) {
  await page.getByRole('button', { name: 'Altitude', exact: true }).click()
  await page.getByLabel('Minimum altitude in km').fill('500')
  await page.getByLabel('Maximum altitude in km').fill('600')
  await page.getByLabel('Maximum altitude in km').blur()
  await settled(page)
}
async function shotTime(page: Page, t: number, lon?: number, lat?: number) {
  await page.evaluate(
    ({ t, lon, lat }) => {
      const a = window.__leoToGeo.atlas
      a.seek(t)
      a.home()
      if (lon !== undefined && lat !== undefined)
        a.rig.go({ lon: (lon * Math.PI) / 180, lat: (lat * Math.PI) / 180, zoom: 1 }, true)
    },
    { t, lon, lat },
  )
  await settled(page)
  await page.waitForTimeout(650)
}

async function studyScenes(page: Page, phone = false) {
  async function capture(name: string, selector: string) {
    await page.locator(selector).first().waitFor()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.querySelectorAll<HTMLImageElement>('dialog[open] img')].map((i) => i.decode()),
      )
    })
    await page.mouse.move(0, 0)
    await page.waitForTimeout(400)
    await save(page, phone ? `phone-${name}` : name)
  }
  await page.evaluate(() => window.__leoToGeo.atlas.workspace({ page: 'rankings' }))
  await capture('rankings', '.rank-types')
  if (!phone && manifest) {
    await page.locator('dialog').getByRole('button', { name: 'Companies', exact: true }).click()
    await capture('companies', '.rank-rows')
  }
  if (
    manifest &&
    (await page.evaluate(() => window.__leoToGeo.atlas.affiliations.some((e) => e.fragmentParent)))
  ) {
    const dialog = page.locator('dialog.workspace')
    await dialog.getByRole('button', { name: /^Debris [\d,]+$/ }).click()
    await dialog.getByRole('button', { name: 'Parents', exact: true }).click()
    await capture('parents', '.rank-result')
  }
  await page.evaluate(
    (lesson) => window.__leoToGeo.atlas.workspace({ page: 'guide', lesson }),
    phone ? 'geo' : 'orbit',
  )
  await capture('study', '.orbit-lab')
  if (!phone) {
    await page.evaluate(() => window.__leoToGeo.atlas.workspace({ page: 'guide', lesson: 'hardware' }))
    await capture('hardware', '.guide-anatomy')
    await page.evaluate(() => window.__leoToGeo.atlas.workspace({ page: 'guide', lesson: 'ground' }))
    await capture('link', '.guide-link')
  }
  await page.keyboard.press('Escape')
  await page.locator('dialog.workspace').waitFor({ state: 'detached' })
  const fragment = await page.evaluate(() => {
    const a = window.__leoToGeo.atlas
    const record = a.s.entries.find(
      (e) => e.category === 'Debris' && Math.abs(e.epoch - a.t) <= 7 * 86400000,
    )
    if (!record) return false
    a.select({ id: record.id, reveal: true })
    return true
  })
  if (fragment) {
    await settled(page)
    if (!phone) await page.locator('.origin-facts summary').click()
    await capture('debris', '.origin-facts')
  }
}
async function catalogScenes(width: number, height: number) {
  const page = await open(width, height)
  const prefix = width < 760 ? 'catalog-phone-' : 'catalog-'
  const dialog = page.locator('dialog.workspace')
  const button = (name: string | RegExp) =>
    dialog.getByRole('button', { name, exact: typeof name === 'string' })
  async function record(name: string) {
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.querySelectorAll<HTMLImageElement>('dialog[open] img')].map((el) => el.decode()),
      )
    })
    await page.waitForTimeout(350)
    await save(page, prefix + name)
  }
  const rankings = async () => {
    await page.locator('.ap-sections').getByRole('button', { name: 'Rankings', exact: true }).click()
    await dialog.locator('.rank-result').first().waitFor()
  }
  await shotTime(page, epoch)
  await rankings()
  await button(/^Rocket/).click()
  await record('stages')
  const additional = dialog.locator('.rank-availability').getByRole('button', { name: /unplaced/ })
  if (await additional.count()) {
    await additional.click()
    const first = dialog.locator('.dir-record').first()
    await first.waitFor()
    if (width >= 760) {
      await first.click()
      await dialog.locator('.dir-facts').waitFor()
    }
    await record('unplaced')
    await dialog.locator('nav').getByRole('button', { name: 'Rankings' }).click()
    await button(/^Rocket/).click()
  }
  await button(/^View rocket bodies on atlas/).click()
  await settled(page)
  await record('orbits')
  await rankings()
  await button(/^Payloads/).click()
  await button(/^Inactive/).click()
  await record('inactive')
  await button(/^Debris/).click()
  await button('Parents').click()
  await dialog.locator('.rank-result').first().waitFor()
  await record('parents')
  const stage = dialog
    .locator('.rank-result')
    .filter({ has: page.getByAltText('Rocket stage') })
    .first()
  if (await stage.count()) {
    await stage.click()
    await dialog
      .locator('.fragment-event')
      .getByText(/Parent rocket stage/)
      .waitFor()
    await record('fragment')
  }
  await dialog.locator('nav').getByRole('button', { name: 'Directory' }).click()
  await dialog.locator('.dir-record').first().waitFor()
  await record('directory')
  await dialog.getByLabel('Payload activity').selectOption('silent')
  const first = dialog.locator('.dir-record').first()
  if (await first.count()) {
    await first.click()
    await dialog.locator('.mission-history').waitFor()
    await record('history')
  }
  await page.close()
}

async function mainScenes() {
  const page = await open(1440, 900, { delay: true })
  await shotTime(page, day + 13 * 3600000 + 23 * 60000, 18, 24)
  await save(page, 'overview')
  if (manifest) await shotTime(page, day + 16 * 3600000 + 2 * 60000, 36, 7)
  await station(page)
  await save(page, 'iss')
  await page.getByRole('button', { name: 'Ground track', exact: true }).click()
  await page.waitForTimeout(200)
  await save(page, 'track')
  await page.keyboard.press('Escape')
  if (manifest) await shotTime(page, day + 13 * 3600000 + 23 * 60000, 18, 24)
  await band(page)
  await save(page, 'altitude')
  await page.getByRole('button', { name: /Show .* objects/ }).click()
  await settled(page)
  await save(page, 'isolated')
  await page.getByRole('button', { name: 'Altitude', exact: true }).click()
  await page.getByLabel('Minimum altitude in km').fill('1750')
  await page.getByLabel('Maximum altitude in km').fill('1750.001')
  await page.getByRole('button', { name: /Show .* objects/ }).click()
  await settled(page)
  await save(page, 'empty')
  await page.close()
  const desk = await open(1440, 900)
  await shotTime(desk, epoch)
  await studyScenes(desk)
  await desk.close()
  const compact = await open(390, 844)
  await shotTime(compact, epoch)
  await studyScenes(compact, true)
  await compact.close()
  const short = await open(1280, 720, { stale: true })
  await station(short)
  await save(short, 'stale')
  await short.close()
  const flight = await open(1280, 720)
  await shotTime(flight, day + 13 * 3600000 + 23 * 60000, 115, -13)
  await motion(flight)
  await flight.getByRole('button', { name: 'Follow', exact: true }).click()
  await settled(flight)
  await save(flight, 'follow')
  await flight.close()
  const d = await open(1440, 900, { demo: true })
  await shotTime(d, Date.UTC(2026, 6, 12, 14, 36))
  await station(d)
  await save(d, 'demo')
  if (!publish) {
    await d.addStyleTag({ content: 'html{font-size:200% !important}' })
    await settled(d)
    await save(d, 'large-text')
    await band(d)
    await save(d, 'large-text-brush')
    await d.keyboard.press('Escape')
    await d.getByRole('button', { name: 'Catalog', exact: true }).click()
    await settled(d)
    await save(d, 'large-text-catalog')
  }
  await d.close()
  const phone = await open(390, 844)
  await shotTime(phone, day + 6 * 3600000 + 26 * 60000, 137, 27)
  await save(phone, 'phone')
  await band(phone)
  await save(phone, 'phone-altitude')
  if (!publish) {
    await phone.addStyleTag({ content: 'html{font-size:200% !important}' })
    await settled(phone)
    await save(phone, 'phone-large')
  }
  await phone.close()
  const small = await open(360, 800)
  await station(small)
  await save(small, 'phone-iss')
  await small.getByRole('button', { name: 'Expand sheet' }).tap()
  await settled(small)
  await save(small, 'phone-expanded')
  if (!publish) {
    await small.getByRole('button', { name: 'Collapse sheet' }).tap()
    await small.locator('.ap-clock').tap()
    await settled(small)
    await save(small, 'phone-time')
    await small.getByRole('button', { name: 'Close time controls' }).tap()
    await small.setViewportSize({ width: 800, height: 360 })
    await settled(small)
    await save(small, 'landscape')
    await small.setViewportSize({ width: 720, height: 450 })
    await settled(small)
    await save(small, 'zoom')
  }
  await small.close()
  const map = await open(1280, 720, { map: true })
  await station(map)
  await map.getByRole('button', { name: 'Ground track', exact: true }).click()
  await settled(map)
  await save(map, 'ground-map')
  await map.close()
  const sky = await open(1280, 720, { demo: true })
  await sky.evaluate(() => window.__leoToGeo.atlas.switchSource({ kind: 'historical' }))
  await sky.waitForFunction(() => window.__leoToGeo.atlas.s.manifest?.kind === 'historical')
  await sky.evaluate(() => window.__leoToGeo.atlas.seek(window.__leoToGeo.atlas.anchor))
  await sky.getByRole('button', { name: 'Ground view' }).click()
  await sky.getByRole('button', { name: /Skyfield example site/ }).click()
  const peak = sky.getByRole('button', { name: /peak/i }).first()
  await peak.click()
  await settled(sky)
  await save(sky, 'passes')
  await sky.locator('.sky').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await settled(sky)
  await save(sky, 'sky')
  await sky.close()
}
try {
  if (catalogOnly) {
    if (!manifest?.catalog?.satcatRows)
      throw Error('The public catalog gallery requires a verified SATCAT snapshot')
    await catalogScenes(1440, 900)
    await catalogScenes(360, 800)
  } else await mainScenes()
} finally {
  await writeFile(
    `${folder}/${catalogOnly ? 'catalog-index' : 'index'}.json`,
    `${JSON.stringify({ scenes, errors }, null, 2)}\n`,
  )
  await browser.close()
  service.close()
}
if (errors.length) throw Error(errors.join('\n'))

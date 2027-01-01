import './local'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, type Page } from '@playwright/test'
import sharp from 'sharp'
import { server } from './local'

// Axe delegates contrast over the canvas to a manual review. Measure the actual
// background at letter interiors, including the rendered shadow and imagery.
const selectors = [
  '.hud .scope-button',
  '.count strong',
  '.count span',
  '.hud .category-key button',
  '.hud-actions button',
  '.hud .shortcut',
  '.reset-filters',
  '.source span',
  '.file-link span',
  '.mobile-tray button',
  '.target-label strong',
  '.target-label span',
  '.ap-clock > span',
  '.ap-clock small',
  '.ap-reset',
  '.ap-follow button',
  '.ap-stats dt',
  '.ap-stats dd',
  '.ap-chart-tick',
  '.ap-provenance span',
  '.brush-axis span',
  '.brush-count span',
  '.brush .primary',
  '.brush-foot button',
]
const icons = '.camera-controls button svg, .source-block button svg, .hud .icon svg'
const linear = (v: number) => {
  const x = v / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}
const luminance = (c: number[]) => linear(c[0]) * 0.2126 + linear(c[1]) * 0.7152 + linear(c[2]) * 0.0722
const round = (n: number) => Number(n.toFixed(3))

async function measure(page: Page, scene: string) {
  await page.waitForFunction(() => {
    const { atlas, display } = window.__leoToGeo
    return atlas.pair && !atlas.s.computing && !atlas.reveal && !display.stats().moving
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  if (process.argv.includes('--captures')) {
    await mkdir('.cache/contrast', { recursive: true })
    await page.screenshot({
      scale: 'css',
      path: `.cache/contrast/${page.viewportSize()?.width}-${scene.replaceAll(' ', '-')}.png`,
    })
  }
  const boxes = await page.evaluate(
    ({ selectors, icons }) => {
      const labels = []
      // Chromium serializes color-mix(in srgb, ...) with channels in [0, 1].
      function channels(value: string) {
        const parts = value.match(/[\d.]+/g)?.map(Number)
        if (!parts || parts.length < 3) throw Error(value)
        if (value.startsWith('rgb')) return parts
        if (value.startsWith('color(srgb '))
          return parts.map((channel, i) => (i < 3 ? channel * 255 : channel))
        throw Error(value)
      }
      for (const selector of selectors) {
        for (const el of document.querySelectorAll<HTMLElement>(selector)) {
          if (!el.offsetWidth || el.closest('[hidden],button:disabled')) continue
          const style = getComputedStyle(el)
          const color = channels(style.color)
          let opacity = color[3] ?? 1
          for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement)
            opacity *= Number(getComputedStyle(parent).opacity)
          const size = parseFloat(style.fontSize)
          const large = size >= 24 || (size >= 56 / 3 && Number(style.fontWeight) >= 700)
          const clip = el.closest('.panel-body')?.getBoundingClientRect()
          for (const node of el.childNodes) {
            const label = node.textContent?.trim()
            if (!label || node.nodeType !== Node.TEXT_NODE) continue
            const range = document.createRange()
            range.selectNodeContents(node)
            for (const rect of range.getClientRects()) {
              const left = Math.max(0, Math.floor(rect.left))
              const right = Math.min(innerWidth, Math.ceil(rect.right))
              const top = Math.max(0, Math.floor(Math.max(rect.top, clip?.top ?? 0)))
              const bottom = Math.min(
                innerHeight,
                Math.ceil(Math.min(rect.bottom, clip?.bottom ?? innerHeight)),
              )
              if (left < right && top < bottom)
                labels.push({ selector, label, color, opacity, large, left, right, top, bottom })
            }
          }
        }
      }
      for (const svg of document.querySelectorAll<SVGSVGElement>(icons)) {
        const rect = svg.getBoundingClientRect()
        const button = svg.closest('button')
        if (!button || button.disabled || !rect.width || !rect.height) continue
        const style = getComputedStyle(svg)
        const color = channels(style.stroke)
        labels.push({
          selector: 'svg',
          label: button.ariaLabel || button.textContent?.trim() || 'icon',
          color,
          opacity: Number(getComputedStyle(button).opacity),
          large: true,
          left: Math.max(0, Math.floor(rect.left)),
          right: Math.min(innerWidth, Math.ceil(rect.right)),
          top: Math.max(0, Math.floor(rect.top)),
          bottom: Math.min(innerHeight, Math.ceil(rect.bottom)),
        })
      }
      return labels
    },
    { selectors, icons },
  )
  const style = await page.addStyleTag({ content: '/* Contrast measurement */' })
  async function render(fill: string) {
    await style.evaluate(
      (el, { fill, icons }) => {
        el.textContent = `* { -webkit-text-fill-color: ${fill} !important } ${icons} { stroke: ${fill} !important }`
      },
      { fill, icons },
    )
    const image = await page.screenshot({ scale: 'css', animations: 'disabled' })
    return sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  }
  const { data: white, info } = await render('white')
  const { data: black } = await render('black')
  const { data: background } = await render('transparent')
  await style.evaluate((el) => {
    el.parentNode?.removeChild(el)
  })
  const labels = []
  for (const box of boxes) {
    const { selector, label, opacity, color, large } = box
    const ratios: number[] = []
    for (let y = box.top; y < box.bottom; y++) {
      for (let x = box.left; x < box.right; x++) {
        const i = 3 * (y * info.width + x)
        // Ignore antialiased edges. Compare the CSS ink to the captured
        // backdrop, rather than the already blended color of thin strokes.
        if (white[i] - black[i] < 0.6 * 255 * opacity) continue
        const bg = [background[i], background[i + 1], background[i + 2]]
        const l1 = luminance(bg)
        const l2 = luminance(bg.map((v, j) => v + opacity * (color[j] - v)))
        ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05))
      }
    }
    if (!ratios.length) continue
    ratios.sort((a, b) => a - b)
    const target = large ? 3 : 4.5
    const low = ratios.filter((r) => r < target).length
    labels.push({
      selector,
      label,
      pixels: ratios.length,
      min: round(ratios[0]),
      p05: round(ratios[Math.floor(ratios.length * 0.05)]),
      target,
      low,
    })
  }
  for (const q of ['.hud .scope-button', '.count strong', '.ap-clock > span'])
    if (!labels.some((l) => l.selector === q)) throw Error(`${scene} did not measure ${q}`)
  const mobile = (page.viewportSize()?.width ?? 0) <= 760
  const actions = mobile ? '.mobile-tray button' : '.hud-actions button'
  if (!mobile || scene === 'overview' || scene.startsWith('daylit')) {
    if (labels.filter((l) => l.selector === actions).length !== 4)
      throw Error(`${scene} has obscured ${actions}`)
  }
  if (
    (scene === 'station' || scene === 'polar follow') &&
    !labels.some((l) => l.selector === '.target-label span')
  )
    throw Error('Missing selected label in the contrast check')
  const misses = labels.filter((l) => l.low)
  console.log(scene, labels.length, 'labels', misses.length, 'with low samples')
  if (misses.length) console.table(misses.slice(0, 15))
  return { scene, viewport: page.viewportSize(), labels }
}

const service = await server(4192, false, true)
const results = []
try {
  const browser = await chromium.launch({ headless: true, channel: 'chromium' })
  try {
    for (const mobile of [false, true]) {
      const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
      const page = await browser.newPage({
        viewport,
        isMobile: mobile,
        hasTouch: mobile,
        reducedMotion: 'reduce',
        deviceScaleFactor: mobile ? 2 : 1,
      })
      await page.addInitScript({ content: 'window.__name = function(fn) { return fn }' })
      await page.goto(`${service.url}/?lab=1`)
      await page.waitForFunction(
        () => window.__leoToGeo?.atlas.pair && window.__leoToGeo.display.stats().textured,
      )
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.seek(a.anchor)
        a.home()
      })
      await page.waitForTimeout(1400)
      results.push(await measure(page, 'overview'))
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.rig.go({ lon: 0.37, lat: 0.38, zoom: 3.9 }, true)
        a.invalidate()
      })
      results.push(await measure(page, 'daylit terrain'))
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.rig.go({ lon: -0.33, lat: 1.25, zoom: 7.2 }, true)
        a.invalidate()
      })
      results.push(await measure(page, 'daylit ice'))
      // Track a real projected member of the synthetic polar shell against
      // the brightest terrain. Keep the target label fixed for all three shots.
      await page.evaluate(() => {
        const { atlas: a, display: d } = window.__leoToGeo
        const p = d as unknown as { pick(x: number, y: number, r: number): { index: number }[] }
        const [hit] = p.pick(a.rig.cx, a.rig.cy, 450)
        if (!hit) throw Error('No visible polar member')
        a.select({ id: a.s.entries[hit.index].id })
      })
      await page.getByRole('button', { name: 'Follow', exact: true }).click()
      await page.mouse.move(0, 0)
      await page.waitForFunction(() => !window.__leoToGeo.atlas.reveal)
      await page.evaluate(() => window.__leoToGeo.atlas.zoom(5))
      results.push(await measure(page, 'polar follow'))
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.home()
        a.rig.go({ lon: -0.33, lat: 1.25, zoom: 7.2 }, true)
        a.invalidate()
      })
      if (!mobile) {
        await page.locator('.category-key button').first().click()
        await page.mouse.move(0, 0)
        results.push(await measure(page, 'excluded category'))
        await page.locator('.category-key button').first().click()
        await page.mouse.move(0, 0)
      }
      await page.evaluate(() => {
        const a = window.__leoToGeo.atlas
        a.home()
        a.select({ id: '25544' })
      })
      await page.locator('.target-label').waitFor()
      results.push(await measure(page, 'station'))
      await page.evaluate(() => window.__leoToGeo.atlas.home())
      await page.getByRole('button', { name: 'Altitude', exact: true }).click()
      await page.getByLabel('Minimum altitude in km').fill('500')
      await page.getByLabel('Maximum altitude in km').fill('600')
      await page.mouse.move(0, 0)
      results.push(await measure(page, 'altitude'))
      await page.close()
    }
    const report = {
      browser: browser.version(),
      method:
        'Sampled CSS text and icon strokes against the frozen demo backdrop. Min and p05 contrast ratios, low is the count below 4.5 for ordinary text or 3 for icons and large text. Emulated phone. No claim of whole-page compliance.',
      results,
    }
    await mkdir('docs/results', { recursive: true })
    await writeFile('docs/results/contrast.json', `${JSON.stringify(report, null, 2)}\n`)
    if (results.some((r) => r.labels.some((l) => l.low))) process.exitCode = 1
  } finally {
    await browser.close()
  }
} finally {
  service.close()
}

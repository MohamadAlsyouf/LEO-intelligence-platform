// Configure the local browser cache before Playwright resolves its executable paths.
import './local.ts'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { server } from './local.ts'

// A cache-only production process keeps the public workload stable throughout the trial.
const service = await server(4209)
let browser
try {
  const { manifest } = await (await fetch(`${service.url}/api/manifest`)).json()
  assert(
    manifest?.kind === 'public' && manifest.catalog,
    'Run the local app with a verified public catalog first.',
  )
  browser = await chromium.launch({ channel: 'chromium' })
  const report = {
    time: new Date(),
    method:
      'Chromium headless, local production service, unthrottled. Waited for a usable textured globe and the full dataset. Three new browser contexts per profile. Each opens Rankings and Field guide from the atlas six times apiece. First panel order alternates. Public sessions also open Directory from the workspace navigation after Rankings and wait for the first record. Time from capturing click to one animation frame after the first visible ranking count or orbit-lab readout. Checked horizontal overflow in sampled workspace containers. Checked the viewport bounds and a 34 CSS pixel minimum height for buttons and selects in the Rankings header and selects in the Directory toolbar. No assertion about physical presentation, asset decoding or INP. Milliseconds. Display options left at defaults.',
    engine: browser.version(),
    profiles: [],
    issues: [],
  }
  const mainPanels = [
    ['Rankings', '.rank-result strong'],
    ['Field guide', '.orbit-lab .lab-values'],
  ]
  const pct = (v, p) => v.slice().sort((x, y) => x - y)[Math.ceil(v.length * p) - 1]
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ])
    for (const synthetic of [false, true]) {
      const n = synthetic ? 100000 : manifest.valid
      const mobile = width < 760
      const scan = {
        width,
        height,
        dpr: mobile ? 2 : 1,
        mode: synthetic ? 'synthetic 100k' : 'public',
        loaded: n,
        series: [],
      }
      const panels = synthetic ? mainPanels : [...mainPanels, ['Directory', '.dir-record strong']]
      const methods = {}
      for (const [label] of panels) methods[label] = { first: [], subsequent: [] }
      for (let c = 0; c < 3; c++) {
        const page = await browser.newPage({
          viewport: { width, height },
          hasTouch: mobile,
          isMobile: mobile,
          deviceScaleFactor: scan.dpr,
        })
        page.on('pageerror', (e) => report.issues.push(e.message))
        page.on('response', (r) => {
          if (r.status() >= 400) report.issues.push(r.status())
        })
        page.on('request', (r) => {
          if (!r.url().startsWith(service.url) && !/^(data|blob):/.test(r.url()))
            report.issues.push('Remote request')
        })
        await page.goto(service.url + (synthetic ? '/?bench=100000' : '/?lab=1'))
        await page.waitForFunction(
          (n) => {
            const a = window.__leoToGeo?.atlas
            return (
              a?.s.entries.length === n &&
              a?.pair &&
              !a.s.computing &&
              performance.getEntriesByName('leo-to-geo.globe').length > 0
            )
          },
          n,
          { timeout: 25000 },
        )
        const id = await page.evaluate(() => window.__leoToGeo.atlas.s.manifest.id)
        if (!synthetic) assert.equal(id, manifest.id)
        scan.id = id
        await page.waitForTimeout(600)
        for (let i = 0; i < 6; i++)
          for (const [name, sel] of [
            ...(c % 2 ? [...mainPanels].reverse() : mainPanels),
            ...panels.slice(2),
          ]) {
            if (name === 'Directory') {
              const ranks = page
                .locator('.ap-sections')
                .getByRole('button', { name: 'Rankings', exact: true })
              if (mobile) await ranks.tap()
              else await ranks.click()
              await page.locator('dialog.workspace .rank-result').first().waitFor()
            }
            const button = page
              .locator(name === 'Directory' ? 'dialog.workspace nav' : '.ap-sections')
              .getByRole('button', { name, exact: true })
            await button.evaluate((el, selector) => {
              window.__panelTime = null
              el.addEventListener(
                'click',
                () => {
                  const at = performance.now()
                  function frame() {
                    const target = document.querySelector(`dialog.workspace[open] ${selector}`)
                    if (target?.offsetWidth && target.offsetHeight && target.textContent.trim()) {
                      requestAnimationFrame(
                        () => (window.__panelTime = Math.round((performance.now() - at) * 10) / 10),
                      )
                    } else requestAnimationFrame(frame)
                  }
                  requestAnimationFrame(frame)
                },
                { capture: true, once: true },
              )
            }, sel)
            if (mobile) await button.tap()
            else await button.click()
            await page.waitForFunction(() => Number.isFinite(window.__panelTime), null, {
              timeout: 6000,
            })
            const { elapsed, spill, control } = await page.evaluate(() => {
              const spill = [
                ...document.querySelectorAll(
                  'dialog.workspace, .guide-main, .ranking-root, .rank-main, .orbit-lab,.directory,.dir-scopes,.dir-tools',
                ),
              ]
                .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
                .map((el) => el.className)
              const controls = [
                ...document.querySelectorAll('.rank-top :is(button,select),.dir-tools select'),
              ].map((el) => el.getBoundingClientRect())
              const outside = controls.filter(
                (r) =>
                  r.left < 0 ||
                  r.right > innerWidth ||
                  r.top < 0 ||
                  r.bottom > innerHeight ||
                  r.height < 34,
              )
              if (outside.length) spill.push('clipped workspace control')
              const help = document.querySelector('.rank-control button')?.getBoundingClientRect()
              const row = document.querySelector('.rank-top')?.getBoundingClientRect()
              const control =
                help && row
                  ? {
                      width: help.width,
                      height: help.height,
                      pxInsideViewport: innerWidth - help.right,
                      pxPastInnerRow: help.right - row.right,
                    }
                  : null
              return { elapsed: window.__panelTime, spill, control }
            })
            if (control) scan.help = control
            if (spill.length) report.issues.push({ width, name, spill })
            scan.series.push({ trial: c + 1, visit: i + 1, name, elapsed })
            methods[name][i ? 'subsequent' : 'first'].push(elapsed)
            await page
              .locator('dialog.workspace')
              .getByRole('button', { name: 'Back to atlas', exact: true })
              .click()
            await page.waitForFunction(
              () =>
                !document.querySelector('dialog.workspace[open]') &&
                window.__leoToGeo.atlas.pair !== undefined,
            )
          }
        await page.close()
      }
      scan.stats = Object.fromEntries(
        Object.entries(methods).map(([label, m]) => [
          label,
          {
            firstN: m.first.length,
            firstMedian: pct(m.first, 0.5),
            repeatN: m.subsequent.length,
            repeatMedian: pct(m.subsequent, 0.5),
            repeatP95: pct(m.subsequent, 0.95),
          },
        ]),
      )
      console.log(width, n, scan.stats)
      report.profiles.push(scan)
    }
  assert.equal(
    report.profiles.reduce((s, r) => s + r.series.length, 0),
    180,
  )
  await mkdir('.cache', { recursive: true })
  await writeFile('.cache/view-timings.json', `${JSON.stringify(report, null, 2)}\n`)
  assert.deepEqual(report.issues, [])
  console.log('Saved results to .cache/view-timings.json')
} finally {
  service.close()
  await browser?.close()
}

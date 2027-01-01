import { defineConfig } from '@playwright/test'
import { sentinel } from '../test-marker'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
if (existsSync('.cache/browsers') && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/browsers')
const baseURL = 'http://127.0.0.1:4194'
export default defineConfig({
  testDir: '../../tests/browser',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 8000,
  },
  // CPU rendering on hosted runners can take longer than a local GPU.
  timeout: process.env.CI ? 90000 : 45000,
  expect: { timeout: 8000 },
  workers: 1,
  reporter: [
    ['list'],
    ['json', { outputFile: '../../test-results/browser.json' }],
    ...(process.env.GITHUB_ACTIONS ? [['github'] as ['github']] : []),
  ],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    {
      name: 'webkit',
      // Hosted WebKit can take several seconds to present consecutive
      // high-DPR frames. Keep native actionability and the test deadline.
      use: {
        browserName: 'webkit',
        actionTimeout: process.env.CI ? 24_000 : 8_000,
        // Avoid a second, continuous JPEG capture on shared runners.
        // Keep the DOM trace and the separate screenshot on any failure.
        trace: process.env.CI
          ? { mode: 'retain-on-failure', screenshots: false, snapshots: true }
          : 'retain-on-failure',
      },
    },
  ],
  webServer: {
    cwd: resolve(import.meta.dirname, '../..'),
    command: 'node --import tsx server/main.ts',
    env: { PORT: '4194', LEO_TO_GEO_OFFLINE: '1', LEOLABS_TOKEN: sentinel },
    url: `${baseURL}/api/manifest`,
    reuseExistingServer: false,
    timeout: 30000,
  },
})

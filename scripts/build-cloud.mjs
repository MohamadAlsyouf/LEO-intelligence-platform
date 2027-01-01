import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'

// Keep the normal build's bundle and privacy checks in the production path.
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_PUBLIC_CATALOG_ONLY: '1' },
})
copyFileSync('cloudflare/_headers', 'dist/_headers')
// A top-level 404 disables Pages' SPA rewrite of missing scripts to index.html.
copyFileSync('cloudflare/404.html', 'dist/404.html')
copyFileSync('cloudflare/_routes.json', 'dist/_routes.json')
copyFileSync('cloudflare/worker.mjs', 'dist/_worker.js')

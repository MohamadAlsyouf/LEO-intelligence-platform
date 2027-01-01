import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'

// Keep the normal build's bundle and privacy checks in the production path.
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_PUBLIC_CATALOG_ONLY: '1' },
})
copyFileSync('server/cloudflare/_headers', 'dist/_headers')
// A top-level 404 disables Pages' SPA rewrite of missing scripts to index.html.
copyFileSync('server/cloudflare/404.html', 'dist/404.html')
copyFileSync('server/cloudflare/_routes.json', 'dist/_routes.json')
copyFileSync('server/cloudflare/worker.mjs', 'dist/_worker.js')

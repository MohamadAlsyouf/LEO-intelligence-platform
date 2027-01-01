import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// The single-threaded browser build tree-shakes satellite.js's Node-only
// Emscripten branches. The distribution check also rejects surviving imports.
const external = ['node:module', 'node:worker_threads']
const repo = resolve(import.meta.dirname, '../..')
export default defineConfig({
  root: resolve(repo, 'src'),
  envDir: repo,
  build: {
    outDir: resolve(repo, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      external,
      onwarn(log, report) {
        // Lucide marks icons for React Server Components. This is a client app.
        if (
          log.code === 'MODULE_LEVEL_DIRECTIVE' &&
          log.message.includes('lucide-react') &&
          log.message.includes('use client')
        )
          return
        report(log)
      },
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
    },
  },
  worker: { format: 'es', rolldownOptions: { external } },
  test: {
    root: repo,
    // Keep simultaneous on-disk catalog fixtures from starving one another.
    // Each restart test still exercises concurrent writers inside its worker.
    maxWorkers: 2,
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    exclude: ['tests/browser/**'],
  },
})

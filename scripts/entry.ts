import { readFile } from 'node:fs/promises'

// Vite puts every static dependency of the entry script in modulepreload.
// LEO to GEO also starts the population worker before its first usable globe.
// The guide, rankings, tools and analysis worker load on demand.
export async function startupScripts(root: string, assets: string[]) {
  const html = await readFile(`${root}/index.html`, 'utf8')
  const entry = new Set(
    Array.from(html.matchAll(/(?:src|href)="\/assets\/([^"/]+\.js)"/g), (match) => match[1]),
  )
  const worker = assets.find((file) => /^population\.worker-[\w-]+\.js$/.test(file))
  if (!entry.size || !worker || [...entry].some((name) => !assets.includes(name))) {
    throw Error('Missing startup script or population worker in the production build')
  }
  return entry.add(worker)
}

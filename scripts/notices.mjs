import { readFile, writeFile } from 'node:fs/promises'

const deps = ['three', 'satellite.js', 'react', 'react-dom', 'scheduler', 'lucide-react']
const sections = ['LEO to GEO · Third-party browser software notices']
for (const name of deps) {
  const dir = `node_modules/${name}`
  const { version } = JSON.parse(await readFile(`${dir}/package.json`, 'utf8'))
  const license = name === 'satellite.js' ? 'LICENSE.md' : 'LICENSE'
  sections.push(`${name} ${version}\n\n${(await readFile(`${dir}/${license}`, 'utf8')).trim()}`)
}
const path = 'src/public/licenses/third-party.txt'
const expected = `${sections.join(`\n\n${'-'.repeat(64)}\n\n`).replaceAll('\r\n', '\n')}\n`
if (process.argv.includes('--write')) await writeFile(path, expected)
else if ((await readFile(path, 'utf8')).replaceAll('\r\n', '\n') !== expected)
  throw Error(
    'Browser package notices have changed. Review and regenerate with node scripts/notices.mjs --write.',
  )

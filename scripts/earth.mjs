// Optional provenance and regeneration script. The application only reads local maps.
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import sharp from 'sharp'

const prefix = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/'
const maps = {
  day: 'images/bmng/bmng-topography/august/world.topo.200408.3x5400x2700.jpg',
  night: 'images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg',
  clouds: 'content-feature/bluemarble/images/cloud_combined_2048.jpg',
}
await mkdir('.cache/maps', { recursive: true })
await mkdir('src/public/maps', { recursive: true })
for (const [layer, url] of Object.entries(maps)) {
  const file = `.cache/maps/${layer}.jpg`
  const source = await readFile(file).catch(async () => {
    const response = await fetch(prefix + url, { signal: AbortSignal.timeout(90_000) })
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
      throw Error(`${layer} returned HTTP ${response.status}`)
    }
    const data = Buffer.from(await response.arrayBuffer())
    await writeFile(file, data)
    return data
  })
  const meta = await sharp(source).metadata()
  console.log(layer, meta.width, meta.height)
  if (meta.width !== meta.height * 2) throw Error('Unexpected map ratio')
  for (const detail of [false, true]) {
    const width = detail ? Math.min(4096, meta.width) : 1024
    const target = `src/public/maps/${layer}${detail ? '-detail' : ''}.webp`
    const result = await sharp(source)
      .resize(width)
      .webp({ quality: detail ? 91 : 85 })
      .toFile(target)
    console.log(target, result.size)
  }
}

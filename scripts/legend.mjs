import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

// Regenerate when replacing the matching local artwork. A 96 px source
// covers the 26 px key at more than 3x DPR without decoding full images.
await mkdir('src/ui/key', { recursive: true })
for (const kind of ['satellite', 'rocket', 'debris']) {
  const image = await sharp(`src/scene/art/${kind}.webp`)
    .resize({ width: 96, height: 96, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 93, alphaQuality: 95 })
    .toFile(`src/ui/key/${kind}.webp`)
  console.log(kind, image.width, image.height, image.size)
}

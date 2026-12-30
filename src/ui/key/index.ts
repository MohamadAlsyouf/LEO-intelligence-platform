import { categoryKind, hardwareImage, type HardwareKind } from '../../scene/hardware'
import type { Category } from '../../shared'
import satellite from './satellite.webp?no-inline'
import rocket from './rocket.webp?no-inline'
import debris from './debris.webp?no-inline'

// The always-visible key needs only small copies. The unknown symbol is
// already a compact SVG. Selection and zoom still load full artwork.
const reduced: Partial<Record<HardwareKind, string>> = { satellite, rocket, debris }
export function keyImage(category: Category) {
  const kind = categoryKind(category)
  return reduced[kind] ?? hardwareImage(kind)
}

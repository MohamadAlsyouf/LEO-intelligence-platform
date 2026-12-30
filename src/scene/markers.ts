import type { Model } from '../core/atlas'
import { clamp } from './spatial'

// CSS pixels throughout. Only the renderer converts to drawing-buffer pixels.
export const pickRadius = { mouse: 12, touch: 22 }
export const selectedRadius = 24

// Estimate spacing from the projected extent and population, without sampling
// objects or changing their positions. The flat map has a fixed zoom of 1.
export function markerStyle(radius: number, zoom: number, state: Model) {
  const { members, selected, preview, filters } = state
  const highlight = preview || (preview === undefined && filters.altitude && !selected)
  const spacing = radius / Math.sqrt(Math.max(1, members.matches.length))
  const room = clamp((spacing - 0.6) / 2.9, 0, 1)
  const growth = 2.2 * Math.log2(Math.max(1, zoom))
  const diameter = Math.min(9, 2 + 2.3 * room + growth)
  // Alpha accumulates when projected silhouettes overlap. Preserve their
  // footprint and pick coordinates even when the phone sheet shrinks Earth.
  // Higher orbits spread much farther than the apparent Earth radius.
  const coverage = clamp(0.26 + 0.19 * spacing, filters.scope === 'all' ? 0.6 : 0.3, 1)
  const opacity = (0.5 + 0.42 * Math.sqrt(room)) * coverage
  // In a narrow filter or a close view there is room for detailed artwork.
  const sparse = clamp(1 - members.matches.length / 500, 0, 1)
  const detail = clamp((spacing - 1.7) / 5, 0, 1)
  const span = 1.75 * diameter + (1 + 3.4 * detail) * Math.max(0, zoom - 1.4) + 5 * sparse
  return {
    span: Math.min(44, span + (highlight ? 1.6 : 0)),
    opacity: highlight ? 1 : selected ? opacity * (0.38 + 0.18 * detail) : opacity,
    category: state.layers.color === 'category',
  }
}

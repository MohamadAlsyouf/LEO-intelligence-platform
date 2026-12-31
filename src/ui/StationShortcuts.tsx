import { Crosshair } from 'lucide-react'
import { stations } from '../catalog/stations'
import type { Atlas, Model } from '../core/atlas'

export function StationShortcuts({ a, s }: { a: Atlas; s: Model }) {
  if (s.selected || s.panel) return null
  const visible = stations.filter(({ id, designator }) => {
    const index = a.population?.indices.get(id)
    if (index === undefined || s.members.mask[index] !== 2) return false
    const entry = s.entries[index]
    // Compact GP imports can omit the object type.
    return (
      entry.category === 'Payload' || (entry.category === 'Unknown' && entry.designator === designator)
    )
  })
  if (!visible.length) return null
  return (
    <fieldset className="station-shortcuts" aria-label="Space stations">
      <legend>Space stations</legend>
      {visible.map(({ id, name, title }) => (
        <button
          type="button"
          className="icon shortcut"
          key={id}
          aria-label={`Find ${name}`}
          title={`${title} · NORAD ${id}${s.manifest?.kind === 'demo' ? ' · Simulated' : ''}`}
          onClick={() => a.select({ id })}
        >
          <Crosshair size={15} />
          {name}
        </button>
      ))}
    </fieldset>
  )
}

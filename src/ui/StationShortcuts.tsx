import { Check, Crosshair } from 'lucide-react'
import { stations } from '../catalog/stations'
import type { Atlas, Model } from '../core/atlas'

export function StationShortcuts({ a, s }: { a: Atlas; s: Model }) {
  if (s.panel && s.panel !== 'inspect') return null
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
  function choose(id: string) {
    if (s.selected?.id === id) {
      a.close()
      return
    }
    a.replaceSelection({ id })
    // Keep the user's view when switching directly between objects.
    if (s.following) a.follow()
    if (s.panel === 'inspect' && s.size !== 'half') a.size(s.size)
  }
  return (
    <fieldset className="station-shortcuts" aria-label="Space stations">
      <legend>Space stations</legend>
      {visible.map(({ id, name, title }) => {
        const active = s.selected?.id === id
        const Icon = active ? Check : Crosshair
        return (
          <button
            type="button"
            className="icon shortcut"
            key={id}
            aria-label={`Find ${name}`}
            aria-pressed={active}
            title={`${active ? 'Deselect ' : ''}${title} · NORAD ${id}${s.manifest?.kind === 'demo' ? ' · Simulated' : ''}`}
            onClick={() => choose(id)}
          >
            <Icon size={15} aria-hidden="true" />
            {name}
          </button>
        )
      })}
    </fieldset>
  )
}

import { useSyncExternalStore } from 'react'
import { elementFetch, provisional } from '../catalog/origins'
import { Inspector } from '../controls/Inspector'
import type { Atlas, Model } from '../core/atlas'
import { leo } from '../core/filters'
import { ago } from '../core/policy'
import { Dossier } from './Dossier'

export default function InspectorContent({ a, s }: { a: Atlas; s: Model }) {
  const r = useSyncExternalStore(a.reading.listen, a.reading.read)
  const { selected, manifest, prefs } = s
  if (!selected || !manifest) return null
  return (
    <Inspector
      onFrame={a.onFrame}
      key={selected.id}
      entry={selected}
      sample={r.sample}
      samples={r.samples}
      t={r.t}
      manifest={manifest}
      units={prefs.units}
      watched={
        a.persistable &&
        prefs.watch.includes(selected.id) &&
        !(manifest.kind === 'public' && provisional(selected))
      }
      following={s.following}
      groundTrack={s.layers.track}
      showPath={s.context === 'globe' && s.layers.path}
      onWatch={a.watch}
      onFollow={a.follow}
      onGroundTrack={() => a.layer({ track: !s.layers.track })}
      onGround={() => a.openChild('ground')}
      onSeek={a.seek}
      onSeekStart={a.beginSeek}
      onSeekEnd={a.endSeek}
      onOrbit={leo(selected) ? a.orbit : undefined}
      orbit={r.orbit}
      warning={a.warning}
      sourceAge={manifest.kind === 'public' ? ago(elementFetch(selected, manifest)) : undefined}
      dossier={<Dossier a={a} entry={selected} manifest={manifest} units={prefs.units} />}
      onSource={() => a.openChild('sources')}
    />
  )
}

import { provisional } from '../catalog/origins'
import { useState, useRef } from 'react'
import { Bookmark, Check, Clipboard, Download, Trash2, Upload } from 'lucide-react'
import { clean } from '../core/filters'
import { defaults, encodeScene, preferencesFrom, type Preferences } from '../core/preferences'
import { utc } from '../core/policy'
import type { BodyProps } from './Panels'

export function Share({ a, s }: BodyProps) {
  const [scene] = useState(() => {
    if (!s.manifest || s.manifest.kind === 'import' || s.manifest.kind === 'benchmark') return null
    try {
      const value = a.scene()
      return {
        t: value.t,
        url: location.origin + location.pathname + encodeScene(value),
        camera: Boolean(value.camera),
      }
    } catch {
      return false as const
    }
  })
  const [feedback, setFeedback] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  if (scene === false)
    return (
      <p role="alert">
        This view could not be encoded. Reset filters or return to the model epoch and try again.
      </p>
    )
  if (!scene)
    return (
      <p>
        Private files and benchmark objects cannot be shared. Open a public
        {a.publicCatalogOnly ? '' : ' or demo'} snapshot to create a link.
      </p>
    )
  async function copy() {
    if (!scene) return
    try {
      await navigator.clipboard.writeText(scene.url)
      setFeedback('Link copied.')
    } catch {
      area.current?.focus()
      area.current?.select()
      setFeedback('Copy the selected link manually.')
    }
  }
  return (
    <div className="stack">
      <h3>{s.selected?.name ?? 'Earth orbit'}</h3>
      <strong>{utc(scene.t)}</strong>
      <p>
        The link opens paused at this instant, with the same filters, layers and units.{' '}
        {a.publicCatalogOnly
          ? 'Older snapshots may no longer be available when the link is opened.'
          : 'A local address only works on a device running LEO to GEO.'}
      </p>
      <label>
        View link
        <textarea rows={4} readOnly ref={area} onFocus={(e) => e.target.select()} value={scene.url} />
      </label>
      <button type="button" className="primary full" onClick={copy}>
        <Clipboard size={17} />
        Copy link
      </button>
      <div role="status">{feedback}</div>
      <p>
        Location, profile and watchlist are excluded.{' '}
        {!scene.camera && 'The camera is omitted to protect your observer position.'}
      </p>
    </div>
  )
}
export function Settings({ a, s }: BodyProps) {
  const [reset, askReset] = useState(false)
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const p = s.prefs
  const select = <K extends 'frame' | 'palette' | 'quality' | 'motion' | 'units'>(
    name: string,
    key: K,
    values: Record<Preferences[K], string>,
  ) => (
    <label>
      {name}
      <select value={p[key]} onChange={(e) => a.preferences({ [key]: e.target.value })}>
        {Object.entries<string>(values).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
  async function load(file: File) {
    try {
      if (file.size > 128 * 1024) throw Error()
      const data = preferencesFrom(JSON.parse(await file.text()))
      a.preferences(data)
      setMessage('Preferences imported locally.')
    } catch {
      setMessage(
        'Invalid preferences. Choose a LEO to GEO v1 JSON file up to 128 KiB. Your current settings are unchanged.',
      )
    }
  }
  function download() {
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'leo-to-geo-preferences.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  return (
    <div className="stack">
      {select('Camera frame', 'frame', { fixed: 'Earth-fixed', inertial: 'Inertial-style' })}
      {select('Units', 'units', { metric: 'Metric · km', imperial: 'Imperial · mi' })}
      <p>Distribution charts and numeric filters always use km. Observer height uses metres.</p>
      {select('Type palette', 'palette', { normal: 'Standard', safe: 'Color-safe' })}
      {select('Motion', 'motion', { system: 'Use device setting', full: 'Full', reduced: 'Reduced' })}
      {select('Graphics quality', 'quality', { auto: 'Auto', quality: 'Quality', battery: 'Battery' })}
      <label className="inline">
        <input
          type="checkbox"
          checked={p.labels}
          onChange={(e) => a.preferences({ labels: e.target.checked })}
        />
        Object labels
      </label>
      <label className="inline">
        <input
          type="checkbox"
          checked={p.autoRefresh}
          onChange={(e) => a.preferences({ autoRefresh: e.target.checked })}
        />
        Check for current data
      </label>
      <p>
        This tab checks for a newer catalog every five minutes while enabled. You can keep exploring
        your current view.
      </p>
      <button type="button" data-panel-link="sources" onClick={() => a.openChild('sources')}>
        Data sources
      </button>
      <button type="button" data-panel-link="help" onClick={() => a.openChild('help')}>
        Keyboard shortcuts
      </button>
      <h3>Local preferences</h3>
      <p>
        Includes the profile name, watchlist and saved views on this browser. Import replaces those
        preferences.
      </p>
      <div className="pair">
        <button type="button" onClick={download}>
          <Download size={16} />
          Export
        </button>
        <button type="button" onClick={() => input.current?.click()}>
          <Upload size={16} />
          Import
        </button>
        <input
          ref={input}
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void load(file)
            e.target.value = ''
          }}
        />
      </div>
      {reset ? (
        <>
          <p>Clear all local preferences, bookmarks and saved views?</p>
          <div className="pair">
            <button type="button" onClick={() => askReset(false)}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                a.preferences(defaults())
                askReset(false)
                setMessage('Local preferences reset.')
              }}
            >
              Clear all
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => askReset(true)}>
          Reset preferences
        </button>
      )}
      <div role="status">{message}</div>
    </div>
  )
}
export function Profile({ a, s }: BodyProps) {
  const p = s.prefs
  const [name, change] = useState(a.panelVisit.profile?.name ?? p.profile)
  const [view, title] = useState(a.panelVisit.profile?.view ?? '')
  function open(panel: 'share' | 'settings' | 'sources') {
    a.panelVisit.profile = { name, view }
    a.openChild(panel)
  }
  const savable = Boolean(s.manifest && !['benchmark', 'import'].includes(s.manifest.kind))
  return (
    <div className="stack">
      <p>Guest workspace on this browser. No sign-in, upload or cloud sync.</p>
      <div className="pair">
        <button type="button" data-panel-link="share" onClick={() => open('share')}>
          Share
        </button>
        <button type="button" data-panel-link="settings" onClick={() => open('settings')}>
          Settings
        </button>
      </div>
      <button type="button" data-panel-link="sources" onClick={() => open('sources')}>
        Data sources
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (a.preferences({ profile: name.trim() }))
            a.notice(name.trim() ? 'Local profile updated.' : 'Returned to Guest.')
        }}
      >
        <label>
          Display name
          <input
            type="text"
            value={name}
            maxLength={32}
            placeholder="Guest"
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <button type="submit" className="full">
          <Check size={16} />
          Save name
        </button>
      </form>
      <h3>Watchlist</h3>
      {!p.watch.length && <p>Use the bookmark beside an object’s name to keep its NORAD ID here.</p>}
      <ul className="items">
        {p.watch.map((id) => {
          const idx = a.population?.indices.get(id),
            candidate = idx !== undefined ? s.entries[idx] : null,
            entry =
              candidate && s.manifest?.kind === 'public' && provisional(candidate) ? null : candidate
          return (
            <li key={id}>
              <button
                type="button"
                disabled={!entry}
                data-panel-link={id}
                onClick={() => {
                  a.panelVisit.profile = { name, view }
                  a.inspectFromPanel({ id, reveal: idx !== undefined && s.members.mask[idx] !== 2 })
                }}
              >
                <Bookmark size={15} />
                {entry?.name ?? 'Unavailable'} · {id}
                {entry && idx !== undefined && s.members.mask[idx] !== 2 ? ' · Reveal' : ''}
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Remove ${id} from watchlist`}
                onClick={() => a.preferences({ watch: p.watch.filter((i) => i !== id) })}
              >
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>
      <h3>Saved scenes</h3>
      {savable ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!view.trim()) return
            const scenes = [
              { name: view.trim(), value: a.scene() },
              ...p.scenes.filter((x) => x.name !== view.trim()),
            ].slice(0, 20)
            if (a.preferences({ scenes })) title('')
          }}
        >
          <label>
            Scene name
            <input
              value={view}
              maxLength={50}
              onChange={(e) => title(e.target.value)}
              placeholder="Name this view"
            />
          </label>
          <button type="submit" className="primary full" disabled={!view.trim()}>
            Save scene
          </button>
        </form>
      ) : (
        <p>Private imports and benchmarks stay in this tab.</p>
      )}
      <ul className="items">
        {p.scenes.map((item) => (
          <li key={item.name}>
            <button type="button" title={utc(item.value.t)} onClick={() => a.restore(item.value)}>
              {item.name}
            </button>
            <button
              type="button"
              className="icon"
              aria-label={`Delete scene ${item.name}`}
              onClick={() => a.preferences({ scenes: p.scenes.filter((x) => x !== item) })}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
      <h3>Saved searches</h3>
      {!p.searches.length && <p>Save a combination of active filters from Filters.</p>}
      <ul className="items">
        {p.searches.map((item) => (
          <li key={item.name}>
            <button
              type="button"
              onClick={() => {
                const target = { ...clean(), ...item.value }
                const available = a.publicFilters(target)
                if (
                  available.owner !== target.owner ||
                  available.group !== target.group ||
                  (available.associations?.length ?? 0) !== (target.associations?.length ?? 0)
                ) {
                  a.notice(
                    'A group in this saved search is unavailable in the current catalog. Filters unchanged.',
                  )
                  return
                }
                a.filter(available)
                a.close()
              }}
            >
              {item.name}
            </button>
            <button
              type="button"
              className="icon"
              aria-label={`Delete search ${item.name}`}
              onClick={() => a.preferences({ searches: p.searches.filter((x) => x !== item) })}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

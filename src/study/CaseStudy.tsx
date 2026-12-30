import { provisional } from '../catalog/origins'
import { useMemo, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import { orbitTags } from '../physics/regimes'
import { attribution } from '../attribution'
import { count, utc } from '../core/policy'
import { clean } from '../core/filters'
import type { Entry } from '../shared'
import type { WorkProps } from '../ui/Workspace'

const bands = [
  [0, 300],
  [300, 500],
  [500, 700],
  [700, 1000],
  [1000, 2000],
] as const
function Perigees({ a, s }: WorkProps) {
  const mobileUnits = s.prefs.units === 'imperial'
  const f = mobileUnits ? 1 / 1.609344 : 1
  const values = useMemo(
    () =>
      bands.map(([lo, hi]) =>
        s.entries.reduce((n, e) => n + Number(e.perigee >= lo && e.perigee < hi), 0),
      ),
    [s.entries],
  )
  const max = Math.max(...values, 1)
  return (
    <section className="perigees">
      <div className="kicker">Your catalog · Minimum altitude</div>
      <h3>How low does each orbit go?</h3>
      {bands.map(([low, high], i) => (
        <button
          type="button"
          key={low}
          disabled={!values[i]}
          className="icon"
          onClick={() => a.showPopulation({ ...clean('all'), perigee: [low, high - 1e-9] })}
        >
          <span>
            {count(Math.round(low * f))}–{count(Math.round(high * f))} {mobileUnits ? 'mi' : 'km'}
          </span>
          <i>
            <b style={{ width: `${(100 * values[i]) / max}%` }} />
          </i>
          <strong>{count(values[i])}</strong>
          <ArrowUpRight size={15} />
        </button>
      ))}
      <p>
        Choose a mean perigee band to see its objects. Each range excludes its upper edge. These counts
        describe exposure to lower altitudes. Measuring drag also requires atmosphere, velocity and
        spacecraft data.
      </p>
    </section>
  )
}
function relevant(entries: Entry[], lesson: string, fragmentId?: string) {
  const payload = (name: RegExp) => entries.find((e) => e.category === 'Payload' && name.test(e.name))
  if (lesson === 'debris') {
    const fragment = fragmentId
      ? entries.find((e) => e.id === fragmentId && e.category === 'Debris')
      : undefined
    return fragment ?? entries.find((e) => e.category === 'Debris')
  }
  if (lesson === 'vehicles') return entries.find((e) => e.category === 'Rocket body')
  if (lesson === 'agencies') return payload(/^GOES[- ]?(18|19)\b/i)
  if (lesson === 'policy') return payload(/^LANDSAT/i)
  if (lesson === 'sectors' || lesson === 'treaty') return payload(/^STARLINK[- ]/i)
  return entries.find((e) => e.id === '25544' && e.category === 'Payload') ?? entries[0]
}
export function CaseStudy({ a, s, lesson }: WorkProps & { lesson: string }) {
  const fragmentId = (s.workspace?.page === 'guide' && s.workspace.fragmentId) || s.selected?.id
  const entry = useMemo(() => relevant(s.entries, lesson, fragmentId), [s.entries, lesson, fragmentId])
  const [field, explain] = useState(lesson === 'tracking' ? 2 : lesson === 'registration' ? 1 : 0)
  if (lesson === 'weather') return <Perigees a={a} s={s} />
  if (!entry || !s.manifest) return null
  const data = attribution(entry, s.manifest.kind)
  const kind = hardwareKind(entry)
  const temporary = s.manifest.kind === 'public' && provisional(entry)
  const code = temporary ? null : entry.designator
  const identity = code?.match(/^(\d{4})-(\d{3})([A-Z]+)$/)
  const notes = [
    data.note,
    temporary
      ? 'A provisional number helps analysts follow an object while they work out its identity. They may later reassign the number. It cannot reliably identify the same track in another catalog release.'
      : identity
        ? `${identity[1]} is the launch year. ${identity[2]} identifies the launch within that year and ${identity[3]} identifies this piece. The NORAD number ${entry.id} is a separate object identifier.`
        : 'The international designator normally links an object to its launch. The NORAD identifier follows this individual catalog entry.',
    'This element set describes the orbit at its epoch. A prediction at another time uses the propagation model. The fetch time describes when LEO to GEO received the data.',
  ]
  const role = data.organizationRole
  const fields = [
    [
      data.fragmentParent
        ? data.fragmentParent.kind === 'stage'
          ? 'Parent rocket stage'
          : 'Parent spacecraft'
        : role === 'vehicle'
          ? 'Launch vehicle'
          : role === 'mission'
            ? 'Mission'
            : 'Source',
      data.fragmentParent?.name ?? data.organization?.name ?? data.owner?.name ?? 'Unassigned',
    ],
    ['Designator', temporary ? 'Provisional' : (code ?? 'Unavailable')],
    ['Epoch', utc(entry.epoch)],
  ]
  return (
    <figure className="catalog-case">
      <figcaption className="kicker">Catalog example · {s.manifest.source}</figcaption>
      <div className="case-heading">
        <img alt="" src={hardwareImage(kind)} data-kind={kind} />
        <div>
          <h2>{entry.name}</h2>
          <p>
            {entry.category} · {temporary ? 'Provisional' : 'NORAD'} {entry.id}
          </p>
          <span className="orbit-tags">
            {orbitTags(entry).map((t) => (
              <b key={t}>{t}</b>
            ))}
          </span>
        </div>
      </div>
      <fieldset className="case-fields" aria-label="Read a catalog record">
        {fields.map(([label, value], i) => (
          <button type="button" key={label} aria-pressed={field === i} onClick={() => explain(i)}>
            <span>{label}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </fieldset>
      <p aria-live="polite">
        {field === 0 && data.lineage && <strong>{data.lineage}. </strong>}
        {notes[field]}
      </p>
      <button
        type="button"
        className="flat-link"
        onClick={() => {
          a.workspace()
          a.select({ id: entry.id, reveal: !a.visible(entry, s.entries.indexOf(entry)) })
        }}
      >
        Reveal object <ArrowUpRight size={15} />
      </button>
      {lesson === 'debris' && data.fragmentParent && (
        <button
          type="button"
          className="flat-link"
          onClick={() =>
            a.workspace({
              page: 'rankings',
              association: { by: 'parent', id: data.fragmentParent?.id ?? null },
            })
          }
        >
          {data.fragmentParent.kind === 'stage' ? 'Compare parent stages' : 'Compare parent spacecraft'}{' '}
          <ArrowUpRight size={15} />
        </button>
      )}
    </figure>
  )
}

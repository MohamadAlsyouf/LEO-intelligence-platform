import { ArrowUpRight, ChevronRight, Database, Globe2 } from 'lucide-react'
import { useMemo } from 'react'
import type { WorkProps } from '../ui/Workspace'
import { clean, type Filters } from '../core/filters'
import { hasOrbitTag, orbitInfo, orbitTags, type OrbitCode } from '../physics/regimes'
import { count } from '../core/policy'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import type { Entry } from '../shared'
import type { Lesson, StudyAction } from './lessons'
import type { Band } from './two-body'

const types: Partial<Record<StudyAction, OrbitCode>> = {
  leo: 'LEO',
  meo: 'MEO',
  geo: 'GEO',
  gso: 'GSO',
  polar: 'Polar',
  sso: 'SSO',
  heo: 'HEO',
}
const identifiers: Partial<Record<OrbitCode, string[]>> = {
  LEO: ['25544', '20580'],
  MEO: ['GPS', 'GALILEO'],
  SSO: ['39084', '49260'],
  Polar: ['NOAA', 'METOP'],
  GEO: ['GOES 18', 'GOES 19', 'HIMAWARI'],
  GSO: ['QZS', 'IRNSS'],
  HEO: ['MOLNIYA', 'MERIDIAN'],
}
function preferred(e: Entry, code: OrbitCode) {
  const list = identifiers[code] ?? []
  const i = list.findIndex((term) => term === e.id || e.name.startsWith(term))
  return i < 0 ? list.length : i
}
function orbitView(code: OrbitCode): Filters {
  return code === 'LEO' ? clean('leo') : { ...clean('all'), orbit: code }
}

export function StudyActivity({ a, s, item, band }: WorkProps & { item: Lesson; band?: Band }) {
  const activity = item.activity
  const target = activity.action
  const type = band ?? types[target]
  const category =
    target === 'debris'
      ? 'Debris'
      : item.chapter === 'launch' && target !== 'iss'
        ? 'Rocket body'
        : undefined
  const { entries, manifest } = s
  const fragmentId =
    target === 'debris' && s.workspace?.page === 'guide' ? s.workspace.fragmentId : undefined
  const match = useMemo(() => {
    let best = -1,
      score = Infinity,
      total = 0
    entries.forEach((entry, i) => {
      if (type && !hasOrbitTag(entry, type)) return
      if (category && entry.category !== category) return
      total++
      const importance = type ? preferred(entry, type) : 0
      const next = importance + (entry.id === fragmentId ? -100 : entry === s.selected ? -50 : 0)
      if (next < score) {
        score = next
        best = i
      }
    })
    return { best, total }
  }, [entries, type, category, s.selected, fragmentId])
  const sample = entries[match.best]
  const subject = sample && (category || type) ? sample : undefined
  const iss = a.population?.indices.get('25544')
  function inspect(entry: Entry, ground = false) {
    const i = a.population?.indices.get(entry.id)
    const reveal = i !== undefined && !a.visible(entry, i)
    a.workspace()
    a.select({ id: entry.id, reveal })
    if (ground) a.open('ground')
  }
  function perform() {
    if (target === 'iss' || target === 'ground') {
      const index = target === 'ground' && s.selected ? a.selectedIndex : iss
      const entry = index === undefined ? (entries[s.members.matches[0]] ?? entries[0]) : entries[index]
      if (!entry || (target === 'iss' && iss === undefined)) {
        a.workspace()
        a.open('sources')
        return
      }
      inspect(entry, target === 'ground')
    } else if (target === 'rankings') a.workspace({ page: 'rankings' })
    else if (target === 'all') a.showPopulation(clean('all'))
    else if (target === 'debris') {
      a.showPopulation({ ...clean('all'), categories: ['Debris'] })
      a.layer({ color: 'category' })
    } else if (target === 'filters' && category) {
      a.showPopulation({ ...clean('all'), categories: [category] })
      a.open('filters')
    } else if (
      target === 'altitude' ||
      target === 'filters' ||
      target === 'catalog' ||
      target === 'layers' ||
      target === 'sources'
    ) {
      a.workspace()
      if (target === 'altitude' && item.id === 'communications') a.showPopulation(clean('all'))
      a.open(target)
    } else if (types[target]) a.showPopulation(orbitView(types[target]))
  }
  const required = types[target]
  const missing =
    (target === 'iss' && iss === undefined) ||
    ((target === 'debris' || (target === 'filters' && category)) && !match.total) ||
    (required && (type === required ? !match.total : !entries.some((e) => hasOrbitTag(e, required))))
  const separate = type && type !== types[target]
  const kind = subject && hardwareKind(subject)
  const label = type ?? (category === 'Debris' ? 'debris' : category ? 'rocket bodies' : 'objects')
  return (
    <aside className="study-activity">
      <div className="activity-context">
        <div className="kicker">
          <Database size={14} /> In your catalog
        </div>
        <div className="study-count">
          <strong>{count(match.total)}</strong> {label}
        </div>
        <p className="small">
          {manifest?.kind === 'public' ? 'CelesTrak' : manifest?.source} ·{' '}
          {type || category ? `${count(entries.length)} loaded` : manifest?.coverage}
        </p>
        {type && <p>{orbitInfo[type].summary}</p>}
        {subject && kind && (
          <button type="button" className="example-object" onClick={() => inspect(subject)}>
            <img alt="" src={hardwareImage(kind)} data-kind={kind} />
            <span>
              <strong>{subject.name}</strong>
              <small>
                {subject.id} · {orbitTags(subject).join(' · ')}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        )}
        {separate && match.total > 0 && (
          <button type="button" className="flat-link" onClick={() => a.showPopulation(orbitView(type))}>
            View {type} on atlas <ArrowUpRight size={14} />
          </button>
        )}
        {subject && (
          <small className="activity-note">
            Opening an example reveals it through any filters. Counts include entries outside the
            modeling window.
          </small>
        )}
        {(type || category) && !match.total && (
          <p>No matching records in this catalog. You can switch sources or study the example here.</p>
        )}
      </div>
      <section className="activity-challenge">
        <h3>Try it on the atlas</h3>
        <p>{activity.text}</p>
        {missing ? (
          <>
            <p className="small">This example is unavailable in the current data.</p>
            <button
              type="button"
              onClick={() => {
                a.workspace()
                a.open('sources')
              }}
            >
              Choose a source <ArrowUpRight size={15} />
            </button>
          </>
        ) : (
          <button type="button" className="primary" onClick={perform}>
            <Globe2 size={16} />
            {activity.label}
          </button>
        )}
      </section>
    </aside>
  )
}

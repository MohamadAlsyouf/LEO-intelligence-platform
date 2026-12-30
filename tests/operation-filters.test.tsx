import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { OperationCode } from '../src/catalog/operations'
import type { Atlas, Model } from '../src/core/atlas'
import {
  activeFilters,
  clean,
  type Filters,
  membership,
  operationChoices,
  shownTypes,
  toggleType,
  withOperation,
} from '../src/core/filters'
import { DEMO_UTC, generated } from '../src/core/generate'
import {
  decodeScene,
  defaultLayers,
  defaults,
  encodeScene,
  filtersFrom,
  preferencesFrom,
  type SceneSpec,
} from '../src/core/preferences'
import { meanOrbit } from '../src/physics'
import type { Category, Entry } from '../src/shared'
import { FilterChips, Types } from '../src/ui/PopulationPanels'

const cases: [Category, OperationCode?][] = [
  ['Payload', '+'],
  ['Payload', 'B'],
  ['Payload', '-'],
  ['Payload', '?'],
  ['Payload'],
  ['Debris', '-'],
  ['Rocket body'],
  ['Unknown', '+'],
  ['Payload', '-'],
]
const entries: Entry[] = generated(cases.length).records.map((record, i) => {
  const [category, ops] = cases[i]
  return { ...record, ...meanOrbit(record), category, ops }
})
const heights = new Float64Array([400, 410, 420, 430, 440, 450, 460, 470, Number.NaN])
const all = clean('all')
const view = (filters: Filters) => membership(entries, heights, DEMO_UTC, filters)

describe('Payload status in the current view', () => {
  it.each([
    ['active', [0, 1]],
    ['inactive', [2]],
    ['unknown', [3, 4]],
  ] as const)('counts only matching, modeled payloads for %s', (operation, indices) => {
    const f = withOperation(all, operation)
    expect(activeFilters(f)).toBe(true)
    const m = view(f)
    expect(m.matches).toEqual(indices)
    expect(m.baseline).toEqual(indices)
    expect(m.categoryCounts).toEqual([indices.length, 0, 0, 0])
    expect(m.scopeCount).toBe(8)
    expect(m.invalid).toBe(1)
    expect(activeFilters(withOperation(f))).toBe(false)
    expect(view(withOperation(f)).matches).toEqual(view(all).matches)
  })

  it('enables payloads on selection and respects subsequent type edits', () => {
    const debris: Filters = { ...all, categories: ['Debris'] }
    const active = withOperation(debris, 'active')
    expect(active.categories).toEqual(['Debris', 'Payload'])
    expect(debris.categories).toEqual(['Debris'])
    expect(withOperation(active, 'inactive').categories).toEqual(active.categories)
    expect(view(active).matches).toEqual([0, 1])
    const hidden = view({ ...active, categories: ['Debris'] })
    expect(hidden.matches).toEqual([])
    expect(hidden.categoryCounts).toEqual([2, 0, 0, 0])
    expect(view({ ...withOperation(active), categories: ['Debris'] }).matches).toEqual([5])
  })

  it('makes a new object type visible when switching away from a payload status', () => {
    const f = withOperation(all, 'inactive')
    expect(shownTypes(f)).toEqual(['Payload'])
    const next = toggleType(f, 'Debris')
    expect(next.operation).toBeUndefined()
    expect(shownTypes(next)).toEqual(['Payload', 'Debris'])
    expect(view(next).matches).toContain(5)
  })
  it('uses the same status restriction for altitude previews and committed filters', () => {
    const f = withOperation(all, 'active')
    const preview = membership(entries, heights, DEMO_UTC, f, 'category', false, [400, 400])
    expect(preview.matches).toEqual([0])
    expect([...preview.mask]).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 0])
    const final = view({ ...f, altitude: [400, 400] })
    expect(preview.categoryCounts).toEqual(final.categoryCounts)
    expect(preview.matches).toEqual(final.matches)
  })

  it('shows the status chooser only for supported data or an applied filter', () => {
    const controls = (rows: Entry[], filters: Filters) => {
      const s = {
        entries: rows,
        filters,
        members: membership(rows, heights, DEMO_UTC, filters),
        prefs: defaults(),
        layers: defaultLayers(),
      } as Model
      const a = {} as Atlas
      return renderToStaticMarkup(
        <>
          <Types a={a} s={s} />
          <FilterChips a={a} s={s} />
        </>,
      )
    }
    const noStatus = entries.slice(4, 8)
    expect(controls(noStatus, all)).not.toContain('Payload status')
    const restored = controls(noStatus, withOperation(all, 'inactive'))
    expect(restored).toContain('Remove Payload status · Inactive')
    expect(restored).toContain('All payloads count as Unknown')
    const html = controls(entries, all)
    expect(html).toContain('Missing status counts as Unknown')
    for (const status of ['', ...operationChoices]) expect(html).toContain(`value="${status}"`)
  })
})

describe('Payload status in saved searches and public scenes', () => {
  it.each(operationChoices)('retains %s alongside other filters', (operation) => {
    const filters = withOperation({ ...all, orbit: 'LEO', owner: 'US' }, operation)
    const scene: SceneSpec = {
      v: 1,
      snapshot: 'ct-0123456789abcdef0123456789abcdef',
      t: DEMO_UTC,
      filters,
      frame: 'fixed',
      layers: defaultLayers(),
      units: 'metric',
    }
    const prefs = {
      ...defaults(),
      searches: [{ name: 'Test', value: filters }],
      scenes: [{ name: 'Test', value: scene }],
    }
    expect(preferencesFrom(prefs)).toEqual(prefs)
    expect(decodeScene(encodeScene(scene))).toEqual(scene)
  })

  it('accepts older searches and rejects invalid status values', () => {
    expect(filtersFrom(all)).toEqual(all)
    expect(filtersFrom(withOperation(all))).toEqual(all)
    for (const operation of [null, '', false, 1, 'all', '+', 'Active', 'other', ['active']])
      expect(() => filtersFrom({ ...all, operation })).toThrow()
  })
})

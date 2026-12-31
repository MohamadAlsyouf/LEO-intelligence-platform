import { describe, expect, it } from 'vitest'
import acronyms from '../src/study/content/acronyms.json'
import { searchAcronyms } from '../src/study/acronyms'
import { restoreProgress } from '../src/study/progress'

describe('Speaking My Language study cards', () => {
  it('groups both senses on a card and searches short forms, context and corrections', () => {
    expect(searchAcronyms('O.D.')).toHaveLength(1)
    expect(searchAcronyms('od')[0].meanings).toHaveLength(2)
    expect(searchAcronyms('orbit determination')[0].term).toBe('OD')
    expect(searchAcronyms('tracss')[0].term).toBe('TraCCS')
    expect(searchAcronyms('software designed')[0].term).toBe('SDR')
    expect(searchAcronyms(' ')).toHaveLength(41)
    expect(searchAcronyms('not in the handout')).toHaveLength(0)
  })
  it('restores only known, unique review terms', () => {
    const stored = JSON.stringify({ reviewTerms: ['IC', 'unknown', null, 'IC', 'CA'] })
    expect(restoreProgress(stored).reviewTerms).toEqual(['CA', 'IC'])
  })
  it('covers the four source tables, preserving capitalization and multiword terms', () => {
    const pages = [
      'SSA OD LEO ADR STM STC TLE CDM CA CA',
      'COLA OD RIC HBR PC TCA RRM LEOP SDA SDA UDL PoL',
      'RCS ASAT RPO HIO ROC USSF 18th SDS DOC TraCCS IC IC MOD PFISR',
      'MSR KSR CRSR AZSR WASR AWS NIDAS SDR SNR RTI',
    ]
    expect(acronyms).toHaveLength(45)
    expect(new Set(acronyms.map(({ term }) => term)).size).toBe(41)
    for (const [index, expected] of pages.entries()) {
      const entries = acronyms.filter(({ page }) => page === index + 1)
      expect(entries.map(({ term }) => term).join(' ')).toBe(expected)
    }
  })

  it('keeps the meanings of ambiguous acronyms distinct, with context for each', () => {
    const meanings = (term: string) => acronyms.filter((a) => a.term === term).map((a) => a.meaning)
    expect(meanings('CA')).toEqual(['Conjunction Assessment', 'Collision Avoidance'])
    expect(meanings('OD')).toEqual(['Orbital Debris', 'Orbit Determination'])
    expect(meanings('IC')).toEqual(['Intelligence Community', 'Integrated Circuit'])
    expect(meanings('SDA')).toEqual(['Space Domain Awareness', 'Space Development Agency'])
    for (const { term, meaning, context } of acronyms) {
      expect(meaning.trim(), term).not.toBe('')
      expect(context.trim(), term).not.toBe('')
    }
  })

  it('retains searchable handout wording and a reference for updated terminology', () => {
    const terms = [
      'Launch and Early Operations',
      'Satellite Development Agency',
      'TraCSS',
      'Midlands Space Radar',
      'Software-Designed Radio',
    ]
    for (const wording of terms) {
      const entry = acronyms.find(({ context }) => context.includes(wording))
      expect(entry?.source, wording).toMatch(/^https:\/\//)
    }
  })
})

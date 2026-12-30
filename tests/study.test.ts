import { describe, expect, it } from 'vitest'
import { chapters, getLesson, glossary, lessons, searchLessons } from '../src/study/lessons'

const ids = lessons.map(({ id }) => id)
const search = (query: string) => searchLessons(query).map(({ id }) => id)

describe('Space 101 reading paths', () => {
  it('groups all lessons in chapter order and preserves unique navigation targets', () => {
    const chapterIds = chapters.map(({ id }) => id)
    expect(chapterIds).toEqual(['orbits', 'missions', 'launch', 'environment', 'people', 'rules'])
    expect(Array.from(new Set(lessons.map(({ chapter }) => chapter)))).toEqual(chapterIds)
    expect(chapterIds.flatMap((id) => lessons.filter(({ chapter }) => chapter === id))).toEqual(lessons)
    expect(new Set(ids).size).toEqual(lessons.length)
    for (const lesson of lessons) expect(getLesson(lesson.id)).toBe(lesson)
    expect(getLesson('missing')).toBeUndefined()
  })

  it('covers the substantive PDF spreads using physical reader page numbers', () => {
    const pages = new Set(lessons.flatMap(({ pages }) => pages))
    expect([...pages].sort((a, b) => a - b)).toEqual(Array.from({ length: 13 }, (_, i) => i + 2))
    for (const lesson of lessons) {
      expect(lesson.pages.length).toBeGreaterThan(0)
      expect(lesson.pages).toEqual([...new Set(lesson.pages)].sort((a, b) => a - b))
    }
    expect(getLesson('geo')?.pages).toContain(9)
    expect(getLesson('spacecraft')?.pages).toContain(14)
    expect(getLesson('treaty')?.pages).toContain(8)
  })

  it('connects the course through valid, distinct related lessons', () => {
    const visited = new Set(['orbit'])
    for (const id of visited) {
      const related = getLesson(id)?.related ?? []
      expect(related.length, id).toBeGreaterThanOrEqual(2)
      expect(related).not.toContain(id)
      expect(new Set(related).size).toBe(related.length)
      for (const link of related) {
        expect(ids).toContain(link)
        visited.add(link)
      }
    }
    expect(visited).toEqual(new Set(ids))
  })

  it('supplies readable sections, an activity and direct reference links for every lesson', () => {
    for (const lesson of lessons) {
      const { title, summary, sections, activity, sources } = lesson
      expect(sections.length, lesson.id).toBeGreaterThanOrEqual(2)
      expect(sources.length, lesson.id).toBeGreaterThan(0)
      const copy = [
        title,
        summary,
        ...sections.flatMap((s) => [s.title, s.text]),
        activity.label,
        activity.text,
      ]
      for (const value of copy) expect(value.trim(), lesson.id).not.toBe('')
      for (const source of sources) {
        expect(source.title.trim()).not.toBe('')
        const url = new URL(source.url)
        expect(url.protocol).toBe('https:')
        expect(url.pathname).not.toBe('/')
        expect(url.username + url.password).toBe('')
      }
    }
    expect(getLesson('sso')?.activity.action).toBe('sso')
    expect(getLesson('debris')?.activity.action).toBe('debris')
    expect(getLesson('ground')?.activity.action).toBe('ground')
  })

  it('offers three distinct choices with a zero-based key and explanatory feedback', () => {
    const questions = new Set<string>()
    const positions = new Set<number>()
    for (const { id, quiz } of lessons) {
      expect(quiz.question, id).toMatch(/\?$/)
      expect(quiz.choices).toHaveLength(3)
      expect(new Set(quiz.choices.map((c) => c.trim())).size).toBe(3)
      expect(quiz.choices.every((c) => c.trim().length > 0)).toBe(true)
      expect(quiz.choices[quiz.answer], id).toBeTruthy()
      expect(quiz.explanation.trim().length, id).toBeGreaterThan(30)
      questions.add(quiz.question)
      positions.add(quiz.answer)
    }
    expect(questions.size).toBe(lessons.length)
    expect(positions).toEqual(new Set([0, 1, 2]))
  })
})

describe('Space 101 lookup', () => {
  it('covers the full page 14 acronym list and routes each glossary term to its lesson', () => {
    const key = new Set(glossary.map(({ term }) => term))
    const guide =
      'AFSPC AST DARPA DIA DOD DOE DOT FAA FCC NASA NGA NOAA NRO NSF SMDC USSPACECOM USSTRATCOM EAR GEO GPS GSO HEO ISS ITAR LAS LEO MEO SATCOM SLS SSA SSO STM'
    for (const acronym of guide.split(' ')) expect(key).toContain(acronym)
    expect(key.size).toBe(glossary.length)
    for (const { term, name, definition, lesson } of glossary) {
      expect(ids, term).toContain(lesson)
      expect(name.trim()).not.toBe('')
      expect(definition.trim()).not.toBe('')
      expect(search(term)[0], term).toBe(lesson)
      expect(search(name), name).toContain(lesson)
    }
  })

  it('finds normalized multi-word and partial terms across course and glossary text', () => {
    expect(search('  SuN‐synchronous  ')[0]).toBe('sso')
    expect(search('Kibō')).toContain('partners')
    expect(search('kinematics-not-in-index')).toEqual([])
    expect(search('inclinat polar')).toContain('polar')
    expect(search('20200 km')).toEqual(search('20,200 km'))
    expect(search('20,200 km')).toContain('meo')
    expect(search('Orbit families')).toEqual(
      lessons.filter((l) => l.chapter === 'orbits').map((l) => l.id),
    )
    expect(search('  ')).toEqual(ids)
    expect(search('  ').length).toBeGreaterThan(0)
  })

  it('prioritizes exact glossary terms and avoids substring matches inside unrelated words', () => {
    expect(search('g.p.s.')[0]).toBe('navigation')
    expect(search('R/B')).toEqual(['rocket'])
    expect(search('leo')).not.toContain('navigation')
    expect(search('ISS')).not.toContain('communications')
    expect(search('GP')).not.toContain('navigation')
    expect(search('GSO')[0]).toBe('geo')
    expect(search('GEO')[0]).toBe('geo')
    expect(search('Gravity ends below the station')).toEqual([])
  })
})

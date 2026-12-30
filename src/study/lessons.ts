import { environment } from './content/environment'
import { terms } from './content/glossary'
import { launch } from './content/launch'
import { missions } from './content/missions'
import { orbits } from './content/orbits'
import { people } from './content/people'
import { rules } from './content/rules'

export interface Chapter {
  id: string
  title: string
  summary: string
}

export type StudyAction =
  | 'iss'
  | 'ground'
  | 'altitude'
  | 'filters'
  | 'catalog'
  | 'layers'
  | 'sources'
  | 'rankings'
  | 'all'
  | 'debris'
  | 'leo'
  | 'meo'
  | 'geo'
  | 'gso'
  | 'polar'
  | 'sso'
  | 'heo'

export interface Lesson {
  id: string
  chapter: string
  title: string
  summary: string
  /** Physical PDF page numbers in the 2019 Space Foundation briefing book. */
  pages: number[]
  keywords: string[]
  sections: { title: string; text: string }[]
  activity: { action: StudyAction; label: string; text: string }
  quiz: {
    question: string
    choices: string[]
    /** Zero-based index of the correct choice. */
    answer: number
    explanation: string
  }
  related: string[]
  sources: { title: string; url: string }[]
}

export interface Term {
  term: string
  name: string
  definition: string
  lesson: string
}

export const chapters: readonly Chapter[] = [
  {
    id: 'orbits',
    title: 'Orbit families',
    summary: 'Read an orbit by its height, shape, tilt and timing.',
  },
  {
    id: 'missions',
    title: 'Satellite missions',
    summary: 'Follow a signal from the spacecraft to someone on Earth.',
  },
  { id: 'launch', title: 'Launch & flight', summary: 'Trace the handoff from rocket to spacecraft.' },
  {
    id: 'environment',
    title: 'Tracking & debris',
    summary: 'Explore what makes a prediction uncertain.',
  },
  {
    id: 'people',
    title: 'People & programs',
    summary: 'Meet the people who build, pay for and fly a mission.',
  },
  {
    id: 'rules',
    title: 'Policy & law',
    summary: 'Follow responsibility from a launch license to a UN registry.',
  },
]

export const lessons: readonly Lesson[] = [
  ...orbits,
  ...missions,
  ...launch,
  ...environment,
  ...people,
  ...rules,
]

export const glossary: readonly Term[] = terms

export function getLesson(id: string): Lesson | undefined {
  return lessons.find((lesson) => lesson.id === id)
}

function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/\br\/b\b/g, 'rb')
    .replace(/\b(?:[a-z]\.){2,}/g, (initials) => initials.replaceAll('.', ''))
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// Match acronyms as whole words so ISS doesn't match "mission", or LEO "Galileo".
const acronyms = new Set(
  glossary.filter(({ term }) => term === term.toUpperCase()).map(({ term }) => normalize(term)),
)

// Index only the teaching material. Quiz options can include misconceptions.
const searchIndex = lessons.map((lesson) => {
  const chapter = chapters.find(({ id }) => id === lesson.chapter)
  const vocabulary = glossary.filter(({ lesson: id }) => id === lesson.id)
  const aliases = [lesson.id, ...vocabulary.map(({ term }) => term)].map(normalize)
  const text = normalize(
    [
      ...aliases,
      chapter?.title,
      lesson.title,
      lesson.summary,
      ...lesson.keywords,
      ...lesson.sections.flatMap(({ title, text }) => [title, text]),
      ...vocabulary.flatMap(({ name, definition }) => [name, definition]),
    ].join(' '),
  )
  return { lesson, aliases, text: ` ${text} ` }
})

export function searchLessons(query: string): Lesson[] {
  const phrase = normalize(query)
  if (!phrase) return lessons.slice()
  const words = phrase.split(' ').map((word) => ` ${word}${acronyms.has(word) ? ' ' : ''}`)
  return searchIndex
    .filter(({ text }) => words.every((word) => text.includes(word)))
    .sort((a, b) => Number(b.aliases.includes(phrase)) - Number(a.aliases.includes(phrase)))
    .map(({ lesson }) => lesson)
}

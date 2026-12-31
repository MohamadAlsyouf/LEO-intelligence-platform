import { readStored } from '../core/legacy'
import { acronyms } from './acronyms'
import { getLesson, lessons } from './lessons'

export type Progress = {
  current: string
  comparison?: 'GSO' | 'GEO'
  saved: string[]
  reviewTerms?: string[]
  answers: Record<string, number>
}
export const progressKey = 'leo-to-geo.study.1'
export function startStudy(): Progress {
  return { current: lessons[0].id, saved: [], answers: {} }
}

// Keep only recognized lessons, orbit examples and answer indices. Object names,
// catalog data, observer coordinates and searches never enter this store.
export function restoreProgress(raw: string | null) {
  const progress = startStudy()
  if (!raw || raw.length > 4096) return progress
  let data: Partial<Progress> | null
  try {
    data = JSON.parse(raw)
  } catch {
    return progress
  }
  if (data?.current && getLesson(data.current)) progress.current = data.current
  if (progress.current === 'geo' && (data?.comparison === 'GSO' || data?.comparison === 'GEO'))
    progress.comparison = data.comparison
  const review = data?.reviewTerms
  if (Array.isArray(review)) {
    const terms = acronyms.map(({ term }) => term).filter((term) => review.includes(term))
    if (terms.length) progress.reviewTerms = terms
  }
  for (const { id, quiz } of lessons) {
    if (Array.isArray(data?.saved) && data.saved.includes(id)) progress.saved.push(id)
    const answer = data?.answers?.[id]
    if (answer !== undefined && Number.isInteger(answer) && answer >= 0 && answer < quiz.choices.length)
      progress.answers[id] = answer
  }
  return progress
}

export function readProgress() {
  try {
    return readStored(progressKey, restoreProgress)
  } catch {
    return startStudy()
  }
}
export function writeProgress(progress: Progress) {
  try {
    localStorage.setItem(progressKey, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

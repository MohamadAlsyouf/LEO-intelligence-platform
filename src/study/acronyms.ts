import entries from './content/acronyms.json'

// Keep alternate expansions on one card, including those on different pages.
const grouped = new Map<string, typeof entries>()
for (const entry of entries) {
  const meanings = grouped.get(entry.term) ?? []
  meanings.push(entry)
  grouped.set(entry.term, meanings)
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('.', '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const acronyms = Array.from(grouped, ([term, meanings]) => ({
  term,
  meanings,
  text: normalize([term, ...meanings.flatMap((m) => [m.meaning, m.context])].join(' ')),
})).sort((a, b) => a.term.localeCompare(b.term, 'en', { numeric: true }))
export type Acronym = (typeof acronyms)[number]
export const meaningCount = entries.length

export function searchAcronyms(query: string) {
  const key = normalize(query)
  if (!key) return acronyms
  const exact = acronyms.find(({ term }) => normalize(term) === key)
  if (exact) return [exact]
  const words = key.split(' ')
  return acronyms.filter(({ text }) => words.every((word) => text.includes(word)))
}

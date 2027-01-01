import { useState } from 'react'
import { ArrowUpRight, Bookmark, Check, ChevronDown, Layers, RotateCcw, Search } from 'lucide-react'
import { type Acronym, acronyms, meaningCount, searchAcronyms } from './acronyms'
import type { StudyProps } from './Practice'
import './acronyms.css'

type Props = Pick<StudyProps, 'progress' | 'change'> & { initialQuery: string }

function Meanings({ card, focus = false }: { card: Acronym; focus?: boolean }) {
  return (
    <dl
      className="acronym-meanings"
      tabIndex={focus ? -1 : undefined}
      ref={focus ? focusStudy : undefined}
    >
      {card.meanings.map(({ meaning, page, context, source }) => (
        <div key={meaning}>
          <dt>{meaning}</dt>
          <dd>
            {context}
            <div className="micro">
              Handout · p. {page}
              {source && (
                <a href={source} target="_blank" rel="noreferrer">
                  Check terminology <ArrowUpRight size={13} />
                </a>
              )}
            </div>
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Session({
  deck,
  mark,
  close,
}: {
  deck: Acronym[]
  mark: (term: string, review: boolean) => void
  close: () => void
}) {
  const [index, setIndex] = useState(0)
  const [revealed, reveal] = useState(false)
  const [missed, setMissed] = useState<Acronym[]>([])
  const [round, setRound] = useState(deck)
  const card = round[index]
  function next(review: boolean) {
    mark(card.term, review)
    if (review) setMissed([...missed, card])
    setIndex(index + 1)
    reveal(false)
  }
  return (
    <section className="acronym-session">
      <div className="review-heading">
        <span className="kicker">
          Acronyms · {Math.min(index + 1, round.length)} / {round.length}
        </span>
        <button type="button" className="flat-link" onClick={close}>
          Back to list
        </button>
      </div>
      <progress value={index} max={round.length} aria-label="Cards reviewed" />
      <div className="acronym-card">
        <h1 tabIndex={-1} key={index} ref={focusStudy}>
          {card?.term ?? 'Round complete'}
        </h1>
        {card ? (
          <>
            <p>
              {card.meanings.length > 1 ? 'Can you recall both meanings?' : 'What does this stand for?'}
            </p>
            {revealed ? (
              <>
                <Meanings card={card} focus />
                <div className="acronym-actions">
                  <button type="button" onClick={() => next(true)}>
                    <RotateCcw size={16} /> Review later
                  </button>
                  <button type="button" className="primary" onClick={() => next(false)}>
                    <Check size={17} /> Got it
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="primary" onClick={() => reveal(true)}>
                Show answer
              </button>
            )}
          </>
        ) : (
          <>
            <p>
              {round.length - missed.length} recalled · {missed.length} to review
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setRound(missed.length ? missed : deck)
                setMissed([])
                setIndex(0)
              }}
            >
              {missed.length ? 'Practice missed cards' : 'Study again'}
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function focusStudy(element: HTMLElement | null) {
  element?.focus()
}

export function Acronyms({ progress, change, initialQuery }: Props) {
  const [query, search] = useState(initialQuery)
  const [deck, study] = useState<Acronym[]>()
  const [filter, setFilter] = useState<'all' | 'multiple' | 'review'>('all')
  const flagged = progress.reviewTerms ?? []
  const results = searchAcronyms(query).filter(({ term, meanings }) =>
    filter === 'review' ? flagged.includes(term) : filter === 'multiple' ? meanings.length > 1 : true,
  )
  function mark(term: string, review: boolean) {
    const rest = flagged.filter((t) => t !== term)
    change({ reviewTerms: review ? [...rest, term] : rest })
  }
  if (deck) return <Session deck={deck} mark={mark} close={() => study(undefined)} />

  return (
    <section className="acronyms">
      <div className="kicker">LeoLabs · April 2024</div>
      <h1 tabIndex={-1} ref={focusStudy}>
        Acronyms
      </h1>
      <p>
        {acronyms.length} acronyms and {meaningCount} meanings from{' '}
        <cite>You Are Speaking My Language…</cite>
      </p>
      <div className="acronym-tools">
        <label className="study-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search acronyms and meanings"
            placeholder="Search acronyms and meanings"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="primary"
          disabled={!results.length}
          onClick={() => study(results)}
        >
          <Layers size={17} />
          Study {results.length} {results.length === 1 ? 'card' : 'cards'}
        </button>
      </div>
      <fieldset aria-label="Acronym filters" className="acronym-filters">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          All
        </button>
        <button type="button" aria-pressed={filter === 'multiple'} onClick={() => setFilter('multiple')}>
          Multiple meanings
        </button>
        <button type="button" aria-pressed={filter === 'review'} onClick={() => setFilter('review')}>
          To review ({flagged.length})
        </button>
      </fieldset>
      <div role="status" className="sr-only">
        {results.length} matching acronyms
      </div>
      {results.length ? (
        <ul className="acronym-list" aria-label="Acronym list">
          {results.map((card) => {
            const saved = flagged.includes(card.term)
            return (
              <li key={card.term}>
                <details>
                  <summary>
                    <b>{card.term}</b>
                    <span>{card.meanings.map((m) => m.meaning).join(' · ')}</span>
                    <ChevronDown size={16} />
                  </summary>
                  <Meanings card={card} />
                </details>
                <button
                  type="button"
                  className="icon"
                  aria-label={`Review ${card.term} later`}
                  title={saved ? 'Remove from review' : 'Save for review'}
                  aria-pressed={saved}
                  onClick={() => mark(card.term, !saved)}
                >
                  <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="acronym-empty">
          <p>
            {filter === 'review' && !flagged.length
              ? 'Bookmark an acronym to practice it here.'
              : 'No matching acronyms.'}
          </p>
          <button
            type="button"
            className="flat-link"
            onClick={() => {
              setFilter('all')
              search('')
            }}
          >
            Show all acronyms
          </button>
        </div>
      )}
    </section>
  )
}

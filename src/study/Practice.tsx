import { useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react'
import { glossary, lessons, type Lesson } from './lessons'
import type { Progress } from './progress'

export function Question({
  item,
  choice,
  pick,
}: {
  item: Lesson
  choice?: number
  pick: (i: number | undefined) => void
}) {
  const { question, choices, answer, explanation } = item.quiz
  const done = choice !== undefined
  const correct = choice === answer
  return (
    <section className="knowledge" aria-label="Knowledge check">
      <div className="kicker">Knowledge check</div>
      <h3>{question}</h3>
      <div className="quiz-choices">
        {choices.map((text, i) => {
          const selected = i === choice
          const success = done && i === answer
          return (
            <button
              key={text}
              type="button"
              aria-pressed={selected}
              data-result={success ? 'correct' : selected ? 'miss' : undefined}
              disabled={done}
              onClick={() => pick(i)}
            >
              <b>{String.fromCharCode(65 + i)}</b>
              <span>{text}</span>
              {success ? <Check size={17} /> : selected ? <X size={17} /> : null}
            </button>
          )
        })}
      </div>
      {done && (
        <div className="quiz-result" role="status">
          <strong>{correct ? 'Correct.' : 'Review the highlighted answer.'}</strong> {explanation}
          <button type="button" className="flat-link" onClick={() => pick(undefined)}>
            <RotateCcw size={15} />
            Try again
          </button>
        </div>
      )}
    </section>
  )
}

export type StudyMode = 'read' | 'review' | 'cards'
export type StudyProps = {
  progress: Progress
  open: (id: string) => void
  change: (patch: Partial<Progress>) => void
  mode: (next: StudyMode) => void
}
export function Review({ progress, change, open, mode }: StudyProps) {
  const missed = lessons.filter(
    (item) => progress.answers[item.id] !== undefined && progress.answers[item.id] !== item.quiz.answer,
  )
  const untouched = lessons.filter((item) => progress.answers[item.id] === undefined)
  const [collection, setCollection] = useState([...missed, ...untouched].map((item) => item.id))
  const [index, setIndex] = useState(0)
  const [confirm, ask] = useState(false)
  const current = lessons.find((item) => item.id === collection[index])
  const right = lessons.length - missed.length - untouched.length
  const last = index + 1 === collection.length
  return (
    <div className="study-review">
      <div className="kicker">Study session</div>
      <h1>Practice questions</h1>
      <div className="review-overview">
        <span>
          <b>{right}</b> Correct
        </span>
        <span>
          <b>{missed.length}</b> To review
        </span>
        <span>
          <b>{untouched.length}</b> Unanswered
        </span>
      </div>
      {current ? (
        <div className="review-content" key={current.id}>
          <div className="review-heading">
            <span className="micro">
              Question {index + 1} / {collection.length}
            </span>
            <button type="button" className="flat-link" onClick={() => open(current.id)}>
              Read lesson <ArrowRight size={15} />
            </button>
          </div>
          <Question
            item={current}
            choice={progress.answers[current.id]}
            pick={(value) => {
              const answers = { ...progress.answers }
              if (value === undefined) delete answers[current.id]
              else answers[current.id] = value
              change({ answers })
            }}
          />
          <button
            type="button"
            className="primary"
            disabled={progress.answers[current.id] === undefined}
            onClick={() => setIndex(index + 1)}
          >
            {last ? 'View results' : 'Next question'} <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <div className="review-finish">
          <h2>{right === lessons.length ? 'Every question answered correctly' : 'Session complete'}</h2>
          {missed.length > 0 && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                const answers = { ...progress.answers }
                for (const item of missed) delete answers[item.id]
                change({ answers })
                setCollection(missed.map((item) => item.id))
                setIndex(0)
              }}
            >
              Practice missed answers <ArrowRight size={16} />
            </button>
          )}
          <button type="button" onClick={() => mode('cards')}>
            Study flashcards
          </button>
        </div>
      )}
      <div className="review-reset">
        {confirm ? (
          <>
            <span>Clear your answers to all {lessons.length} questions?</span>
            <button type="button" onClick={() => ask(false)}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                change({ answers: {} })
                ask(false)
                setCollection(lessons.map((item) => item.id))
                setIndex(0)
              }}
            >
              Clear answers
            </button>
          </>
        ) : (
          <>
            <p className="small">
              Review prioritizes missed answers, then new questions. Saved lessons are kept separately.
            </p>
            <button type="button" className="flat-link" onClick={() => ask(true)}>
              Reset practice
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function Cards({ open, mode }: Pick<StudyProps, 'open' | 'mode'>) {
  const [index, setIndex] = useState(0)
  const [flipped, flip] = useState(false)
  const [deck, setDeck] = useState<readonly number[]>(() => glossary.map((_, i) => i))
  const [missed, setMissed] = useState<number[]>([])
  const card = glossary[deck[index]]
  const advance = (step: number) => {
    flip(false)
    setIndex((index + step + deck.length) % deck.length)
  }
  const changeDeck = (ids: readonly number[]) => {
    setDeck(ids)
    setIndex(0)
    flip(false)
  }
  return (
    <section className="study-cards">
      <div className="kicker">Recall practice</div>
      <h1>Flashcards</h1>
      <div className="review-heading">
        <span className="micro">
          Card {index + 1} / {deck.length}
        </span>
        <button
          type="button"
          className="flat-link"
          onClick={() => changeDeck(glossary.map((_, i) => i))}
        >
          All terms
        </button>
      </div>
      <button
        type="button"
        className="flashcard"
        aria-expanded={flipped}
        onClick={() => flip(!flipped)}
      >
        <strong>{card.term}</strong>
        {flipped ? (
          <>
            <b>{card.name !== card.term && card.name}</b>
            <span>{card.definition}</span>
          </>
        ) : (
          <span>Recall the meaning, then turn the card.</span>
        )}
        <small>
          <RotateCcw size={14} />
          {flipped ? 'Hide definition' : 'Show definition'}
        </small>
      </button>
      <div className="flash-tools">
        <button type="button" aria-label="Previous card" onClick={() => advance(-1)}>
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          onClick={() => {
            const ids = [...missed, deck[index]]
            setMissed([...new Set(ids)])
            advance(1)
          }}
        >
          Review later
        </button>
        <button type="button" className="primary" aria-label="Next card" onClick={() => advance(1)}>
          Next <ChevronRight size={17} />
        </button>
      </div>
      <div className="flash-links">
        <button type="button" className="flat-link" onClick={() => open(card.lesson)}>
          Related lesson <ArrowRight size={15} />
        </button>
        {missed.length > 0 && (
          <button
            type="button"
            className="flat-link"
            onClick={() => {
              changeDeck(missed)
              setMissed([])
            }}
          >
            Review {missed.length} flagged
          </button>
        )}
        <button type="button" className="flat-link" onClick={() => mode('review')}>
          Practice questions
        </button>
      </div>
    </section>
  )
}

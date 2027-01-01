import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookA,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  GraduationCap,
  Layers,
  Menu,
  Orbit,
  RadioTower,
  Rocket,
  Satellite,
  Scale,
  Search,
  Users,
  X,
} from 'lucide-react'
import type { WorkProps } from '../ui/Workspace'
import { chapters, getLesson, glossary, lessons, searchLessons, type Lesson } from './lessons'
import { readProgress, writeProgress, type Progress } from './progress'
import { Cards, Question, Review, type StudyMode, type StudyProps } from './Practice'
import { exampleFor, OrbitLab } from './OrbitLab'
import { lessonFor } from './orbit-lessons'
import { Acronyms } from './AcronymStudy'
import { searchAcronyms } from './acronyms'
import { Anatomy } from './Anatomy'
import { LinkGeometry } from './LinkGeometry'
import { StudyActivity } from './Activity'
import { CaseStudy } from './CaseStudy'
import './guide.css'

const icons = [Orbit, Satellite, Rocket, RadioTower, Users, Scale]
const chapterNumber = (item: Lesson) => chapters.findIndex((c) => c.id === item.chapter)
const isCorrect = (progress: Progress, l: Lesson) => progress.answers[l.id] === l.quiz.answer
const number = (n: number) => String(n).padStart(2, '0')
type Section = 'contents' | 'terms' | 'saved'
type Nav = StudyProps & {
  item: Lesson
  view: StudyMode
  section: Section
  setSection: (next: Section) => void
  chapter: string
  show: (chapter: string) => void
  q: string
  search: (query: string) => void
  collapse: () => void
  session: boolean
}
function Contents({
  item,
  view,
  progress,
  open,
  mode,
  collapse,
  section,
  setSection,
  session,
  chapter,
  show,
  q,
  search,
}: Nav) {
  const right = lessons.filter((l) => isCorrect(progress, l)).length
  const results = useMemo(() => searchLessons(q), [q])
  const matches = useMemo(() => searchAcronyms(q), [q])
  const terms = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/)
    if (!q.trim()) return glossary
    const exact = glossary.filter((t) => t.term.toLowerCase() === q.trim().toLowerCase())
    if (exact.length) return exact
    return glossary.filter((t) =>
      words.every((w) => `${t.term} ${t.name} ${t.definition}`.toLowerCase().includes(w)),
    )
  }, [q])
  const items = section === 'saved' ? results.filter((l) => progress.saved.includes(l.id)) : results
  function title(l: Lesson) {
    const here = view === 'read' && item.id === l.id
    const answered = progress.answers[l.id] !== undefined
    return (
      <button
        type="button"
        key={l.id}
        className="icon lesson-index"
        aria-current={here ? 'page' : undefined}
        onClick={() => open(l.id, q)}
      >
        <span>{l.title}</span>
        {answered && (
          <span
            role="img"
            aria-label={isCorrect(progress, l) ? 'Correct' : 'To review'}
            className={isCorrect(progress, l) ? 'done' : 'revisit'}
          >
            {isCorrect(progress, l) ? <Check size={14} /> : <i />}
          </span>
        )}
      </button>
    )
  }
  return (
    <div className="contents-inner">
      <div className="guide-title">
        <h2>Field guide</h2>
        <button type="button" className="icon guide-hide" aria-label="Close contents" onClick={collapse}>
          <X size={18} />
        </button>
      </div>
      <label className="study-search">
        <Search size={16} />
        <input
          aria-label="Search field guide"
          type="search"
          value={q}
          placeholder={section === 'terms' ? 'Search terms' : 'Search lessons and terms'}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <fieldset className="guide-sections" aria-label="Study resources">
        <button
          type="button"
          className="icon"
          aria-pressed={section === 'contents'}
          onClick={() => setSection('contents')}
        >
          Lessons
        </button>
        <button
          type="button"
          className="icon"
          aria-pressed={section === 'terms'}
          onClick={() => setSection('terms')}
        >
          Glossary
        </button>
        <button
          type="button"
          className="icon"
          aria-pressed={section === 'saved'}
          onClick={() => setSection('saved')}
        >
          <Bookmark size={13} />
          Saved
        </button>
      </fieldset>
      <div className="acronym-entry">
        <button
          type="button"
          className="icon acronym-link"
          aria-describedby="acronym-count"
          aria-current={view === 'acronyms' ? 'page' : undefined}
          onClick={() => mode('acronyms')}
        >
          <BookA size={17} />
          Acronyms
          <ChevronRight size={15} />
        </button>
        <span id="acronym-count">
          {matches.length}
          <span className="sr-only"> matching acronyms</span>
        </span>
      </div>
      <div className="guide-scroll" key={section}>
        {section === 'terms' ? (
          <>
            <button className="flat-link" type="button" onClick={() => mode('cards')}>
              <Layers size={15} />
              Practice {glossary.length} flashcards
            </button>
            <div className="vocabulary">
              {terms.map((t) => (
                <details key={t.term}>
                  <summary>
                    {t.term}
                    <ChevronDown size={14} />
                  </summary>
                  {t.name !== t.term && <strong>{t.name}</strong>}
                  <p>{t.definition}</p>
                  <button type="button" className="flat-link" onClick={() => open(t.lesson, t.term)}>
                    Read lesson <ArrowRight size={14} />
                  </button>
                </details>
              ))}
            </div>
            {!terms.length && <p className="small">No matching terms.</p>}
          </>
        ) : q.trim() || section === 'saved' ? (
          <>
            <p className="kicker">
              {items.length} {section === 'saved' ? 'saved' : 'matching'}{' '}
              {items.length === 1 ? 'lesson' : 'lessons'}
            </p>
            {items.map(title)}
            {!items.length && (
              <p className="small">
                {q.trim()
                  ? 'Try another topic or acronym.'
                  : 'Use the bookmark on a lesson to save it here.'}
              </p>
            )}
          </>
        ) : (
          chapters.map((c, i) => {
            const Icon = icons[i]
            const expanded = chapter === c.id
            const group = lessons.filter((l) => l.chapter === c.id)
            return (
              <section key={c.id} className="guide-chapter">
                <button
                  type="button"
                  className="icon chapter-head"
                  aria-expanded={expanded}
                  onClick={() => show(expanded ? '' : c.id)}
                >
                  <Icon size={17} />
                  {c.title}
                  <ChevronDown size={15} />
                </button>
                {expanded && <div className="chapter-lessons">{group.map(title)}</div>}
              </section>
            )
          })
        )}
      </div>
      <div className="guide-practice">
        <button
          type="button"
          className="review-button"
          aria-current={view === 'review' ? 'page' : undefined}
          onClick={() => mode('review')}
        >
          <GraduationCap size={18} />
          Practice questions <ChevronRight size={16} />
        </button>
        <div>
          <span>
            {right} of {lessons.length} correct
          </span>
          <span>{session ? 'This session' : 'Saved locally'}</span>
        </div>
        <progress aria-label="Correct answers" value={right} max={lessons.length} />
      </div>
    </div>
  )
}

function LessonPage({
  a,
  s,
  item,
  progress,
  open,
  change,
  mode,
}: WorkProps & StudyProps & { item: Lesson }) {
  const band = progress.comparison ?? exampleFor(item.id)
  const idx = lessons.indexOf(item)
  const group = chapterNumber(item)
  const pinned = progress.saved.includes(item.id)
  const orbits = group === 0
  const terms = glossary.filter((t) => t.lesson === item.id)
  const page = item.pages.length === 1 ? 'page ' : 'pages '
  const next = lessons[idx + 1]
  return (
    <div className="guide-layout">
      <article className="lesson-article">
        <div className="article-top">
          <div className="kicker">
            <span>{chapters[group].title}</span>
            <i />
            Lesson {number(idx + 1)} / {lessons.length}
          </div>
          <button
            type="button"
            className="icon save-lesson"
            aria-label={pinned ? 'Remove saved lesson' : 'Save lesson'}
            aria-pressed={pinned}
            title={pinned ? 'Remove saved lesson' : 'Save lesson'}
            onClick={() =>
              change({
                saved: pinned
                  ? progress.saved.filter((x) => x !== item.id)
                  : [...progress.saved, item.id],
              })
            }
          >
            <Bookmark size={18} fill={pinned ? 'currentColor' : 'none'} />
          </button>
        </div>
        <h1 aria-live="polite">{item.title}</h1>
        <p className="guide-lede">{item.summary}</p>
        {orbits ? (
          <OrbitLab band={band} change={(code) => open(lessonFor[code], code)} units={s.prefs.units} />
        ) : item.id === 'hardware' || item.id === 'rocket' ? (
          <Anatomy vehicle={item.id === 'hardware' ? 'satellite' : 'rocket'} />
        ) : item.chapter === 'missions' ? (
          <LinkGeometry lesson={item.id} units={s.prefs.units} />
        ) : (
          <CaseStudy a={a} s={s} lesson={item.id} />
        )}
        <div className="article-sections">
          {item.sections.map((section) => (
            <section key={section.title}>
              <h2>{section.title}</h2>
              <p>{section.text}</p>
            </section>
          ))}
        </div>
      </article>
      <div className="guide-context">
        <StudyActivity a={a} s={s} item={item} band={orbits ? band : undefined} />
        {terms.length > 0 && (
          <section className="lesson-terms">
            <div className="kicker">Key terms</div>
            {terms.map((t) => (
              <details key={t.term}>
                <summary>
                  {t.term} <ChevronDown size={15} />
                </summary>
                {t.name !== t.term && <strong>{t.name}</strong>}
                <p>{t.definition}</p>
              </details>
            ))}
          </section>
        )}
      </div>
      <div className="guide-after" key={item.id}>
        <Question
          item={item}
          choice={progress.answers[item.id]}
          pick={(choice) => {
            const answers = { ...progress.answers }
            if (choice === undefined) delete answers[item.id]
            else answers[item.id] = choice
            change({ answers })
          }}
        />
        <details className="guide-reading">
          <summary>
            <FileText size={16} />
            Sources &amp; further reading <ChevronDown size={16} />
          </summary>
          <p>
            Space Foundation, <em>The Space Briefing Book</em> (2019), PDF {page}
            {item.pages.join(', ')}. Program names and historical examples reflect their dates.
          </p>
          {item.sources.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
              {link.title} <ArrowUpRight size={14} />
            </a>
          ))}
        </details>
        <div className="related-links">
          <span className="kicker">Related</span>
          {item.related.map((id) => (
            <button key={id} className="flat-link" type="button" onClick={() => open(id)}>
              {getLesson(id)?.title}
            </button>
          ))}
        </div>
        <footer className="guide-footer">
          {idx > 0 ? (
            <button type="button" className="icon" onClick={() => open(lessons[idx - 1].id)}>
              <ChevronLeft size={17} />
              Previous
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button type="button" onClick={() => open(next.id)}>
              Next lesson <ChevronRight size={17} />
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => mode('review')}>
              Review answers <ArrowRight size={16} />
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

export default function Guide({ a, s, lesson, preserveFocus }: WorkProps & { lesson?: string }) {
  const [progress, setProgress] = useState<Progress>(() => {
    const saved = readProgress()
    if (!lesson || !getLesson(lesson)) return saved
    const comparison =
      lesson === 'geo' && s.workspace?.page === 'guide'
        ? (s.workspace.comparison ?? (saved.current === lesson ? saved.comparison : undefined))
        : undefined
    return { ...saved, current: lesson, comparison }
  })
  const [session, setSession] = useState(false)
  const [view, setView] = useState<StudyMode>('read')
  const [section, setSection] = useState<Section>('contents')
  const [nav, setNav] = useState(false)
  const menuOpener = useRef<HTMLButtonElement | null>(null)
  const main = useRef<HTMLDivElement>(null)
  const lastPage = useRef('')
  const scroll = useRef<HTMLDivElement>(null)
  const item = getLesson(progress.current) ?? lessons[0]
  const [chapter, show] = useState(item.chapter)
  const [q, search] = useState('')
  const [acronymSearch, startAcronymSearch] = useState({ query: '', version: 0 })
  function showMenu(button: HTMLButtonElement, tab: Section) {
    menuOpener.current = button
    setSection(tab)
    setNav(true)
  }
  const collapse = useCallback(() => {
    setNav(false)
  }, [])
  function change(patch: Partial<Progress>) {
    setProgress((previous) => ({ ...previous, ...patch }))
  }
  function mode(next: StudyMode) {
    // A guide search can open a matching set of cards. Searching within
    // those cards must not also filter the lesson and glossary menus.
    if (next === 'acronyms' && (view !== next || q.trim())) {
      // Repeating the same guide query should also leave an active deck
      // and replace any search the reader made inside the card list.
      startAcronymSearch(({ version }) => ({ query: q, version: version + 1 }))
      search('')
    }
    menuOpener.current = null
    setView(next)
    collapse()
  }
  function displayLesson(id: string, term?: string) {
    const next = getLesson(id)
    if (!next) return
    const code = term?.trim().toUpperCase()
    const comparison = code === 'GSO' || code === 'GEO' ? code : progress.comparison
    change({ current: id, comparison: id === 'geo' ? comparison : undefined })
    show(next.chapter)
    search('')
    setSection('contents')
    mode('read')
  }
  function open(id: string, term?: string) {
    displayLesson(id, term)
    if (id !== item.id && s.workspace?.page === 'guide')
      a.workspace({ ...s.workspace, lesson: id, comparison: undefined })
  }
  const followRoute = useEffectEvent((id?: string) => {
    if (id && getLesson(id)) {
      if (id !== item.id) displayLesson(id)
    } else a.rememberGuideLesson(item.id)
  })
  useLayoutEffect(() => {
    followRoute(lesson)
  }, [lesson])
  useEffect(() => {
    setSession(!writeProgress(progress))
  }, [progress])
  // Transfer focus during the layout change. A delayed frame can otherwise
  // steal the first key from a newly focused control in the lesson.
  useLayoutEffect(() => {
    const root = main.current
    if (!root) return
    scroll.current
      ?.querySelector('.chapter-lessons [aria-current]')
      ?.scrollIntoView({ block: 'nearest' })
    if (nav) {
      scroll.current?.querySelector<HTMLButtonElement>('.guide-hide')?.focus({ preventScroll: true })
      return
    }
    if (menuOpener.current) {
      menuOpener.current.focus({ preventScroll: true })
      menuOpener.current = null
      return
    }
    const page = view === 'acronyms' ? view + acronymSearch.version : view + item.id
    if (lastPage.current !== page) root.scrollTop = 0
    lastPage.current = page
    if (!root.querySelector('.lab-bands :focus') && !preserveFocus?.())
      root.focus({ preventScroll: true })
  }, [view, item.id, nav, preserveFocus, acronymSearch.version])
  useEffect(() => {
    if (!nav) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault()
        collapse()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [nav, collapse])
  const tools = { progress, open, change, mode }
  return (
    <div className="guide-shell" data-contents={nav}>
      <div className="guide-bar">
        <button
          type="button"
          className="icon"
          aria-current={view === 'read' ? 'page' : undefined}
          onClick={(e) => showMenu(e.currentTarget, 'contents')}
        >
          <Menu size={18} />
          Lessons
        </button>
        <button
          type="button"
          className="icon"
          aria-current={view === 'cards' ? 'page' : undefined}
          onClick={(e) => showMenu(e.currentTarget, 'terms')}
        >
          <BookOpen size={16} />
          Glossary
        </button>
        <button
          type="button"
          className="icon"
          aria-current={view === 'acronyms' ? 'page' : undefined}
          onClick={() => mode('acronyms')}
        >
          <BookA size={16} />
          Acronyms
        </button>
        <button
          type="button"
          className="icon"
          aria-current={view === 'review' ? 'page' : undefined}
          onClick={() => mode('review')}
        >
          <GraduationCap size={17} />
          Practice
        </button>
      </div>
      <nav aria-label="Field guide contents" ref={scroll} className="guide-menu">
        <Contents
          {...tools}
          item={item}
          view={view}
          section={section}
          setSection={setSection}
          chapter={chapter}
          show={show}
          q={q}
          search={search}
          session={session}
          collapse={collapse}
        />
      </nav>
      <div tabIndex={-1} ref={main} className="guide-main">
        {view !== 'read' && (
          <button type="button" className="flat-link read-again" onClick={() => open(item.id)}>
            <ArrowLeft size={16} />
            Return to lesson
          </button>
        )}
        {view === 'read' ? (
          <LessonPage
            a={a}
            s={s}
            {...tools}
            key={item.chapter === 'orbits' ? 'orbits' : item.id}
            item={item}
          />
        ) : view === 'acronyms' ? (
          <Acronyms
            key={acronymSearch.version}
            progress={progress}
            change={change}
            initialQuery={acronymSearch.query}
          />
        ) : view === 'review' ? (
          <Review {...tools} />
        ) : (
          <Cards {...tools} />
        )}
      </div>
    </div>
  )
}

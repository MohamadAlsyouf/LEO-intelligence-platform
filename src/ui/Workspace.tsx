import { BookOpen, ChartNoAxesColumn, Globe2, List, X } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { Wordmark } from '../controls/Wordmark'
import type { Atlas, Model, Workspace as Target } from '../core/atlas'
import { utc } from '../core/policy'
import { OnDemand, onDemand } from './onDemand'
import './workbench.css'

const Rankings = onDemand(() => import('./Rankings'))
const Directory = onDemand(async () => ({ default: (await import('./Directory')).Directory }))
const Guide = onDemand(() => import('../study/Guide'))
export type WorkProps = { a: Atlas; s: Model; preserveFocus?: () => boolean }
export default function Workspace({ a, s, target }: WorkProps & { target: Target }) {
  const root = useRef<HTMLDialogElement>(null)
  const pending = useRef<HTMLParagraphElement>(null)
  const navigated = useRef<Target | undefined>(undefined)
  const preserveFocus = useCallback(() => navigated.current === target, [target])
  // Keep the user's choice through every mount effect, including StrictMode
  // replay. The next deliberate action in the loaded view can move focus again.
  const resumeFocus = () => {
    if (!pending.current) navigated.current = undefined
  }
  const close = () => a.workspace()
  useLayoutEffect(() => {
    const dialog = root.current
    if (!dialog) return
    dialog.showModal()
    // When an already loaded page mounts with its dialog the descendants
    // could not receive focus until showModal made the dialog interactive.
    dialog
      .querySelector<HTMLElement>('.guide-main, .rank-top h1, .directory h1')
      ?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  const guide = target.page === 'guide'
  const directory = target.page === 'directory'
  const label = guide ? 'Field guide' : directory ? 'Object directory' : 'Rankings'
  const opening = (
    <p ref={pending} className="work-loading" role="status">
      Opening {label.toLowerCase()}…
    </p>
  )
  return (
    <dialog
      className="workspace"
      data-archived={Boolean(a.earlier) || undefined}
      ref={root}
      aria-label={label}
      onKeyDownCapture={resumeFocus}
      onPointerDownCapture={resumeFocus}
      onFocusCapture={(event) => {
        // If someone has already moved focus within the workspace during a
        // download, keep it there. The initial showModal focus comes from outside.
        if (
          pending.current &&
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        ) {
          navigated.current = target
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="work-header">
        <button
          type="button"
          className="icon work-brand"
          onClick={close}
          aria-label="LEO to GEO · Return to atlas"
        >
          <Wordmark />
        </button>
        <nav aria-label="Workspace" data-wide={!!s.manifest?.catalog}>
          <button
            type="button"
            className="icon"
            aria-current={target.page === 'rankings' ? 'page' : undefined}
            onClick={() => a.workspace({ page: 'rankings' })}
          >
            <ChartNoAxesColumn size={18} />
            Rankings
          </button>
          {s.manifest?.catalog && (
            <button
              type="button"
              className="icon"
              aria-current={directory ? 'page' : undefined}
              onClick={() => a.workspace({ page: 'directory' })}
            >
              <List size={18} />
              Directory
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-current={guide ? 'page' : undefined}
            onClick={() => a.workspace({ page: 'guide' })}
          >
            <BookOpen size={18} />
            Field guide
          </button>
        </nav>
        <button type="button" className="icon work-close" aria-label="Back to atlas" onClick={close}>
          <Globe2 size={16} />
          <span>Back to atlas</span>
          <X size={19} />
        </button>
      </div>
      {a.earlier && s.manifest && (
        <div className="work-edition">
          <strong>Earlier edition</strong>
          <time dateTime={new Date(s.manifest.generated).toISOString()}>
            {utc(s.manifest.generated)}
          </time>
        </div>
      )}
      {target.page === 'guide' ? (
        <OnDemand
          view={Guide}
          key={target.lesson}
          params={{ a, s, preserveFocus, lesson: target.lesson }}
        >
          {opening}
        </OnDemand>
      ) : target.page === 'directory' ? (
        <OnDemand
          view={Directory}
          params={{ a, s, preserveFocus, initialQuery: target.query }}
          key={s.revision}
        >
          {opening}
        </OnDemand>
      ) : (
        <OnDemand
          view={Rankings}
          key={JSON.stringify([s.revision, target.association])}
          params={{ a, s, preserveFocus, initial: target.association }}
        >
          {opening}
        </OnDemand>
      )}
    </dialog>
  )
}

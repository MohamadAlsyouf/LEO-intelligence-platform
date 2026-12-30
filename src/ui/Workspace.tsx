import { BookOpen, ChartNoAxesColumn, Globe2, List, X } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { Wordmark } from '../controls/Wordmark'
import type { Atlas, Model, Workspace as Target } from '../core/atlas'
import './workbench.css'

const Rankings = lazy(() => import('./Rankings'))
const Directory = lazy(() => import('./Directory').then(({ Directory }) => ({ default: Directory })))
const Guide = lazy(() => import('../study/Guide'))
export type WorkProps = { a: Atlas; s: Model }
export default function Workspace({ a, s, target }: WorkProps & { target: Target }) {
  const root = useRef<HTMLDialogElement>(null)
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
  return (
    <dialog
      className="workspace"
      ref={root}
      aria-label={label}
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
      <Suspense
        fallback={
          <p className="work-loading" role="status">
            Opening {label.toLowerCase()}…
          </p>
        }
      >
        {target.page === 'guide' ? (
          <Guide key={target.lesson} a={a} s={s} lesson={target.lesson} />
        ) : target.page === 'directory' ? (
          <Directory a={a} s={s} initialQuery={target.query} key={s.revision} />
        ) : (
          <Rankings
            key={JSON.stringify([s.revision, target.association])}
            a={a}
            s={s}
            initial={target.association}
          />
        )}
      </Suspense>
    </dialog>
  )
}

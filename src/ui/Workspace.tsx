import { BookOpen, ChartNoAxesColumn, Globe2, X } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import type { Atlas, Model, Workspace as Target } from '../core/atlas'
import './workbench.css'

const Rankings = lazy(() => import('./Rankings'))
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
    dialog.querySelector<HTMLElement>('.guide-main, .rank-top h1')?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])
  const guide = target.page === 'guide'
  return (
    <dialog
      className="workspace"
      ref={root}
      aria-label={guide ? 'Field guide' : 'Rankings'}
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
          aria-label="APSE · Return to atlas"
        >
          <img alt="" src="/apse.svg" />
          <span>APSE</span>
        </button>
        <nav aria-label="Workspace">
          <button
            type="button"
            className="icon"
            aria-current={!guide ? 'page' : undefined}
            onClick={() => a.workspace({ page: 'rankings' })}
          >
            <ChartNoAxesColumn size={18} />
            Rankings
          </button>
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
            Opening {guide ? 'field guide' : 'rankings'}…
          </p>
        }
      >
        {target.page === 'guide' ? (
          <Guide key={target.lesson} a={a} s={s} lesson={target.lesson} />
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

import { type ComponentType, type ReactNode, useLayoutEffect, useReducer } from 'react'
import type { Atlas } from '../core/atlas'

type View<P> = { read: () => ComponentType<P> | undefined; load: () => Promise<void> }

// Declare one descriptor per module. Request it only when the user opens a
// view, then render as soon as it arrives, without a nested Suspense delay.
export function onDemand<P>(load: () => Promise<{ default: ComponentType<P> }>): View<P> {
  let cached: ComponentType<P> | undefined
  return {
    read: () => cached,
    async load() {
      cached = (await load()).default
    },
  }
}

export function OnDemand<P extends { a: Atlas }>({
  view,
  params,
  children,
  panel,
}: {
  view: View<P>
  params: P
  children: ReactNode
  panel?: boolean
}) {
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  const atlas = params.a
  const Component = view.read()
  useLayoutEffect(() => {
    if (Component) return
    let active = true
    view.load().then(
      () => {
        if (active) refresh()
      },
      () => {
        if (!active) return
        if (panel) atlas.close()
        else atlas.workspace()
        atlas.notice('This view could not load. Check the local server and reload the page.', 8000)
      },
    )
    // A result may be cached for reopening, but must never move the user
    // back to a tab or selection that they have already left.
    return () => {
      active = false
    }
  }, [view, Component, atlas, panel])
  return Component ? <Component {...params} /> : children
}

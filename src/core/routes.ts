import type { Workspace } from './atlas'

export type Route = { workspace?: Workspace; object?: string }

// Shared with the production server. Unknown files must still get a real 404.
export function parsePath(path: string): Route | undefined {
  if (path === '/') return {}
  if (path === '/rankings' || path === '/directory')
    return { workspace: { page: path === '/rankings' ? 'rankings' : 'directory' } }
  const guide = /^\/guide(?:\/([a-z][a-z0-9-]{0,63}))?$/.exec(path)
  if (guide) return { workspace: { page: 'guide', lesson: guide[1] } }
  const object = /^\/object\/([1-9]\d{0,8})$/.exec(path)
  if (object) return { object: object[1] }
}

export function routePath({ workspace, object }: Route) {
  if (workspace?.page === 'guide' && workspace.lesson) return `/guide/${workspace.lesson}`
  if (workspace) return `/${workspace.page}`
  return object ? `/object/${object}` : '/'
}

import { BookOpen, ChartNoAxesColumn, List } from 'lucide-react'

const links = [
  ['rankings', 'Rankings', ChartNoAxesColumn],
  ['directory', 'Directory', List],
  ['guide', 'Field guide', BookOpen],
] as const

export type WorkspacePage = (typeof links)[number][0]

export function WorkspaceLinks({
  current,
  navigate,
}: {
  current?: WorkspacePage
  navigate: (page: WorkspacePage) => void
}) {
  return links.map(([page, label, Icon]) => (
    <button
      type="button"
      key={page}
      className="icon"
      aria-current={page === current ? 'page' : undefined}
      aria-label={label}
      title={label}
      onClick={() => navigate(page)}
    >
      <Icon size={18} />
      <span>{label}</span>
    </button>
  ))
}

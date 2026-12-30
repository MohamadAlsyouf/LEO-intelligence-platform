import './mission-history.css'
import { ArrowUpRight } from 'lucide-react'
import { historySource, missionHistory } from '../catalog/missionHistory'
import type { CatalogListing, GPRecord, Manifest } from '../shared'

export function MissionHistory({
  row,
  manifest,
}: {
  row: GPRecord | CatalogListing
  manifest?: Manifest | null
}) {
  const dates = missionHistory(row, manifest)
  if (!dates) return null
  return (
    <div className="mission-history">
      <p>
        <strong>End of contact · {dates.end}</strong>
      </p>
      <p>
        {dates.regular === dates.end
          ? 'GCAT dates the end of regular operations to the same day.'
          : `GCAT dates the end of regular operations to ${dates.regular}.`}{' '}
        Contact can end decades before a satellite leaves orbit.
      </p>
      <p>
        <a href={historySource.url} target="_blank" rel="noreferrer">
          J. McDowell · GCAT <ArrowUpRight size={13} />
        </a>
        {' · '}
        {historySource.edition}
        {' · '}
        <a href={historySource.license} target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
      </p>
    </div>
  )
}

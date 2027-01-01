import type { ReactNode } from 'react'
import type { WorkspacePage } from './WorkspaceLinks'
import type { Atlas } from '../core/atlas'
import type { Entry, Manifest, Panel, Sample, Selection, SheetSize, Units } from '../shared'

export interface HeaderProps {
  entries: readonly Entry[]
  visible: (entry: Entry, index: number) => boolean
  onSelect: (selection: Selection) => void
  onOpen: (panel: Panel) => void
  profile?: string
  panel?: Panel | null
  onHome?: () => void
  onWorkspace?: (page: WorkspacePage) => void
  onDirectory?: (query: string) => void
  onSearchChange?: (open: boolean) => void
}

export interface SeekProps {
  onFrame?: (paint: (t: number, sample: Sample | null) => void) => () => void
  onSeek: (t: number) => void
  onSeekStart?: () => void
  onSeekEnd?: () => void
}

export interface TransportProps extends SeekProps {
  t: number
  rate: number // signed, 0 = paused
  selectedRate: number // active speed, or the speed Play will resume
  reference: number // wall UTC on current data, anchor on fixed datasets
  resetLabel: string // Now, Reset demo or similar
  onRate: (rate: number) => void
  onToggle: () => void
  onReset: () => void
  samples?: readonly Sample[] // plotted for eclipse intervals
  eclipses?: readonly [number, number][]
  onWindow?: (start: number, end: number) => void
  orbit?: 'playing' | 'ended' | null
  onReturn?: () => void
  onExpand?: (expanded: boolean) => void
}

export interface PanelFrameProps {
  panel: Panel
  title: string
  onReveal?: () => void
  onClose: () => void
  back?: { title: string; action: () => void }
  onEscape?: () => void
  visit?: Atlas['panelVisit']
  children: ReactNode
  size?: SheetSize
  onSize?: (size: SheetSize) => void
}

export interface InspectorProps extends SeekProps {
  entry: Entry
  sample: Sample | null
  samples: readonly Sample[]
  t: number
  manifest: Manifest
  units: Units
  watched: boolean
  following: boolean
  groundTrack: boolean
  showPath?: boolean
  onWatch: () => void
  onFollow: () => void
  onGroundTrack: () => void
  onGround: () => void
  onOrbit?: () => void // omit when unsupported
  orbit?: 'playing' | 'ended' | null
  warning?: string
  sourceAge?: string
  onSource?: () => void
  dossier?: ReactNode
}

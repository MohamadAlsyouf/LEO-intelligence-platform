import { orbitTags } from '../physics/regimes'
import {
  BookOpen,
  ChartNoAxesColumn,
  ChevronRight,
  CircleUserRound,
  Layers,
  Search,
  Settings,
  Share2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { hardwareImage, hardwareKind } from '../scene/hardware'
import { searchIndex, searchMatches } from './search'
import type { HeaderProps } from './types'
import './header.css'

const brand = 'APSE'

function Wordmark() {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 52 34" fill="none">
        <g transform="rotate(-29 26 17)">
          <path
            fill="var(--orange)"
            fillRule="evenodd"
            d="M0 17a26 9.2 0 1 0 52 0 26 9.2 0 1 0-52 0M4 16.5a22 7.1 0 1 1 44 0 22 7.1 0 1 1-44 0"
          />
          <circle cx="42.4" cy="23.4" r="3.25" fill="var(--text)" stroke="var(--bg)" strokeWidth="1.5" />
        </g>
      </svg>
      <span>{brand}</span>
    </>
  )
}

function ObjectSearch({ entries, visible, onSelect, onOpen, onDirectory, onSearchChange }: HeaderProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const reveal = useRef<HTMLButtonElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const listId = useId()
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
  const index = useMemo(() => (open ? searchIndex(entries) : []), [entries, open])
  const results = useMemo(() => searchMatches(index, query), [index, query])
  const options = results.map(({ index, context }) => ({
    entry: entries[index],
    context,
    hidden: !visible(entries[index], index),
  }))
  const cursor = Math.min(active, options.length - 1)
  const focused = options[cursor]

  const dismiss = useCallback((restore = false) => {
    setOpen(false)
    setQuery('')
    setActive(0)
    if (!restore) return
    if (origin.current?.isConnected && origin.current !== document.body) {
      origin.current.focus({ preventScroll: true })
    } else if (trigger.current?.offsetWidth) {
      trigger.current.focus({ preventScroll: true })
    } else {
      field.current?.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    function shortcut(e: globalThis.KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || e.altKey || document.querySelector('dialog[open]'))
        return
      const target = e.target as HTMLElement | null
      const key = e.key.toLowerCase()
      const palette = (e.ctrlKey || e.metaKey) && key === 'k'
      const slash = key === '/' && !e.ctrlKey && !e.metaKey
      if (!palette && !(slash && !target?.closest('input,select,textarea,[contenteditable]'))) return
      e.preventDefault()
      if (!box.current?.contains(target)) origin.current = target
      setOpen(true)
      field.current?.select()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  useLayoutEffect(() => {
    if (open) field.current?.focus({ preventScroll: true })
  }, [open])

  useEffect(() => onSearchChange?.(open), [open, onSearchChange])
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!box.current?.contains(e.target as Node)) dismiss()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open, dismiss])

  function choose(i: number, explicit = false) {
    const option = options[i]
    if (!option) return
    if (option.hidden && !explicit) {
      setActive(i)
      requestAnimationFrame(() => reveal.current?.focus())
      return
    }
    dismiss()
    onSelect({ id: option.entry.id, reveal: option.hidden })
  }

  function onKey(e: KeyboardEvent<HTMLElement>) {
    if (!open || e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (e.target === reveal.current) field.current?.focus()
      else dismiss(true)
      return
    }
    if (e.target !== field.current) return
    if (!options.length) {
      if (e.key === 'Enter' && onDirectory) {
        e.preventDefault()
        dismiss()
        onDirectory(query)
      }
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      choose(cursor)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      setActive(next)
      document.getElementById(listId + next)?.scrollIntoView({ block: 'nearest' })
    }
  }

  return (
    <>
      <button
        type="button"
        className="icon ap-search-trigger"
        ref={trigger}
        onClick={() => {
          origin.current = trigger.current
          setOpen(true)
        }}
        aria-label="Search objects"
        aria-expanded={open}
      >
        <Search />
      </button>
      <search className="ap-search" ref={box} data-open={open} onKeyDown={onKey}>
        <label className="ap-query">
          <Search size={18} aria-hidden="true" />
          <input
            ref={field}
            type="text"
            role="combobox"
            aria-label="Search name or NORAD ID"
            placeholder="Search name or NORAD ID"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={128}
            aria-autocomplete="list"
            aria-expanded={open && options.length > 0}
            aria-controls={open && options.length ? listId : undefined}
            aria-activedescendant={focused ? listId + cursor : undefined}
            aria-keyshortcuts="Control+k Meta+k /"
            value={query}
            onFocus={(e) => {
              if (!open && e.relatedTarget instanceof HTMLElement) origin.current = e.relatedTarget
            }}
            onClick={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
              setOpen(true)
            }}
          />
          {!open && <kbd>{isMac ? '⌘ K' : 'Ctrl K'}</kbd>}
        </label>
        {open && (
          <>
            <button
              type="button"
              className="icon ap-search-close"
              aria-label="Close search"
              onClick={() => dismiss(true)}
            >
              <X size={18} />
            </button>
            <div className="ap-results">
              <div role="status" className={options.length ? 'sr-only' : 'ap-no-results'}>
                {!query.trim()
                  ? 'Try a name, international designator or NORAD ID.'
                  : options.length === 0
                    ? onDirectory
                      ? 'No matching orbits. Search all records, including history.'
                      : 'No objects match in the loaded catalog.'
                    : `Showing ${options.length}${options.length === 1 ? ' result.' : ' results.'}`}
              </div>
              {(!options.length || onDirectory) && (
                <button
                  type="button"
                  className="icon ap-browse"
                  onClick={() => {
                    dismiss()
                    if (onDirectory) onDirectory(query)
                    else onOpen('catalog')
                  }}
                >
                  {onDirectory ? 'Search full directory' : 'Browse catalog'} <ChevronRight size={16} />
                </button>
              )}
              {options.length > 0 && (
                <div id={listId} role="listbox" aria-label="Matching objects">
                  {options.map(({ entry, hidden, context }, i) => (
                    <button
                      type="button"
                      role="option"
                      tabIndex={-1}
                      id={listId + i}
                      key={entry.id}
                      aria-selected={i === cursor}
                      onClick={() => choose(i)}
                    >
                      <img
                        data-kind={hardwareKind(entry)}
                        src={hardwareImage(hardwareKind(entry))}
                        width="32"
                        height="32"
                        alt=""
                      />
                      <span>
                        <strong>{entry.name}</strong>
                        <small>
                          NORAD {entry.id} · {entry.category} · {orbitTags(entry)[0]}
                        </small>
                      </span>
                      <span className="ap-reason">
                        {context}
                        {hidden && <b>Filtered</b>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {focused?.hidden && (
                <div className="ap-reveal">
                  <span>Revealing this object clears filters.</span>
                  <button
                    type="button"
                    ref={reveal}
                    className="primary"
                    aria-label={`Reveal ${focused.entry.id} · ${focused.entry.name} and clear filters`}
                    onClick={() => choose(cursor, true)}
                  >
                    Reveal {focused.entry.id}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </search>
    </>
  )
}

export function Header(props: HeaderProps) {
  const { onOpen, onHome, profile, panel } = props
  return (
    <header className="ap-header">
      <div className="ap-start">
        {onHome ? (
          <button type="button" className="icon ap-brand" aria-label={`${brand} home`} onClick={onHome}>
            <Wordmark />
          </button>
        ) : (
          <span className="ap-brand">
            <Wordmark />
          </span>
        )}
        {props.onWorkspace && (
          <div className="ap-sections">
            <button
              className="icon"
              type="button"
              aria-label="Rankings"
              title="Rankings"
              onClick={() => props.onWorkspace?.('rankings')}
            >
              <ChartNoAxesColumn size={18} />
              <span>Rankings</span>
            </button>
            <button
              className="icon"
              type="button"
              aria-label="Field guide"
              title="Field guide"
              onClick={() => props.onWorkspace?.('guide')}
            >
              <BookOpen size={18} />
              <span>Field guide</span>
            </button>
          </div>
        )}
      </div>
      <ObjectSearch {...props} />
      <nav aria-label="Scene and profile">
        <button
          type="button"
          className="icon ap-desktop"
          aria-label="Share"
          title="Share"
          onClick={() => onOpen('share')}
          aria-expanded={panel === 'share'}
        >
          <Share2 />
        </button>
        <button
          type="button"
          className="icon ap-desktop"
          aria-label="Settings"
          title="Settings"
          onClick={() => onOpen('settings')}
          aria-expanded={panel === 'settings'}
        >
          <Settings />
        </button>
        <button
          type="button"
          className="icon ap-layers"
          aria-label="Layers"
          onClick={() => onOpen('layers')}
          aria-expanded={panel === 'layers'}
        >
          <Layers />
        </button>
        <button
          type="button"
          className="icon ap-profile"
          aria-label={`Profile · ${profile || 'Guest'}`}
          aria-expanded={panel === 'profile'}
          onClick={() => onOpen('profile')}
        >
          <CircleUserRound size={23} />
          <span>{profile || 'Guest'}</span>
        </button>
      </nav>
    </header>
  )
}

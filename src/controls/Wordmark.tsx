export function Wordmark() {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 52 34" fill="none">
        <g transform="rotate(-29 26 17)">
          <path
            fill="var(--accent)"
            fillRule="evenodd"
            d="M0 17a26 9.2 0 1 0 52 0 26 9.2 0 1 0-52 0M4 16.5a22 7.1 0 1 1 44 0 22 7.1 0 1 1-44 0"
          />
          <circle cx="42.4" cy="23.4" r="3.25" fill="var(--text)" stroke="var(--bg)" strokeWidth="1.5" />
        </g>
      </svg>
      <span>
        LEO <span className="brand-to">to</span> GEO
      </span>
    </>
  )
}

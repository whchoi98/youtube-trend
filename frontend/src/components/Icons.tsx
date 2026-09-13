/** 인라인 SVG 아이콘 — 전부 장식(aria-hidden). 색은 currentColor. */
const base = {
  width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export function SearchIcon() {
  return (
    <svg {...base}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

export function RefreshIcon() {
  return (
    <svg {...base}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

export function PaletteIcon() {
  return (
    <svg {...base}>
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-2 0-.6-.3-1-.6-1.4-.4-.4-.4-1.2.2-1.6h1.9A5.5 5.5 0 0 0 21 10.5C21 6.4 17 3 12 3Z" />
      <circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function BookmarkIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg {...base} fill={filled ? 'currentColor' : 'none'}>
      <path d="M6 3h12v18l-6-4-6 4V3Z" />
    </svg>
  )
}

export function ShareIcon() {
  return (
    <svg {...base}>
      <path d="M12 3v13" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  )
}

export function ArrowUpIcon() {
  return (
    <svg {...base} width={18} height={18}>
      <path d="M12 20V5" />
      <path d="m5 12 7-7 7 7" />
    </svg>
  )
}

export function KeyboardIcon() {
  return (
    <svg {...base}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
    </svg>
  )
}

export function CloseIcon() {
  return (
    <svg {...base}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

export function CompassIcon() {
  return <svg {...base}><circle cx="12" cy="12" r="9" /><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z" /></svg>
}

export function CompareIcon() {
  return <svg {...base}><path d="M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7" /></svg>
}

export function GridIcon() {
  return <svg {...base}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
}

export function TableIcon() {
  return <svg {...base}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></svg>
}

export function DownloadIcon() {
  return <svg {...base}><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
}

export function ArrowRightIcon() {
  return <svg {...base}><path d="M4 12h16m-6-6 6 6-6 6" /></svg>
}

export function HomeIcon() {
  return <svg {...base}><path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9" /></svg>
}

export function ChartIcon() {
  return <svg {...base}><path d="M3 3v18h18M6 15l4-5 4 3 6-8" /></svg>
}

export function ReportIcon() {
  return <svg {...base}><path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M9 12h6M9 16h6" /></svg>
}

export function FilterIcon() {
  return <svg {...base}><path d="M3 7h4m6 0h8M3 17h10m6 0h2" /><circle cx="10" cy="7" r="3" /><circle cx="16" cy="17" r="3" /></svg>
}

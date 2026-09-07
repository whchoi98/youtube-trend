import type { CategoryShare } from '../types'
import { categoricalPalette } from '../chartColors'

const LABEL_MIN_PCT = 8

/** Top30 분야 분포 — 세그먼트 바. 색은 정의 순서 슬롯(점유율 차트와 같은 팔레트),
 *  기타(id "")는 중립색이고 클릭할 수 없다. 세그먼트를 누르면 그 분야 TOP 20으로 간다. */
export function CategoryBar({ shares, activeId, onPick }: {
  shares: CategoryShare[]
  activeId: string | null
  onPick: (categoryId: string) => void
}) {
  const total = shares.reduce((s, c) => s + c.count, 0)
  if (total === 0) return null
  const palette = categoricalPalette()
  const colorOf = (i: number, id: string) => (id ? palette[i % palette.length] : 'var(--muted)')
  const present = shares.map((s, i) => ({ ...s, i })).filter((s) => s.count > 0)

  return (
    <div className="catbar" role="group" aria-label="급상승 Top30 분야 분포">
      <div className="catbar-head">
        <span className="catbar-title">분야 분포</span>
        <span className="catbar-sub">Top{total} 기준 · 누르면 그 분야 TOP 20</span>
      </div>
      <div className="catbar-track">
        {present.map((s) => {
          const pct = Math.round((s.count / total) * 100)
          const active = activeId !== null && s.id === activeId
          return (
            <button
              key={s.id || '__other'}
              type="button"
              className={active ? 'catbar-seg active' : 'catbar-seg'}
              style={{ flexGrow: s.count, background: colorOf(s.i, s.id) }}
              title={`${s.name} ${s.count}편 (${pct}%)`}
              aria-label={`${s.name} ${s.count}편, ${pct}퍼센트`}
              aria-pressed={active}
              disabled={!s.id}
              onClick={() => s.id && onPick(s.id)}
            >
              {pct >= LABEL_MIN_PCT && <span className="catbar-label">{s.name}</span>}
            </button>
          )
        })}
      </div>
      <div className="catbar-legend" aria-hidden="true">
        {present.map((s) => (
          <span key={s.id || '__other'} className="catbar-key">
            <i style={{ background: colorOf(s.i, s.id) }} />
            {s.name} <b>{s.count}</b>
          </span>
        ))}
      </div>
    </div>
  )
}

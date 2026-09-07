import type { RankPoint } from '../types'

const W = 64
const H = 18
const PAD = 2

/** 순위 스파크라인 — 최근 hours시간(API 계약 6시간) 순위를 한 줄로. 순위 1이 위다.
 *  로컬 범위(최소~최대 순위)로 세로축을 맞춰 한두 계단 변동도 보인다.
 *  색은 첫 점 대비 마지막 점: 상승(숫자 감소)=up, 하락=down, 동일=muted.
 *  x축은 점 순서다(빠진 시간은 접힌다) — 라벨의 기간은 점 개수가 아니라 hours다. */
export function Sparkline({ points, hours = 6 }: { points: RankPoint[]; hours?: number }) {
  const vals = points.filter((p): p is { ts: string; rank: number } => p.rank !== null)
  if (vals.length < 2) return null
  const n = vals.length
  const lo = Math.min(...vals.map((p) => p.rank))
  const hi = Math.max(...vals.map((p) => p.rank))
  const y = (r: number) => hi === lo ? H / 2 : PAD + ((r - lo) / (hi - lo)) * (H - PAD * 2)
  const x = (i: number) => PAD + (i / (n - 1)) * (W - PAD * 2)
  const d = vals.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`).join(' ')
  const first = vals[0].rank
  const last = vals[n - 1].rank
  const trend = last < first ? 'up' : last > first ? 'down' : 'flat'
  const label = trend === 'flat'
    ? `최근 ${hours}시간 ${last}위 유지`
    : `최근 ${hours}시간 ${first}위에서 ${last}위로`

  return (
    <svg
      className={`spark ${trend}`}
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={label}
    >
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(n - 1)} cy={y(last)} r="1.9" fill="currentColor" />
    </svg>
  )
}

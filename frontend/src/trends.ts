import type { TrendBucket } from './types'

/** 8분야 밖 카테고리를 묶는 계열 — 홈 분야 분포(categoryShares)의 '기타'와 같은 규칙. */
export const OTHER_ID = 'other'

export type ShareRow = { ts: string; entered: number | null; exited: number | null; [catId: string]: number | string | null }

/** 점유율 시계열을 스택 차트 행으로 바꾼다. ids는 분야 정의 순서이고 '기타'는 맨 뒤다. */
export function shareRows(series: TrendBucket[], known: string[]): { ids: string[]; rows: ShareRow[] } {
  const present = new Set<string>()
  const grouped = series.map((b) => {
    const shares: Record<string, number> = {}
    for (const [id, count] of Object.entries(b.shares)) {
      const key = known.includes(id) ? id : OTHER_ID
      shares[key] = (shares[key] ?? 0) + count
      present.add(key)
    }
    return shares
  })
  const ids = [...known, OTHER_ID].filter((id) => present.has(id))
  // 백엔드 shares는 그 시간대에 실제로 등장한 분야만 포함한다 — 빈 시간을 0으로 채우지
  // 않으면 스택 AreaChart가 끊긴다.
  const rows = series.map((b, i): ShareRow => ({
    ts: b.ts,
    entered: b.entered,
    exited: b.exited,
    ...Object.fromEntries(ids.map((id) => [id, grouped[i][id] ?? 0])),
  }))
  return { ids, rows }
}

/**
 * 지난 방문 이후 변화 — 마지막 방문 때 본 급상승 영상 id 집합을 저장해 두고
 * 재방문 시 새로 뜬 영상을 알려준다. 서버 상태가 아니라 기기 단위 기억이다.
 *
 * 기록은 "이번 방문(at/ids)"과 "그 전 방문(prevAt/prevIds)" 두 세대를 든다.
 * 같은 방문 안의 새로고침(SEEN_REFRESH_MS 이내)은 그 전 방문을 기준으로 다시
 * 비교하므로, 새로고침 한 번에 "지난 방문 이후" 행이 사라지지 않는다.
 */
export const SEEN_KEY = 'yt-seen'
export const SEEN_MAX_IDS = 60
export const SEEN_REFRESH_MS = 30 * 60_000

export interface Seen {
  at: string
  ids: string[]
  prevAt?: string
  prevIds?: string[]
}

export interface Baseline {
  at: string
  ids: string[]
}

function strList(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null
  return v.filter((x): x is string => typeof x === 'string' && x.length > 0)
}

export function parseSeen(raw: string | null): Seen | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    if (!v || typeof v.at !== 'string') return null
    const ids = strList(v.ids)
    if (!ids) return null
    const out: Seen = { at: v.at, ids }
    const prevIds = strList(v.prevIds)
    if (typeof v.prevAt === 'string' && prevIds) {
      out.prevAt = v.prevAt
      out.prevIds = prevIds
    }
    return out
  } catch {
    return null
  }
}

export function readSeen(): Seen | null {
  try {
    return parseSeen(localStorage.getItem(SEEN_KEY))
  } catch {
    return null
  }
}

export function writeSeen(seen: Seen): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({
      at: seen.at,
      ids: seen.ids.slice(0, SEEN_MAX_IDS),
      prevAt: seen.prevAt,
      prevIds: seen.prevIds?.slice(0, SEEN_MAX_IDS),
    }))
  } catch {
    // 저장 불가 — 다음 방문 비교만 불가능해진다
  }
}

/** 기준 집합에 없던 현재 id들(현재 순서 유지). 기준이 없으면(첫 방문) 빈 배열. */
export function diffNew(baseline: Baseline | null, current: string[]): string[] {
  if (!baseline) return []
  const seen = new Set(baseline.ids)
  return current.filter((id) => !seen.has(id))
}

/** 기준을 지금 시각으로 갱신해야 하는가 — 첫 방문이거나 마지막 기록이 충분히 오래됐을 때. */
export function shouldRefreshSeen(prev: Seen | null, nowMs: number): boolean {
  if (!prev) return true
  const at = Date.parse(prev.at)
  if (Number.isNaN(at)) return true
  return nowMs - at >= SEEN_REFRESH_MS
}

/** 방문 처리(순수). 비교 기준(baseline)과 저장할 새 기록(next, 없으면 null)을 돌려준다. */
export function visit(prev: Seen | null, ids: string[], nowMs: number): {
  baseline: Baseline | null
  next: Seen | null
} {
  if (prev && !shouldRefreshSeen(prev, nowMs)) {
    // 같은 방문의 재로드 — 그 전 방문을 기준으로 삼고 기록은 건드리지 않는다
    const baseline = prev.prevAt && prev.prevIds ? { at: prev.prevAt, ids: prev.prevIds } : null
    return { baseline, next: null }
  }
  const baseline = prev ? { at: prev.at, ids: prev.ids } : null
  return {
    baseline,
    next: { at: new Date(nowMs).toISOString(), ids, prevAt: prev?.at, prevIds: prev?.ids },
  }
}

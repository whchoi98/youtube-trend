import { useSyncExternalStore } from 'react'
import type { HomeCard } from './types'

/**
 * 관심 영상(북마크) — localStorage 개인화. 서버 계정이 없는 서비스라 기기
 * 단위로만 저장된다. 같은 탭은 커스텀 이벤트, 다른 탭은 storage 이벤트로
 * 동기화한다. 모든 저장소 접근은 실패해도 앱을 깨지 않는다(프라이빗 모드).
 *
 * 저장소를 쓸 수 없으면(프라이빗 모드·용량 초과·차단) 세션 메모리로 동작한다 —
 * 행은 정상적으로 나타나되 새로고침하면 사라지므로, 호출자가 `persisted`로
 * 사용자에게 알려야 한다.
 */
export interface Bookmark {
  videoId: string
  title: string
  channel: string
  thumbnail: string
  category: string
  /** Older bookmarks only retain the category name. */
  categoryId?: string
  /** YouTube Music 차트 유래 — 링크 분기 */
  music: boolean
  /** 실린 차트 id — 선택 추이를 차트 시계열로 그린다(없으면 null) */
  chartId: string | null
  savedAt: string
}

export interface ToggleResult {
  /** true=추가됨, false=제거됨 */
  saved: boolean
  /** localStorage에 기록됐는가 — false면 세션 메모리에만 있다 */
  persisted: boolean
}

export const BOOKMARKS_KEY = 'yt-bookmarks'
export const BOOKMARKS_MAX = 50
const EVT = 'yt-bookmarks-change'

function isBookmark(v: unknown): v is Bookmark {
  if (!v || typeof v !== 'object') return false
  const b = v as Record<string, unknown>
  return typeof b.videoId === 'string' && b.videoId.length > 0 && typeof b.title === 'string'
}

/** 원본 문자열 → 목록 파싱(손상된 항목은 버린다). */
export function parseBookmarks(raw: string | null): Bookmark[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter(isBookmark).map((b) => ({
      videoId: b.videoId,
      title: b.title,
      channel: typeof b.channel === 'string' ? b.channel : '',
      thumbnail: typeof b.thumbnail === 'string' ? b.thumbnail : '',
      category: typeof b.category === 'string' ? b.category : '',
      categoryId: typeof b.categoryId === 'string' && /^\d{1,3}$/.test(b.categoryId) ? b.categoryId : undefined,
      music: b.music === true,
      chartId: typeof b.chartId === 'string' && b.chartId ? b.chartId : null,
      savedAt: typeof b.savedAt === 'string' ? b.savedAt : '',
    }))
  } catch {
    return []
  }
}

// 저장소를 못 쓸 때의 세션 내 폴백. 한 번 폴백으로 넘어가면 그 세션은 메모리가
// 진실이다(저장소 값은 낡은 것이므로) — 다른 탭 동기화도 그 동안은 기대하지 않는다.
let memRaw: string | null = null

function readRaw(): string | null {
  if (memRaw !== null) return memRaw
  try {
    return localStorage.getItem(BOOKMARKS_KEY)
  } catch {
    return null
  }
}

function notify(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(EVT))
}

/** 목록을 기록한다. 반환값은 localStorage에 실제로 남았는가다. */
function write(list: Bookmark[]): boolean {
  const raw = JSON.stringify(list)
  let persisted = true
  try {
    localStorage.setItem(BOOKMARKS_KEY, raw)
    memRaw = null
  } catch {
    memRaw = raw
    persisted = false
  }
  notify()
  return persisted
}

export function readBookmarks(): Bookmark[] {
  return parseBookmarks(readRaw())
}

/** 목록에 추가하거나(최신이 앞) 이미 있으면 제거한다. */
export function toggleBookmark(card: HomeCard, music: boolean, chartId: string | null = null,
                               now = new Date()): ToggleResult {
  const list = readBookmarks()
  const idx = list.findIndex((b) => b.videoId === card.videoId)
  if (idx >= 0) {
    list.splice(idx, 1)
    return { saved: false, persisted: write(list) }
  }
  const next: Bookmark = {
    videoId: card.videoId, title: card.title, channel: card.channel,
    thumbnail: card.thumbnail, category: card.category, categoryId: card.categoryId,
    music: music || chartId !== null, chartId, savedAt: now.toISOString(),
  }
  return { saved: true, persisted: write([next, ...list].slice(0, BOOKMARKS_MAX)) }
}

export function removeBookmark(videoId: string): void {
  write(readBookmarks().filter((b) => b.videoId !== videoId))
}

// useSyncExternalStore는 스냅샷 참조가 바뀌지 않으면 재렌더하지 않는다 —
// 원본 문자열이 같으면 같은 배열을 돌려준다
let cacheRaw: string | null | undefined
let cacheList: Bookmark[] = []
function getSnapshot(): Bookmark[] {
  const raw = readRaw()
  if (raw !== cacheRaw) {
    cacheRaw = raw
    cacheList = parseBookmarks(raw)
  }
  return cacheList
}
function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVT, cb)
    window.removeEventListener('storage', cb)
  }
}

export function useBookmarks(): Bookmark[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => cacheList)
}

/** 테스트 전용 — 모듈 상태(메모리 폴백·스냅샷 캐시)를 비운다. */
export function __resetForTests(): void {
  memRaw = null
  cacheRaw = undefined
  cacheList = []
}

import type { Bookmark } from './bookmarks'
import type { CsvRows } from './csv'
import { indexHome, KR_RANK_KINDS as KR_KINDS, searchCards, type SearchEntry } from './search'
import type { HomeCard, HomeData, HomeRow } from './types'

export interface ExploreFilters {
  query: string
  source: string
  category: string
  momentum: 'all' | 'rising' | 'new'
  sort: 'rank' | 'velocity' | 'views' | 'recent' | 'saved'
  layout: 'grid' | 'table'
  savedOnly: boolean
}

export interface ExplorerEntry extends SearchEntry {
  sourceId: string
  sourceLabel: string
  savedAt: string | null
  /** A saved title can outlive its chart entry. Its current metrics are unknown. */
  available: boolean
}

export const DEFAULT_EXPLORE: ExploreFilters = {
  query: '', source: 'all', category: 'all', momentum: 'all',
  sort: 'rank', layout: 'grid', savedOnly: false,
}
export const EXPLORE_PAGE_SIZE = 24

const SOURCE_RE = /^(all|kr|music|global|spotlight|chart:[a-z][a-z0-9-]{0,19}|region:[A-Z]{2}|spotlight:[a-zA-Z0-9-]{1,40})$/

export function normalizeExplore(input: Partial<Record<keyof ExploreFilters, unknown>> = {}): ExploreFilters {
  const sort = input.sort
  return {
    query: typeof input.query === 'string' ? input.query.slice(0, 100) : '',
    source: typeof input.source === 'string' && SOURCE_RE.test(input.source) ? input.source : 'all',
    category: typeof input.category === 'string' && /^\d{1,3}$/.test(input.category) ? input.category : 'all',
    momentum: input.momentum === 'rising' || input.momentum === 'new' ? input.momentum : 'all',
    sort: sort === 'velocity' || sort === 'views' || sort === 'recent' || sort === 'saved' ? sort : 'rank',
    layout: input.layout === 'table' ? 'table' : 'grid',
    savedOnly: input.savedOnly === true || input.savedOnly === '1',
  }
}

function sourceId(row: HomeRow): string {
  if (row.kind === 'chart') return `chart:${row.chartId}`
  if (row.kind === 'region') return `region:${row.regionCode}`
  if (row.kind === 'spotlight') return `spotlight:${row.spotId}`
  if (row.kind === 'category') return `category:${row.categoryId}`
  return KR_KINDS.has(row.kind) ? 'kr' : row.kind
}

function matchesSource(row: HomeRow, source: string): boolean {
  if (source === 'all') return true
  if (source === 'kr') return KR_KINDS.has(row.kind)
  if (source === 'music') return row.kind === 'chart'
  if (source === 'global') return row.kind === 'region'
  if (source === 'spotlight') return row.kind === 'spotlight'
  return sourceId(row) === source
}

function priority(row: HomeRow): number {
  if (row.kind === 'top10') return 0
  if (KR_KINDS.has(row.kind)) return 1
  if (row.kind === 'chart') return 2
  if (row.kind === 'category') return 3
  if (row.kind === 'region') return 4
  return 5
}

export function cardFromBookmark(b: Bookmark): HomeCard {
  return {
    rank: 0, videoId: b.videoId, title: b.title, channel: b.channel,
    views: 0, likes: 0, category: b.category, categoryId: b.categoryId ?? '',
    thumbnail: b.thumbnail, publishedAt: '',
    baseline: null, prevRank: null, delta: null, viewsPerHour: null,
  }
}

function entryFor(data: HomeData, row: HomeRow, card: HomeCard, savedAt: string | null): ExplorerEntry {
  const entry = indexHome({ ...data, rows: [{ ...row, items: [card] }] })[0]
  return { ...entry, sourceId: sourceId(row), sourceLabel: KR_KINDS.has(row.kind) ? '한국 급상승' : row.title, savedAt, available: true }
}

const EMPTY_DATA: HomeData = {
  capturedAt: '', tagged: false, llmEnabled: false, insights: [], hero: null, rows: [], channels: null,
}

function restoreBookmarkCard(bookmark: Bookmark, feed: HomeData): HomeCard {
  const card = cardFromBookmark(bookmark)
  if (card.categoryId || !card.category) return card
  const categoryId = feed.categoryShares?.find(category => category.name === card.category && category.id)?.id
    ?? feed.rows.flatMap(row => row.items).find(item => item.category === card.category && item.categoryId)?.categoryId
  return categoryId ? { ...card, categoryId } : card
}

function archivedEntry(feed: HomeData, card: HomeCard, chartId: string | null, savedAt: string | null, music = false): ExplorerEntry {
  const archived: HomeCard = {
    ...card, rank: 0, views: 0, likes: 0, baseline: null, prevRank: null,
    delta: null, viewsPerHour: null, rankHistory: undefined,
  }
  const entry = entryFor(feed, { kind: 'bookmarks', title: '관심 보관함', items: [] }, archived, savedAt)
  return {
    ...entry, available: false, music: music || chartId !== null, chartId, rankKind: null,
    sourceId: chartId ? `chart:${chartId}` : 'saved',
    sourceLabel: chartId ? `YouTube Music · ${chartId}` : '저장한 영상',
  }
}

/** A detail link names a history scope. Missing scope data must not borrow another chart's metrics. */
export function resolveDetailEntry(
  data: HomeData | null, bookmarks: Bookmark[], videoId: string, chartId: string | null, fallback?: HomeCard,
): ExplorerEntry | undefined {
  const feed = data ?? EMPTY_DATA
  const saved = bookmarks.find(b => b.videoId === videoId && b.chartId === chartId)
  const rows = feed.rows.filter(row => chartId
    ? row.kind === 'chart' && row.chartId === chartId : row.kind !== 'chart')
    .slice().sort((a, b) => priority(a) - priority(b))
  for (const row of rows) {
    const card = row.items.find(c => c.videoId === videoId)
    if (card) return entryFor(feed, row, card, saved?.savedAt ?? null)
  }
  const remembered = saved ? restoreBookmarkCard(saved, feed)
    : fallback ?? feed.rows.flatMap(row => row.items).find(c => c.videoId === videoId)
  return remembered ? archivedEntry(feed, remembered, chartId, saved?.savedAt ?? null, saved?.music) : undefined
}

/** Filter sources before deduplication so a selected chart keeps its own rank. */
export function buildExplorerEntries(
  data: HomeData | null, bookmarks: Bookmark[], source = 'all', includeArchived = false,
): ExplorerEntry[] {
  const feed = data ?? EMPTY_DATA
  const saved = new Map(bookmarks.map(b => [b.videoId, b]))
  const byId = new Map<string, ExplorerEntry>()
  const rows = feed.rows.filter(row => matchesSource(row, source))
    .slice().sort((a, b) => priority(a) - priority(b))
  for (const row of rows) {
    for (const card of row.items) {
      if (!card.videoId) continue
      const hit = byId.get(card.videoId)
      if (hit) {
        if (!hit.sources.includes(row.title)) hit.sources.push(row.title)
      } else {
        byId.set(card.videoId, entryFor(feed, row, card, saved.get(card.videoId)?.savedAt ?? null))
      }
    }
  }
  if (includeArchived) {
    for (const b of bookmarks) {
      const matchingSource = source === 'all'
        || source === 'music' && (b.music || b.chartId !== null)
        || b.chartId !== null && source === `chart:${b.chartId}`
      if (!matchingSource) continue
      const row = b.chartId
        ? feed.rows.find(r => r.kind === 'chart' && r.chartId === b.chartId && r.items.some(c => c.videoId === b.videoId))
        : rows.find(r => r.kind !== 'chart' && r.items.some(c => c.videoId === b.videoId))
      const card = row?.items.find(c => c.videoId === b.videoId)
      if (row && card) {
        byId.set(b.videoId, entryFor(feed, row, card, b.savedAt))
      } else {
        byId.set(b.videoId, archivedEntry(feed, restoreBookmarkCard(b, feed), b.chartId, b.savedAt, b.music))
      }
    }
  }
  return [...byId.values()]
}

function descending(a: number | null, b: number | null): number {
  if (a === null || !Number.isFinite(a)) return b === null || !Number.isFinite(b) ? 0 : 1
  if (b === null || !Number.isFinite(b)) return -1
  return b - a
}

function timestamp(value: string | null): number | null {
  const t = value ? Date.parse(value) : NaN
  return Number.isFinite(t) ? t : null
}

export function filterExplorer(entries: ExplorerEntry[], filters: ExploreFilters): ExplorerEntry[] {
  const matches = filters.query.trim()
    ? new Set(searchCards(entries, filters.query, entries.length).map(e => e.card.videoId))
    : null
  const result = entries.filter(e => {
    if (matches && !matches.has(e.card.videoId)) return false
    if (filters.category !== 'all' && e.card.categoryId !== filters.category) return false
    if (filters.savedOnly && e.savedAt === null) return false
    if (filters.momentum === 'new' && (!e.available || e.card.baseline === null || e.card.prevRank !== null)) return false
    if (filters.momentum === 'rising' && (!e.available || e.card.delta === null || e.card.delta <= 0)) return false
    return true
  })
  return result.sort((a, b) => {
    let order = 0
    if (filters.sort === 'velocity') order = descending(a.available ? a.card.viewsPerHour : null, b.available ? b.card.viewsPerHour : null)
    else if (filters.sort === 'views') order = descending(a.available ? a.card.views : null, b.available ? b.card.views : null)
    else if (filters.sort === 'recent') order = descending(timestamp(a.card.publishedAt), timestamp(b.card.publishedAt))
    else if (filters.sort === 'saved') order = descending(timestamp(a.savedAt), timestamp(b.savedAt))
    else {
      const group = (e: ExplorerEntry) => !e.available ? 3 : e.rankKind === 'kr' ? 0 : e.rankKind === 'chart' ? 1 : 2
      order = group(a) - group(b)
        || a.sourceId.localeCompare(b.sourceId, 'ko')
        || descending(a.card.rank > 0 ? -a.card.rank : null, b.card.rank > 0 ? -b.card.rank : null)
    }
    return order || a.card.title.localeCompare(b.card.title, 'ko') || a.card.videoId.localeCompare(b.card.videoId)
  })
}

export function explorerCsvRows(entries: ExplorerEntry[]): CsvRows {
  return [
    ['영상 ID', '제목', '채널', '순위 출처', '순위', '조회수', '좋아요', '시간당 조회수 증가', '순위 변동', '카테고리', '업로드 시각', '저장 시각', '차트 ID', '영상 링크'],
    ...entries.map(e => [
      e.card.videoId, e.card.title, e.card.channel, e.sourceLabel,
      e.available && e.card.rank > 0 ? e.card.rank : null,
      e.available ? e.card.views : null, e.available ? e.card.likes : null,
      e.available ? e.card.viewsPerHour : null, e.available ? e.card.delta : null,
      e.card.category, e.card.publishedAt, e.savedAt, e.chartId,
      `https://${e.music ? 'music' : 'www'}.youtube.com/watch?v=${encodeURIComponent(e.card.videoId)}`,
    ]),
  ]
}

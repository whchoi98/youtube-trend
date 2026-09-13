import { describe, expect, it } from 'vitest'
import type { Bookmark } from './bookmarks'
import type { HomeCard, HomeData, HomeRow } from './types'
import {
  buildExplorerEntries, DEFAULT_EXPLORE, filterExplorer, normalizeExplore, explorerCsvRows, resolveDetailEntry,
} from './explorer'

function card(videoId: string, over: Partial<HomeCard> = {}): HomeCard {
  return {
    videoId, rank: 1, title: '서울의 밤', channel: '음악 채널', thumbnail: '',
    views: 1000, likes: 10, category: '음악', categoryId: '10',
    publishedAt: '2026-09-12T12:00:00Z', baseline: '2026-09-13T00',
    prevRank: 2, delta: 1, viewsPerHour: 50, ...over,
  }
}
const data = (rows: HomeRow[]): HomeData => ({
  capturedAt: '2026-09-13T01:00:00Z', tagged: false, llmEnabled: false,
  insights: [], hero: null, channels: [], rows,
})
const bookmark = (videoId: string, over: Partial<Bookmark> = {}): Bookmark => ({
  videoId, title: '저장한 영상', channel: '저장한 채널', thumbnail: '', category: '음악',
  music: false, chartId: null, savedAt: '2026-09-13T00:00:00Z', ...over,
})

describe('explorer provenance', () => {
  it('deduplicates by video while preserving Korean overall rank and searchable winning metadata', () => {
    const rows: HomeRow[] = [
      { kind: 'region', title: '미국', regionCode: 'US', items: [card('video000001', { rank: 1, title: 'Old' })] },
      { kind: 'chart', title: '인기곡', chartId: 'songs', items: [card('video000001', { rank: 2 })] },
      { kind: 'top10', title: '한국 급상승', items: [card('video000001', { rank: 14, title: '새로운 서울' })] },
    ]
    const entries = buildExplorerEntries(data(rows), [], 'all')
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ rankKind: 'kr', music: false, chartId: null, sourceLabel: '한국 급상승', card: { rank: 14 } })
    expect(filterExplorer(entries, { ...DEFAULT_EXPLORE, query: '새로운' })).toHaveLength(1)
  })

  it('keeps the selected music chart context even if the same video is ranked in Korea', () => {
    const feed = data([
      { kind: 'top10', title: '한국 급상승', items: [card('video000001', { rank: 14 })] },
      { kind: 'chart', title: '인기곡', chartId: 'songs', items: [card('video000001', { rank: 2 })] },
    ])
    expect(buildExplorerEntries(feed, [], 'chart:songs')[0]).toMatchObject({
      rankKind: 'chart', chartId: 'songs', music: true, card: { rank: 2 },
    })
  })

  it('does not expose a country or category rank as a Korean overall rank', () => {
    const entries = buildExplorerEntries(data([
      { kind: 'region', title: '일본 급상승', regionCode: 'JP', items: [card('video000001')] },
    ]), [], 'all')
    expect(entries[0]).toMatchObject({ rankKind: null, sourceLabel: '일본 급상승' })
  })

  it('restores archived bookmarks without inventing current metrics', () => {
    const entries = buildExplorerEntries(data([]), [bookmark('video000001')], 'all', true)
    expect(entries[0]).toMatchObject({ available: false, savedAt: '2026-09-13T00:00:00Z', card: { rank: 0 } })
    const rows = explorerCsvRows(entries)
    expect(rows[1].slice(4, 8)).toEqual([null, null, null, null])
    expect(buildExplorerEntries(data([]), [bookmark('video000001')], 'all')).toEqual([])
  })

  it('uses saved chart context in the library and preserves its archive status after chart exit', () => {
    const feed = data([{ kind: 'top10', title: '한국 급상승', items: [card('video000001')] }])
    const entries = buildExplorerEntries(feed, [bookmark('video000001', { chartId: 'songs', music: true })], 'all', true)
    expect(entries[0]).toMatchObject({ chartId: 'songs', music: true, available: false, card: { rank: 0 } })
  })

  it('never borrows a Korean rank for an archived music-chart detail', () => {
    const feed = data([{ kind: 'top10', title: '한국 급상승', items: [card('video000001', { rank: 7 })] }])
    const entry = resolveDetailEntry(feed, [bookmark('video000001', { chartId: 'songs', music: true })], 'video000001', 'songs')
    expect(entry).toMatchObject({ available: false, music: true, chartId: 'songs', card: { rank: 0, views: 0, baseline: null } })
  })

  it('keeps non-music detail provenance when a video also appears on a music chart', () => {
    const feed = data([
      { kind: 'chart', title: '인기곡', chartId: 'songs', items: [card('video000001', { rank: 1 })] },
      { kind: 'region', title: '미국 급상승', regionCode: 'US', items: [card('video000001', { rank: 4 })] },
    ])
    expect(resolveDetailEntry(feed, [], 'video000001', null)).toMatchObject({
      sourceLabel: '미국 급상승', music: false, chartId: null, card: { rank: 4 },
    })
  })

  it('uses stored chart metadata on an archived shared selection even without a bookmark', () => {
    const feed = data([{ kind: 'top10', title: '한국 급상승', items: [card('video000001')] }])
    expect(resolveDetailEntry(feed, [], 'video000001', 'songs')).toMatchObject({
      available: false, card: { title: '서울의 밤', rank: 0, viewsPerHour: null },
    })
  })

  it.each(['topic', 'vibe'] as const)('retains KR ranks outside the Top20 from %s rows ahead of category-local ranks', kind => {
    const first20 = Array.from({ length: 20 }, (_, i) => card(`video${String(i + 1).padStart(6, '0')}`, { rank: i + 1 }))
    const last = card('video000021', { rank: 21 })
    const feed = data([
      { kind: 'top10', title: '지금 한국 급상승 TOP 10', items: first20 },
      { kind: 'category', title: '음악', categoryId: '10', items: [{ ...last, rank: 2 }] },
      { kind, title: '#음악', items: [first20[0], first20[1], last] },
    ])
    const all = buildExplorerEntries(feed, [], 'all')
    expect(all.find(e => e.card.videoId === last.videoId)).toMatchObject({
      rankKind: 'kr', sourceId: 'kr', sourceLabel: '한국 급상승', card: { rank: 21 },
    })
    expect(buildExplorerEntries(feed, [], 'kr')).toHaveLength(21)
  })

  it('sorts all Korean ranks numerically across Top20 and climb rows', () => {
    const feed = data([
      { kind: 'top10', title: '지금 한국 급상승 TOP 10', items: [card('video000001', { rank: 1 }), card('video000020', { rank: 20 })] },
      { kind: 'climb', title: '순위 역주행', items: [card('video000021', { rank: 21 }), card('video000022', { rank: 22 })] },
    ])
    expect(filterExplorer(buildExplorerEntries(feed, [], 'kr'), DEFAULT_EXPLORE).map(e => e.card.rank))
      .toEqual([1, 20, 21, 22])
  })

  it.each(['music', 'chart:songs'])('retains archived music under matching source %s even without a home response', source => {
    const entries = buildExplorerEntries(null, [bookmark('video000001', { music: true, chartId: 'songs' })], source, true)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ available: false, chartId: 'songs' })
    expect(buildExplorerEntries(null, [bookmark('video000001', { music: true, chartId: 'songs' })], 'chart:live', true)).toEqual([])
  })

  it('recovers legacy bookmark categories from the known category catalog', () => {
    const feed = { ...data([]), categoryShares: [{ id: '10', name: '음악', count: 0 }] }
    const entries = buildExplorerEntries(feed, [bookmark('video000001')], 'all', true)
    expect(filterExplorer(entries, { ...DEFAULT_EXPLORE, savedOnly: true, category: '10' })).toHaveLength(1)
  })
})

describe('explorer filters', () => {
  const entries = () => buildExplorerEntries(data([
    { kind: 'top10', title: '한국 급상승', items: [
      card('video000001', { viewsPerHour: null, delta: null, baseline: null, prevRank: null }),
      card('video000002', { title: '서울 여행', viewsPerHour: 0, delta: 0 }),
      card('video000003', { viewsPerHour: 100, prevRank: null, delta: null, categoryId: '20', category: '게임' }),
      card('video000004', { viewsPerHour: -20, delta: -2 }),
    ] },
  ]), [bookmark('video000002')], 'all')

  it('combines initial-consonant search, category and bookmark filters', () => {
    const result = filterExplorer(entries(), { ...DEFAULT_EXPLORE, query: 'ㅅㅇ', category: '10', savedOnly: true })
    expect(result.map(e => e.card.videoId)).toEqual(['video000002'])
  })

  it('distinguishes first entries from missing baselines', () => {
    expect(filterExplorer(entries(), { ...DEFAULT_EXPLORE, momentum: 'new' }).map(e => e.card.videoId)).toEqual(['video000003'])
  })

  it('keeps zero and negative measurements ahead of unknown velocity', () => {
    expect(filterExplorer(entries(), { ...DEFAULT_EXPLORE, sort: 'velocity' }).map(e => e.card.videoId))
      .toEqual(['video000003', 'video000002', 'video000004', 'video000001'])
  })

  it('does not mutate the source while sorting', () => {
    const source = entries()
    const order = source.map(e => e.card.videoId)
    filterExplorer(source, { ...DEFAULT_EXPLORE, sort: 'velocity' })
    expect(source.map(e => e.card.videoId)).toEqual(order)
  })

  it('normalizes untrusted URL filters and limits query length', () => {
    expect(normalizeExplore({ sort: 'bad', layout: 'bad', momentum: 'bad', source: '<script>', category: '../10' }))
      .toEqual(DEFAULT_EXPLORE)
    expect(normalizeExplore({ query: 'a'.repeat(300), savedOnly: true }).query).toHaveLength(100)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  comparisonCsvRows, comparisonHistoryUrl, comparisonKey, comparisonWindow,
  mergeComparisonSeries, prepareComparisonSeries, resolveComparisonMetadata,
  uniqueComparisons,
} from './comparison'
import type { ComparisonSelection } from './comparison'
import type { SearchEntry } from './search'
import type { HomeCard } from './types'
import { createComparisonLoader } from './useComparison'

const HOUR = 3_600_000
const UNTIL = Date.parse('2026-09-13T12:00:00Z')
const WINDOW = { since: UNTIL - 24 * HOUR, until: UNTIL }
const VIDEO: ComparisonSelection = { videoId: 'video01', chartId: null }
const SONG: ComparisonSelection = { videoId: 'video01', chartId: 'songs' }
const point = (hour: string, views: number | null, rank: number | null = 4) =>
  ({ ts: `2026-09-13T${hour}`, views, rank })

function entry(
  selection: ComparisonSelection,
  rankKind: SearchEntry['rankKind'],
  title: string,
): SearchEntry {
  const card: HomeCard = {
    videoId: selection.videoId, title, channel: '테스트 채널', rank: 1, views: 999,
    likes: 0, category: '음악', categoryId: '10', thumbnail: '', publishedAt: '',
    baseline: null, prevRank: null, delta: null, viewsPerHour: null,
  }
  return {
    card, chartId: selection.chartId, rankKind, music: selection.chartId !== null,
    sources: [title], titleN: title, channelN: '', extraN: '', titleCho: '', channelCho: '',
  }
}

describe('comparison identity and history source', () => {
  it('keeps the same video in different charts distinct and caps unique selections at four', () => {
    const songs2 = { ...SONG, chartId: 'videos' }
    const other = { videoId: 'video02', chartId: null }
    const fifth = { videoId: 'video03', chartId: null }
    expect(uniqueComparisons([VIDEO, { ...VIDEO }, SONG, songs2, other, fifth]))
      .toEqual([VIDEO, SONG, songs2, other])
    expect(new Set([VIDEO, SONG, songs2].map(comparisonKey)).size).toBe(3)
    expect(comparisonKey({ chartId: null, videoId: 'video01' })).toBe(comparisonKey(VIDEO))
  })

  it('does not collide when IDs contain a key separator or a scope name', () => {
    expect(comparisonKey({ videoId: 'a:b', chartId: 'c' }))
      .not.toBe(comparisonKey({ videoId: 'a', chartId: 'b:c' }))
    expect(comparisonKey(VIDEO)).not.toBe(comparisonKey({ ...VIDEO, chartId: 'null' }))
  })

  it('requests the selected scope and safely encodes path components', () => {
    expect(comparisonHistoryUrl(VIDEO, 24)).toBe('/api/videos/video01/history?hours=24')
    expect(comparisonHistoryUrl(SONG, 720))
      .toBe('/api/charts/songs/videos/video01/history?hours=720')
    expect(comparisonHistoryUrl({ videoId: 'a/b', chartId: 'c/d' }, 168))
      .toBe('/api/charts/c%2Fd/videos/a%2Fb/history?hours=168')
  })

  it('resolves metadata within the exact source, preferring a KR card over local rows', () => {
    const index = [
      entry(SONG, 'chart', '인기곡 카드'),
      entry(VIDEO, null, '분야 1위 카드'),
      entry(VIDEO, 'kr', '한국 전체 카드'),
      entry({ ...SONG, chartId: 'videos' }, 'chart', '뮤직비디오 카드'),
    ]
    expect(resolveComparisonMetadata(VIDEO, index).title).toBe('한국 전체 카드')
    expect(resolveComparisonMetadata(SONG, index)).toMatchObject({
      title: '인기곡 카드', sourceLabel: 'YouTube Music · songs', unavailable: false,
    })
    expect(resolveComparisonMetadata({ ...SONG, chartId: 'videos' }, index).title)
      .toBe('뮤직비디오 카드')
  })

  it('uses the ID when the selected chart metadata is absent, even if another chart has the video', () => {
    expect(resolveComparisonMetadata(SONG, [entry(VIDEO, 'kr', '다른 출처')]))
      .toMatchObject({
        title: 'video01', channel: null, unavailable: true,
        sourceLabel: 'YouTube Music · songs',
      })
    expect(resolveComparisonMetadata(VIDEO, []))
      .toMatchObject({ title: 'video01', unavailable: true, sourceLabel: '한국 급상승 전체' })
  })

  it('does not treat a chart card retained in a merged local entry as a KR rank', () => {
    const metadata = resolveComparisonMetadata(VIDEO, [entry(VIDEO, 'chart', '차트 카드')])
    expect(metadata.unavailable).toBe(true)
    expect(metadata.title).toBe('video01')
  })
})

describe('comparison observations and summaries', () => {
  it.each([24, 168, 720])('uses the full %i-hour domain regardless of observed data', hours => {
    expect(comparisonWindow(hours, UNTIL))
      .toEqual({ since: UNTIL - hours * HOUR, until: UNTIL })
  })

  it('sorts timestamps, uses the last duplicate correction, and leaves the input untouched', () => {
    const input = [point('11', 120, 2), point('09', 100, 4), point('10', 130, 3), point('10', 110, 5)]
    const original = structuredClone(input)
    const series = prepareComparisonSeries(VIDEO, input, WINDOW)
    expect(series.points.map(p => [p.t, p.views, p.rank, p.gain])).toEqual([
      [Date.parse('2026-09-13T09:00:00Z'), 100, 4, 0],
      [Date.parse('2026-09-13T10:00:00Z'), 110, 5, 10],
      [Date.parse('2026-09-13T11:00:00Z'), 120, 2, 20],
    ])
    expect(input).toEqual(original)
    expect(series.summary).toMatchObject({ count: 3, viewCount: 3, views: 120, rank: 2, gain: 20 })
  })

  it('deduplicates equivalent UTC and offset timestamps', () => {
    const series = prepareComparisonSeries(VIDEO, [
      point('09', 100),
      { ts: '2026-09-13T18:00:00+09:00', views: 95, rank: 2 },
      { ts: '2026-09-13T10:00:00Z', views: 100, rank: 1 },
    ], WINDOW)
    expect(series.points.map(p => [p.views, p.gain])).toEqual([[95, 0], [100, 5]])
    expect(series.summary.count).toBe(2)
  })

  it('discards invalid dates and out-of-window observations before choosing the baseline', () => {
    const series = prepareComparisonSeries(VIDEO, [
      { ts: '2026-09-12T11', views: 1, rank: 1 },
      { ts: 'not-a-date', views: 9, rank: 1 },
      { ts: '2026-02-30T10', views: 9, rank: 1 },
      { ts: '2026-09-13T10:00:00', views: 9, rank: 1 },
      point('09', 50), point('10', 40), point('13', 999),
    ], WINDOW)
    expect(series.points.map(p => [p.views, p.gain])).toEqual([[50, 0], [40, -10]])
    expect(series.summary.gain).toBe(-10)
  })

  it('includes observations on both domain boundaries', () => {
    const series = prepareComparisonSeries(VIDEO, [
      { ts: '2026-09-12T12', views: 0, rank: 30 }, point('12', 30, 1),
    ], WINDOW)
    expect(series.summary).toMatchObject({ count: 2, firstAt: WINDOW.since, lastAt: WINDOW.until, gain: 30 })
  })

  it('preserves measured zero and negative view corrections', () => {
    const series = prepareComparisonSeries(VIDEO, [point('09', 10), point('10', 0), point('11', 5)], WINDOW)
    expect(series.points.map(p => p.gain)).toEqual([0, -10, -5])
    expect(series.points[1].views).toBe(0)
    expect(series.summary.gain).toBe(-5)
  })

  it('reports a measured zero gain when multiple view observations agree', () => {
    const series = prepareComparisonSeries(VIDEO, [point('09', 0), point('10', 0)], WINDOW)
    expect(series.points.map(p => p.gain)).toEqual([0, 0])
    expect(series.summary.gain).toBe(0)
  })

  it('reports unknown gain for one view observation even with multiple rank observations', () => {
    const series = prepareComparisonSeries(VIDEO, [
      point('09', null, 3), point('10', 0, 2), point('11', null, 1),
    ], WINDOW)
    expect(series.points.map(p => p.gain)).toEqual([null, null, null])
    expect(series.summary).toMatchObject({ count: 3, viewCount: 1, gain: null, views: null, rank: 1 })
    expect(series.summary.baselineAt).toBe(Date.parse('2026-09-13T10:00:00Z'))
  })

  it('does not convert missing/non-finite views or missing/invalid ranks into zero', () => {
    const series = prepareComparisonSeries(VIDEO, [
      point('08', null, null), point('09', Number.NaN, 0),
      point('10', Number.POSITIVE_INFINITY, -1), point('11', 20, 1.5), point('12', 25, null),
    ], WINDOW)
    expect(series.points.map(p => [p.views, p.rank, p.gain])).toEqual([
      [null, null, null], [null, null, null], [null, null, null], [20, null, 0], [25, null, 5],
    ])
    expect(series.summary.rank).toBeNull()
  })

  it('does not revive an earlier rank when the most recent observation has no rank', () => {
    const series = prepareComparisonSeries(VIDEO, [point('09', 10, 1), point('10', 20, null)], WINDOW)
    expect(series.summary.rank).toBeNull()
  })

  it('keeps an empty history distinguishable from a measured zero', () => {
    const series = prepareComparisonSeries(VIDEO, [], WINDOW)
    expect(series.points).toEqual([])
    expect(series.summary).toEqual({
      count: 0, viewCount: 0, firstAt: null, lastAt: null, baselineAt: null,
      views: null, rank: null, gain: null,
    })
  })
})

describe('shared timeline and CSV', () => {
  const since = Date.parse('2026-09-13T09:00:00Z')
  const window = { since, until: UNTIL }

  it('inserts missing hourly buckets for every series without interpolation or carry-forward', () => {
    const a = prepareComparisonSeries(VIDEO, [point('09', 0), point('11', 20)], window)
    const b = prepareComparisonSeries(SONG, [point('10', 100), point('11', 110)], window)
    const rows = mergeComparisonSeries([a, b], window, 'views')
    expect(rows.map(r => [r.t, r.values[a.key], r.values[b.key]])).toEqual([
      [since, 0, null], [since + HOUR, null, 100],
      [since + 2 * HOUR, 20, 110], [UNTIL, null, null],
    ])
  })

  it('breaks a re-entry gap even when the point before the gap has a null rank', () => {
    const a = prepareComparisonSeries(VIDEO, [point('09', 100, null), point('12', 80, 2)], window)
    expect(mergeComparisonSeries([a], window, 'gain').map(r => r.values[a.key]))
      .toEqual([0, null, null, -20])
    expect(mergeComparisonSeries([a], window, 'rank').map(r => r.values[a.key]))
      .toEqual([null, null, null, 2])
  })

  it('preserves a narrow non-hour-aligned domain without adding out-of-range buckets', () => {
    const narrow = { since: since + HOUR / 2, until: UNTIL - HOUR / 2 }
    const a = prepareComparisonSeries(VIDEO, [point('09', 9), point('10', 10), point('11', 11)], narrow)
    const rows = mergeComparisonSeries([a], narrow, 'views')
    expect(rows.map(r => r.t)).toEqual([since + HOUR, since + 2 * HOUR])
  })

  it('exports all metrics with explicit source IDs, UTC timestamps, and blankable missing cells', () => {
    const a = prepareComparisonSeries(VIDEO, [point('09', 0, null), point('11', 5, 2)], window)
    const b = prepareComparisonSeries(SONG, [point('10', 100, 1)], window)
    const rows = comparisonCsvRows([a, b], [entry(VIDEO, 'kr', '한국 영상')], window)
    const [header, ...body] = rows
    const record = (row: typeof header) => Object.fromEntries(header.map((name, i) => [name, row[i]]))
    const records = body.map(record)
    expect(records).toHaveLength(8)
    expect(records[0]).toMatchObject({
      timestamp_utc: '2026-09-13T09:00:00.000Z', video_id: 'video01',
      chart_id: null, history_source: '한국 급상승 전체', title: '한국 영상',
      views: 0, gain_since_first_observation: 0, rank: null, observation: 'observed',
    })
    expect(records[2]).toMatchObject({
      timestamp_utc: '2026-09-13T10:00:00.000Z', views: null,
      gain_since_first_observation: null, rank: null, observation: 'missing',
    })
    expect(records[3]).toMatchObject({
      video_id: 'video01', chart_id: 'songs', history_source: 'YouTube Music · songs',
      title: 'video01', views: 100, gain_since_first_observation: null, rank: 1,
      baseline_timestamp_utc: '2026-09-13T10:00:00.000Z',
      window_start_utc: '2026-09-13T09:00:00.000Z', window_end_utc: '2026-09-13T12:00:00.000Z',
    })
  })
})

describe('comparison request lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals())

  function network() {
    const requests: {
      path: string; signal: AbortSignal
      resolve: (response: Response) => void; reject: (reason: Error) => void
    }[] = []
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      // Deliberately ignore abort here: late responses must still be guarded by the loader.
      requests.push({ path, signal: init.signal!, resolve, reject })
    }))
    return requests
  }

  const response = (videoId: string, views: number, chartId?: string) =>
    Response.json({ videoId, ...(chartId ? { chartId } : {}), points: [point('10', views)] })

  it('exposes independent loading, ready and API error states, using the scoped endpoint', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO, SONG], 24)
    expect(Object.values(loader.getSnapshot().histories).map(item => item.status))
      .toEqual(['loading', 'loading'])
    expect(requests.map(request => request.path)).toEqual([
      '/api/videos/video01/history?hours=24', '/api/charts/songs/videos/video01/history?hours=24',
    ])
    expect(requests.every(request => request.signal instanceof AbortSignal)).toBe(true)
    requests[0].resolve(response('video01', 0))
    requests[1].resolve(Response.json({ error: '차트 수집을 확인해 주세요' }, { status: 503 }))
    await vi.waitFor(() => expect(loader.getSnapshot().histories).toEqual({
      [comparisonKey(VIDEO)]: { status: 'ready', data: [point('10', 0)] },
      [comparisonKey(SONG)]: { status: 'error', message: '차트 수집을 확인해 주세요' },
    }))
    loader.cancel()
  })

  it('retries one failed video while retaining the successful history', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO, SONG], 24)
    requests[0].resolve(response('video01', 12))
    requests[1].reject(new TypeError('Failed to fetch'))
    await vi.waitFor(() => expect(loader.getSnapshot().histories[comparisonKey(SONG)].status).toBe('error'))
    const ready = loader.getSnapshot().histories[comparisonKey(VIDEO)]
    loader.retry(SONG)
    expect(requests).toHaveLength(3)
    expect(requests[2].path).toBe('/api/charts/songs/videos/video01/history?hours=24')
    expect(loader.getSnapshot().histories[comparisonKey(VIDEO)]).toBe(ready)
    expect(loader.getSnapshot().histories[comparisonKey(SONG)].status).toBe('loading')
    requests[2].resolve(response('video01', 22, 'songs'))
    await vi.waitFor(() => expect(loader.getSnapshot().histories[comparisonKey(SONG)])
      .toEqual({ status: 'ready', data: [point('10', 22)] }))
    loader.cancel()
  })

  it('aborts an old period and ignores its late success after the new period has loaded', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO], 24)
    loader.update([VIDEO], 168)
    expect(requests[0].signal.aborted).toBe(true)
    requests[1].resolve(response('video01', 168))
    await vi.waitFor(() => expect(loader.getSnapshot().histories[comparisonKey(VIDEO)].status).toBe('ready'))
    requests[0].resolve(response('video01', 24))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(loader.getSnapshot()).toMatchObject({
      hours: 168, histories: { [comparisonKey(VIDEO)]: { status: 'ready', data: [point('10', 168)] } },
    })
    loader.cancel()
  })

  it('ignores a superseded retry failure even if the transport settles after cancellation', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO], 24)
    loader.retry(VIDEO)
    requests[1].resolve(response('video01', 50))
    await vi.waitFor(() => expect(loader.getSnapshot().histories[comparisonKey(VIDEO)].status).toBe('ready'))
    const snapshot = loader.getSnapshot()
    requests[0].reject(new Error('obsolete failure'))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(loader.getSnapshot()).toBe(snapshot)
    expect(requests[0].signal.aborted).toBe(true)
    loader.cancel()
  })

  it('aborts a removed scope without restarting the retained video or resurrecting a late response', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO, SONG], 24)
    loader.update([SONG], 24)
    expect(requests).toHaveLength(2)
    expect(requests[0].signal.aborted).toBe(true)
    expect(requests[1].signal.aborted).toBe(false)
    requests[1].resolve(response('video01', 70, 'songs'))
    await vi.waitFor(() => expect(loader.getSnapshot().histories[comparisonKey(SONG)].status).toBe('ready'))
    requests[0].resolve(response('video01', 999))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(Object.keys(loader.getSnapshot().histories)).toEqual([comparisonKey(SONG)])
    loader.cancel()
  })

  it('deduplicates and bounds requests, including repeated updates from a polling parent', () => {
    const requests = network()
    const loader = createComparisonLoader()
    const selections = [VIDEO, VIDEO, SONG,
      { videoId: 'video02', chartId: null }, { videoId: 'video03', chartId: null },
      { videoId: 'video04', chartId: null }]
    loader.update(selections, 720)
    loader.update(selections.map(selection => ({ ...selection })), 720)
    expect(requests).toHaveLength(4)
    expect(Object.keys(loader.getSnapshot().histories)).toHaveLength(4)
    loader.cancel()
  })

  it('cancels every outstanding request on cleanup and ignores subsequent settlements', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO, SONG], 24)
    const snapshot = loader.getSnapshot()
    loader.cancel()
    expect(requests.every(request => request.signal.aborted)).toBe(true)
    requests[0].resolve(response('video01', 123))
    requests[1].reject(new Error('late'))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(loader.getSnapshot()).toBe(snapshot)
    // React StrictMode can immediately set up the same effect again after cleanup.
    loader.update([VIDEO, SONG], 24)
    expect(requests).toHaveLength(4)
    loader.cancel()
  })

  it('shows a retryable error for a malformed or mismatched history response', async () => {
    const requests = network()
    const loader = createComparisonLoader()
    loader.update([VIDEO, SONG], 24)
    requests[0].resolve(Response.json({ videoId: 'wrong-id', points: [] }))
    requests[1].resolve(Response.json({ videoId: 'video01', chartId: 'songs', points: null }))
    await vi.waitFor(() => expect(Object.values(loader.getSnapshot().histories).map(item => item.status))
      .toEqual(['error', 'error']))
    loader.cancel()
  })
})

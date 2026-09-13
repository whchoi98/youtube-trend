import type { SearchEntry } from './search'

export type ComparisonSelection = { videoId: string; chartId: string | null }
export type CompareMetric = 'views' | 'gain' | 'rank'
export const MAX_COMPARISONS = 4
export type ComparisonWindow = { since: number; until: number }
export type ComparisonPoint = { t: number; views: number | null; rank: number | null; gain: number | null }
export type ComparisonSummary = {
  count: number; viewCount: number; firstAt: number | null; lastAt: number | null
  baselineAt: number | null; views: number | null; rank: number | null; gain: number | null
}
export type ComparisonSeries = {
  selection: ComparisonSelection; key: string; points: ComparisonPoint[]; summary: ComparisonSummary
}
export type ComparisonRow = { t: number; values: Record<string, number | null> }
export type ComparisonMetadata = {
  title: string; channel: string | null; thumbnail: string | null
  sourceLabel: string; unavailable: boolean
}
type Observation = { ts: string; views: number | null; rank: number | null }
type CsvCell = string | number | null | undefined

const HOUR_MS = 3_600_000

/** Include scope in identity: the same song can have several independent chart histories. */
export function comparisonKey(selection: ComparisonSelection): string {
  return JSON.stringify([selection.videoId, selection.chartId])
}

export function uniqueComparisons(selections: readonly ComparisonSelection[]): ComparisonSelection[] {
  const seen = new Set<string>()
  return selections.filter(selection => {
    const key = comparisonKey(selection)
    if (seen.has(key) || seen.size >= MAX_COMPARISONS) return false
    seen.add(key)
    return true
  })
}

export function comparisonHistoryUrl(selection: ComparisonSelection, hours: number): string {
  const video = encodeURIComponent(selection.videoId)
  const prefix = selection.chartId === null
    ? '/api'
    : `/api/charts/${encodeURIComponent(selection.chartId)}`
  return `${prefix}/videos/${video}/history?hours=${hours}`
}

export function comparisonWindow(hours: number, until = Date.now()): ComparisonWindow {
  return { since: until - hours * HOUR_MS, until }
}

/** Never borrow a card (and its rank) from another chart, or expose a local row rank. */
export function resolveComparisonMetadata(
  selection: ComparisonSelection, index: readonly SearchEntry[],
): ComparisonMetadata {
  const matches = index.filter(entry =>
    entry.card.videoId === selection.videoId && entry.chartId === selection.chartId
    && (selection.chartId === null ? entry.rankKind !== 'chart' : entry.rankKind === 'chart'))
  const entry = matches.find(entry => entry.rankKind === 'kr') ?? matches[0]
  return {
    title: entry?.card.title?.trim() || selection.videoId,
    channel: entry?.card.channel?.trim() || null,
    thumbnail: entry?.card.thumbnail || null,
    sourceLabel: selection.chartId === null ? '한국 급상승 전체' : `YouTube Music · ${selection.chartId}`,
    unavailable: !entry,
  }
}

/** API hour buckets are UTC; accept explicit ISO zones too, never browser-local dates. */
function observationTime(ts: string): number {
  if (typeof ts !== 'string') return Number.NaN
  const bucket = /^\d{4}-\d{2}-\d{2}T\d{2}$/.test(ts)
  if (!bucket && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(ts)) {
    return Number.NaN
  }
  const day = Date.parse(`${ts.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== ts.slice(0, 10)) {
    return Number.NaN
  }
  const time = Date.parse(bucket ? `${ts}:00:00Z` : ts)
  if (bucket && Number.isFinite(time) && new Date(time).toISOString().slice(0, 13) !== ts) {
    return Number.NaN
  }
  return time
}

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** Last response occurrence wins duplicate timestamps, including downward corrections and nulls. */
export function prepareComparisonSeries(
  selection: ComparisonSelection, observations: readonly Observation[], window: ComparisonWindow,
): ComparisonSeries {
  const byTime = new Map<number, ComparisonPoint>()
  for (const observation of observations) {
    if (!observation) continue
    const t = observationTime(observation.ts)
    if (!Number.isFinite(t) || t < window.since || t > window.until) continue
    const rank = finiteOrNull(observation.rank)
    byTime.set(t, {
      t, views: finiteOrNull(observation.views),
      rank: rank !== null && Number.isInteger(rank) && rank > 0 ? rank : null,
      gain: null,
    })
  }
  const points = [...byTime.values()].sort((a, b) => a.t - b.t)
  const viewPoints = points.filter(point => point.views !== null)
  const baseline = viewPoints[0]
  // A single observed view count cannot establish an increase (even if it is zero).
  if (viewPoints.length > 1) {
    for (const point of viewPoints) point.gain = finiteOrNull(point.views! - baseline.views!)
  }
  const last = points.at(-1)
  return {
    selection, key: comparisonKey(selection), points,
    summary: {
      count: points.length, viewCount: viewPoints.length,
      firstAt: points[0]?.t ?? null, lastAt: last?.t ?? null,
      baselineAt: baseline?.t ?? null,
      views: last?.views ?? null, rank: last?.rank ?? null, gain: last?.gain ?? null,
    },
  }
}

/** Explicit hourly nulls stop Recharts from drawing across absent collection buckets. */
function timeline(series: readonly ComparisonSeries[], window: ComparisonWindow): number[] {
  const times = new Set<number>()
  for (let t = Math.ceil(window.since / HOUR_MS) * HOUR_MS; t <= window.until; t += HOUR_MS) {
    times.add(t)
  }
  for (const item of series) {
    for (const point of item.points) {
      if (point.t >= window.since && point.t <= window.until) times.add(point.t)
    }
  }
  return [...times].sort((a, b) => a - b)
}

export function mergeComparisonSeries(
  series: readonly ComparisonSeries[], window: ComparisonWindow, metric: CompareMetric,
): ComparisonRow[] {
  const bySeries = series.map(item => new Map(item.points.map(point => [point.t, point[metric]])))
  return timeline(series, window).map(t => ({
    t,
    values: Object.fromEntries(series.map((item, i) => [item.key, bySeries[i].get(t) ?? null])),
  }))
}

/** Long-form export includes missing buckets; the shared serializer renders null as a blank cell. */
export function comparisonCsvRows(
  series: readonly ComparisonSeries[], index: readonly SearchEntry[], window: ComparisonWindow,
): CsvCell[][] {
  const rows: CsvCell[][] = [[
    'timestamp_utc', 'video_id', 'chart_id', 'history_source', 'title',
    'views', 'gain_since_first_observation', 'rank', 'baseline_timestamp_utc',
    'observation', 'window_start_utc', 'window_end_utc',
  ]]
  const metadata = series.map(item => resolveComparisonMetadata(item.selection, index))
  const bySeries = series.map(item => new Map(item.points.map(point => [point.t, point])))
  const since = new Date(window.since).toISOString()
  const until = new Date(window.until).toISOString()
  for (const t of timeline(series, window)) {
    series.forEach((item, i) => {
      const point = bySeries[i].get(t)
      rows.push([
        new Date(t).toISOString(), item.selection.videoId, item.selection.chartId,
        metadata[i].sourceLabel, metadata[i].title,
        point?.views ?? null, point?.gain ?? null, point?.rank ?? null,
        item.summary.baselineAt === null ? null : new Date(item.summary.baselineAt).toISOString(),
        point ? 'observed' : 'missing', since, until,
      ])
    })
  }
  return rows
}

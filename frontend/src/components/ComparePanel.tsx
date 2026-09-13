import { useId, useMemo, useState } from 'react'
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  comparisonCsvRows, comparisonKey, MAX_COMPARISONS, mergeComparisonSeries,
  prepareComparisonSeries, resolveComparisonMetadata, uniqueComparisons,
} from '../comparison'
import type { CompareMetric, ComparisonSelection } from '../comparison'
import type { SearchEntry } from '../search'
import { categoricalPalette } from '../chartColors'
import { downloadCsv } from '../csv'
import { formatCount, formatMsKst } from '../format'
import { useComparison } from '../useComparison'
import { PERIODS } from './PeriodToggle'
import '../comparison.css'

export interface ComparePanelProps {
  selections: ComparisonSelection[]
  index: SearchEntry[]
  hours: number
  metric: CompareMetric
  onHoursChange: (hours: number) => void
  onMetricChange: (metric: CompareMetric) => void
  onRemove: (selection: ComparisonSelection) => void
  onBrowse: () => void
  onShare?: () => void
}

const METRICS: { value: CompareMetric; label: string }[] = [
  { value: 'views', label: '조회수' },
  { value: 'gain', label: '첫 관측 대비 증가' },
  { value: 'rank', label: '순위' },
]
const DASHES = [undefined, '8 4', '3 3', '10 3 2 3']
const LETTERS = ['A', 'B', 'C', 'D']
const COLORS = categoricalPalette()

function metricValue(value: number | null, metric: CompareMetric, compact = false): string {
  if (value === null) return '—'
  const number = compact ? formatCount(Math.abs(value)) : Math.abs(value).toLocaleString('ko-KR')
  const sign = value < 0 ? '−' : metric === 'gain' && value > 0 ? '+' : ''
  return `${sign}${number}${metric === 'rank' ? '위' : ''}`
}

function SeriesMark({ slot }: { slot: number }) {
  return (
    <span className="compare-series-mark" aria-hidden="true">
      <svg width="28" height="10" viewBox="0 0 28 10">
        <line x1="0" x2="28" y1="5" y2="5" stroke={COLORS[slot]} strokeWidth="3" strokeDasharray={DASHES[slot]} />
      </svg>
      <span>{LETTERS[slot]}</span>
    </span>
  )
}

function MetricCell({ value, metric }: { value: number | null; metric: CompareMetric }) {
  return <span aria-label={value === null ? '알 수 없음' : undefined}>{metricValue(value, metric)}</span>
}

function ObservedTime({ value }: { value: number | null }) {
  return value === null
    ? <span aria-label="관측 없음">—</span>
    : <time dateTime={new Date(value).toISOString()}>{formatMsKst(value)}</time>
}

export function ComparePanel({
  selections, index, hours, metric, onHoursChange, onMetricChange, onRemove, onBrowse, onShare,
}: ComparePanelProps) {
  const id = useId()
  const [exportMessage, setExportMessage] = useState('')
  const signature = JSON.stringify(uniqueComparisons(selections))
  const active = useMemo(() => JSON.parse(signature) as ComparisonSelection[], [signature])
  const { histories, window, retry } = useComparison(active, hours)
  const items = active.map((selection, slot) => {
    const key = comparisonKey(selection)
    const history = histories[key]
    return {
      selection, key, slot, history,
      metadata: resolveComparisonMetadata(selection, index),
      series: history.status === 'ready' ? prepareComparisonSeries(selection, history.data, window) : null,
    }
  })
  const series = items.flatMap(item => item.series ? [item.series] : [])
  const data = mergeComparisonSeries(series, window, metric)
  const loading = items.filter(item => item.history.status === 'loading').length
  const failed = items.filter(item => item.history.status === 'error')
  const hasObservations = series.some(item => item.points.length > 0)
  const hasMetric = series.some(item => item.points.some(point => point[metric] !== null))
  const metricLabel = METRICS.find(item => item.value === metric)!.label
  const maxRank = Math.max(
    active.some(selection => selection.chartId === null) ? 30 : 20,
    ...series.flatMap(item => item.points.map(point => point.rank ?? 1)),
  )
  const ticks = Array.from({ length: 5 }, (_, i) => window.since + i * (window.until - window.since) / 4)
  const selectedPeriod = PERIODS.find(period => period.hours === hours)?.label ?? `${hours}시간`

  function exportHistory() {
    try {
      downloadCsv(
        `youtube-comparison-${hours}h-${new Date(window.until).toISOString().slice(0, 10)}.csv`,
        comparisonCsvRows(series, index, window),
      )
      setExportMessage(`${series.length}개 영상의 시계열 CSV를 내보냈습니다. 결측값은 빈 셀입니다.`)
    } catch {
      setExportMessage('CSV를 저장하지 못했습니다. 다시 시도해 주세요.')
    }
  }

  function retryFailures() {
    failed.forEach(item => retry(item.selection))
  }

  return (
    <section className="compare-panel" aria-labelledby={`${id}-title`}>
      <header className="compare-header">
        <div>
          <div className="compare-heading">
            <h1 id={`${id}-title`}>영상 비교</h1>
            <span className="compare-count">{active.length} / {MAX_COMPARISONS}개</span>
          </div>
          <p className="compare-intro">조회수와 순위를 같은 시간축에서 살펴보세요.</p>
        </div>
        <div className="compare-actions">
          {onShare && (
            <button type="button" className="compare-button" onClick={onShare} disabled={active.length === 0}>
              비교 링크 공유
            </button>
          )}
          <button
            type="button" className="compare-button" onClick={exportHistory}
            disabled={!hasObservations || loading > 0} aria-describedby={`${id}-export-note`}
          >
            시계열 CSV
          </button>
          {active.length > 0 && (
            <button type="button" className="compare-button compare-button-primary" onClick={onBrowse}>
              {active.length < MAX_COMPARISONS ? '영상 추가' : '다른 영상 찾기'}
            </button>
          )}
        </div>
      </header>

      {active.length === 0 ? (
        <div className="compare-empty">
          <svg className="compare-empty-icon" width="100" height="54" viewBox="0 0 100 54" aria-hidden="true">
            <path d="M4 46H96M4 4V46" fill="none" stroke="currentColor" opacity=".35" />
            <path d="M8 37L30 29L53 32L76 15L94 9" fill="none" stroke={COLORS[0]} strokeWidth="3" />
            <path d="M8 43L30 40L53 25L76 30L94 20" fill="none" stroke={COLORS[1]} strokeWidth="3" strokeDasharray="6 4" />
          </svg>
          <h3>궁금한 영상을 나란히 놓아보세요</h3>
          <p>탐색 화면에서 최대 4개를 선택하면 조회수, 첫 관측 대비 증가량, 순위를 비교할 수 있습니다.</p>
          <button type="button" className="compare-button compare-button-primary" onClick={onBrowse}>영상 탐색하기</button>
        </div>
      ) : (
        <>
          <div className="compare-controls">
            <fieldset className="compare-control">
              <legend>기간</legend>
              <div className="compare-segment">
                {PERIODS.map(period => (
                  <button
                    key={period.hours} type="button" aria-pressed={hours === period.hours}
                    onClick={() => onHoursChange(period.hours)}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="compare-control">
              <legend>비교 지표</legend>
              <div className="compare-segment">
                {METRICS.map(item => (
                  <button
                    key={item.value} type="button" aria-pressed={metric === item.value}
                    onClick={() => onMetricChange(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          <ul className="compare-selections" aria-label="비교 영상과 차트 범례">
            {items.map(({ selection, key, slot, history, metadata, series: item }) => (
              <li className="compare-selection" key={key}>
                <div className="compare-selection-head">
                  <SeriesMark slot={slot} />
                  <button
                    type="button" className="compare-remove" onClick={() => onRemove(selection)}
                    aria-label={`${metadata.title} · ${metadata.sourceLabel} 비교에서 제거`}
                  >제거</button>
                </div>
                <div className="compare-video">
                  <div className="compare-thumbnail" aria-hidden="true">
                    {metadata.thumbnail && (
                      <img
                        src={metadata.thumbnail} alt="" loading="lazy" decoding="async"
                        onError={event => { event.currentTarget.style.visibility = 'hidden' }}
                      />
                    )}
                  </div>
                  <div className="compare-video-copy">
                    <h3 title={metadata.title}>{metadata.title}</h3>
                    <p>{metadata.channel ?? '채널 정보 없음'}</p>
                  </div>
                </div>
                <p className="compare-source"><span>이력 출처</span> {metadata.sourceLabel}</p>
                {metadata.unavailable && (
                  <p className="compare-unavailable">현재 목록에 없음 · 보관 이력 조회</p>
                )}
                <div className="compare-selection-status">
                  {history.status === 'loading' && <p>이력 불러오는 중…</p>}
                  {history.status === 'error' && (
                    <>
                      <p className="compare-error-text">{history.message}</p>
                      <button
                        type="button" className="compare-retry" onClick={() => retry(selection)}
                        aria-label={`${metadata.title} · ${metadata.sourceLabel} 이력 다시 시도`}
                      >다시 시도</button>
                    </>
                  )}
                  {item && (item.summary.count === 0 ? (
                    <>
                      <p>선택 기간에 관측 기록 없음</p>
                      <button
                        type="button" className="compare-retry" onClick={() => retry(selection)}
                        aria-label={`${metadata.title} · ${metadata.sourceLabel} 이력 다시 조회`}
                      >다시 조회</button>
                    </>
                  ) : (
                    <p>관측 {item.summary.count}개 <span>· 조회수 관측 {item.summary.viewCount}개</span></p>
                  ))}
                </div>
              </li>
            ))}
          </ul>

          <p className="compare-load-status" role="status" aria-live="polite" aria-atomic="true">
            {series.length}개 이력 확인
            {loading > 0 ? ` · ${loading}개 불러오는 중` : ''}
            {failed.length > 0 ? ` · ${failed.length}개 실패 — 영상별로 다시 시도할 수 있습니다.` : ''}
          </p>

          <figure className="compare-chart" aria-labelledby={`${id}-chart-title`} aria-describedby={`${id}-chart-note`}>
            <div className="compare-chart-heading">
              <h3 id={`${id}-chart-title`}>{metricLabel} 추이</h3>
              <span>{selectedPeriod} · KST</span>
            </div>
            {hasMetric ? (
              <div className="compare-chart-canvas">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart
                    data={data} margin={{ top: 16, right: 16, bottom: 8, left: 0 }}
                    accessibilityLayer aria-label={`${selectedPeriod} ${metricLabel} 비교 차트. 좌우 방향키로 관측값 탐색`}
                  >
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="t" type="number" domain={[window.since, window.until]} allowDataOverflow
                      ticks={ticks} minTickGap={28} stroke="var(--muted)" tickLine={false}
                      tickFormatter={value => formatMsKst(Number(value), hours > 48)}
                      tick={{ fontSize: 11 }} height={32}
                    />
                    <YAxis
                      reversed={metric === 'rank'} allowDecimals={false} width={72}
                      domain={metric === 'rank' ? [1, maxRank] : [
                        (min: number) => Math.min(0, min), (max: number) => Math.max(1, max),
                      ]}
                      stroke="var(--muted)" tickLine={false} axisLine={false} tick={{ fontSize: 11 }}
                      tickFormatter={value => metricValue(Number(value), metric, true)}
                    />
                    {metric === 'gain' && <ReferenceLine y={0} stroke="var(--muted)" strokeDasharray="4 4" />}
                    <Tooltip
                      filterNull={false} isAnimationActive={false}
                      cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
                      content={({ active: isActive, label }) => {
                        if (!isActive || label === undefined) return null
                        const row = data.find(row => row.t === Number(label))
                        if (!row) return null
                        return (
                          <div className="compare-tooltip">
                            <p>{formatMsKst(row.t)} KST</p>
                            <ul>
                              {items.map(item => (
                                <li key={item.key}>
                                  <SeriesMark slot={item.slot} />
                                  <span className="compare-tooltip-label">
                                    <span>{item.metadata.title}</span>
                                    <small>{item.metadata.sourceLabel}</small>
                                  </span>
                                  <strong>{item.history.status === 'error' ? '불러오기 실패'
                                    : item.history.status === 'loading' ? '불러오는 중'
                                      : row.values[item.key] == null ? (metric === 'gain' ? '계산 불가' : '관측 없음')
                                        : metricValue(row.values[item.key], metric)}</strong>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )
                      }}
                    />
                    {items.filter(item => item.series).map(item => (
                      <Line
                        key={item.key} dataKey={row => row.values[item.key]}
                        name={`${LETTERS[item.slot]} · ${item.metadata.title} · ${item.metadata.sourceLabel}`}
                        type="linear" stroke={COLORS[item.slot]} strokeWidth={2}
                        strokeDasharray={DASHES[item.slot]} dot={{ r: 2, strokeWidth: 0, fill: COLORS[item.slot] }}
                        activeDot={{ r: 4, strokeWidth: 2 }} connectNulls={false} isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="compare-chart-empty" aria-busy={loading > 0}>
                <p>{loading > 0 ? '영상별 이력을 불러오고 있습니다…'
                  : failed.length === active.length ? '이력을 불러오지 못했습니다'
                    : metric === 'gain' && hasObservations ? '증가량을 계산할 조회수 관측이 부족합니다'
                      : `선택 기간에 표시할 ${metricLabel} 관측값이 없습니다`}</p>
                <span>{loading > 0 ? '먼저 도착한 이력부터 차트에 표시합니다.'
                  : failed.length === active.length ? '연결 상태를 확인하고 다시 시도해 주세요.'
                    : metric === 'gain' ? '영상마다 서로 다른 시각의 조회수 관측이 2개 이상 필요합니다.'
                      : '기간을 넓히거나 다른 영상을 추가해 보세요.'}</span>
                {failed.length > 0 && loading === 0 && (
                  <button type="button" className="compare-button" onClick={retryFailures}>실패한 이력 다시 시도</button>
                )}
              </div>
            )}
            <figcaption className="compare-chart-note" id={`${id}-chart-note`}>
              {formatMsKst(window.since)} ~ {formatMsKst(window.until)} KST.
              {' '}관측되지 않은 시간은 선을 연결하지 않습니다.
              {metric === 'gain' && ' 증가량은 선택 기간의 첫 조회수 관측 대비 변화이며, 음수는 조회수 정정을 포함합니다.'}
              {metric === 'rank' && ' 1위가 위쪽입니다. 순위는 각 출처 안에서의 위치이므로 서로 다른 차트의 기준은 다릅니다.'}
            </figcaption>
          </figure>

          <div className="compare-summary-heading">
            <h3 id={`${id}-summary-title`}>관측 요약</h3>
            <span>마지막 관측값 기준</span>
          </div>
          <div
            className="compare-table-scroll" tabIndex={0} role="region"
            aria-labelledby={`${id}-summary-title`}
          >
            <table className="compare-table">
              <caption>선택 기간의 영상별 관측 요약. 순위의 출처와 관측 시각을 함께 확인하세요.</caption>
              <thead>
                <tr>
                  <th scope="col">영상 / 이력 출처</th>
                  <th scope="col">관측 수</th>
                  <th scope="col">마지막 조회수</th>
                  <th scope="col">첫 관측 대비 증가</th>
                  <th scope="col">마지막 순위</th>
                  <th scope="col">관측 범위 (KST)</th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => {
                  const summary = item.series?.summary
                  return (
                    <tr key={item.key}>
                      <th scope="row">
                        <div className="compare-table-video"><SeriesMark slot={item.slot} /><span>{item.metadata.title}</span></div>
                        <span className="compare-table-source">{item.metadata.sourceLabel}</span>
                        <code className="compare-video-id">{item.selection.videoId}</code>
                      </th>
                      {summary ? (
                        <>
                          <td>{summary.count}<small>조회수 {summary.viewCount}개</small></td>
                          <td><MetricCell value={summary.views} metric="views" /></td>
                          <td>
                            <MetricCell value={summary.gain} metric="gain" />
                            {summary.baselineAt !== null && <small><ObservedTime value={summary.baselineAt} /> 기준</small>}
                          </td>
                          <td><MetricCell value={summary.rank} metric="rank" /></td>
                          <td className="compare-time-range">
                            <ObservedTime value={summary.firstAt} />
                            {summary.lastAt !== null && <small>~ <ObservedTime value={summary.lastAt} /></small>}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5} className="compare-table-state">
                          {item.history.status === 'error' ? item.history.message : '이력 불러오는 중…'}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="compare-footnote">
            —는 관측 또는 계산에 필요한 정보가 없다는 뜻이며, 실측 0과 다릅니다.
            {' '}증가량은 영상별 첫 조회수 관측부터 계산하며, 고정 기간 증가량이나 시간당 증가율이 아닙니다.
            {' '}일반 영상의 순위 이력은 한국 급상승 전체 기준이고, 지역·분야·채널 행의 순위는 사용하지 않습니다.
          </p>
        </>
      )}
      <p className="compare-export-note" id={`${id}-export-note`} role="status" aria-live="polite" aria-atomic="true">
        {exportMessage || (active.length > 0
          ? `CSV: 불러온 ${series.length}/${active.length}개 영상의 모든 지표 · 시간은 UTC · 결측은 빈 셀`
          : '영상을 선택하고 관측 이력을 불러오면 CSV로 내보낼 수 있습니다.')}
      </p>
    </section>
  )
}

export default ComparePanel

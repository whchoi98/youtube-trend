import type { HomeCard } from '../types'
import { useVideoHistory } from '../useVideoHistory'
import { HistoryCharts } from './HistoryCharts'

/** 히어로에서 선택된 콘텐츠의 추이 — 히어로 바로 아래 패널로 표시한다.
 *  YouTube Music 차트에서 고른 곡(chartId)은 차트 시계열(순위 1~20)을 그린다. */
export function SelectedTrend({ card, chartId = null }: { card: HomeCard; chartId?: string | null }) {
  const { history, retry } = useVideoHistory(card.videoId, 168, chartId)

  if (history.status === 'loading') return <p className="muted">시계열 불러오는 중…</p>
  if (history.status === 'error') {
    return (
      <div className="state-message">
        <p>{history.message}</p>
        <button type="button" onClick={retry}>다시 시도</button>
      </div>
    )
  }
  if (history.data.length === 0) {
    return (
      <p className="muted">
        {chartId
          ? '이 곡의 차트 시계열 기록이 아직 없습니다 (다음 정시 수집 후 쌓입니다)'
          : '이 영상의 시계열 기록이 아직 없습니다 (전체 Top30 진입 영상만 기록됩니다)'}
      </p>
    )
  }
  return (
    <HistoryCharts
      points={history.data}
      height={200}
      maxRank={chartId ? 20 : 30}
      windowHours={168}
      coverageNote={chartId ? '차트에 오른 동안에만 시간별로 적재됩니다' : '급상승 목록에 오른 동안에만 시간별로 적재됩니다'}
    />
  )
}

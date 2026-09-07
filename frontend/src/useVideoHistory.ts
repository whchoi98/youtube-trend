import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, fetchJson } from './api'
import type { HistoryPoint, Loadable } from './types'

function historyUrl(videoId: string, hours: number, chartId: string | null): string {
  const v = encodeURIComponent(videoId)
  return chartId
    ? `/api/charts/${encodeURIComponent(chartId)}/videos/${v}/history?hours=${hours}`
    : `/api/videos/${v}/history?hours=${hours}`
}

/** 영상 시계열 로드 훅 — 세대 토큰으로 늦은 응답·늦은 실패를 폐기한다.
 *  chartId를 주면 YouTube Music 차트 곡 시계열(CVID#)을 대신 조회한다 —
 *  차트 곡은 KR 급상승 Top30에 없는 경우가 많아 영상 시계열이 비어 보인다.
 *  영상 시계열 패널과 선택 콘텐츠 추이 섹션이 공유한다. */
export function useVideoHistory(videoId: string, hours = 168, chartId: string | null = null) {
  const [history, setHistory] = useState<Loadable<HistoryPoint[]>>({ status: 'loading' })
  const seqRef = useRef(0)

  const load = useCallback((id: string) => {
    const seq = ++seqRef.current
    setHistory({ status: 'loading' })
    fetchJson<{ videoId: string; points: HistoryPoint[] }>(historyUrl(id, hours, chartId))
      .then((res) => {
        if (seq !== seqRef.current) return
        setHistory({ status: 'ready', data: res.points })
      })
      .catch((err: unknown) => {
        if (seq !== seqRef.current) return
        setHistory({
          status: 'error',
          message: err instanceof ApiError
            ? (err.body.error ?? '시계열을 불러오지 못했습니다')
            : '시계열을 불러오지 못했습니다',
        })
      })
  }, [hours, chartId])

  useEffect(() => {
    if (videoId) load(videoId)
    return () => {
      seqRef.current += 1 // 언마운트·영상/기간 교체 후 도착하는 응답 무효화
    }
  }, [videoId, load])

  const retry = useCallback(() => {
    if (videoId) load(videoId)
  }, [videoId, load])

  return { history, retry }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, fetchJson } from './api'
import type { HomeData, Loadable } from './types'

type LoadResult = 'ok' | 'error' | 'stale'
const POLL_MS = 60_000

/** 홈 로드와 갱신을 공유한다. 마지막 성공 데이터는 갱신 실패로 지우지 않는다. */
export function useHomeFeed(online: boolean) {
  const [home, setHome] = useState<Loadable<HomeData>>({ status: 'loading' })
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const mounted = useRef(false)
  const hasData = useRef(false)
  const sequence = useRef(0)
  const pending = useRef<{
    controller: AbortController
    promise: Promise<LoadResult>
  } | null>(null)
  const wasOnline = useRef(online)

  const invalidate = useCallback(() => {
    sequence.current += 1
    const previous = pending.current
    pending.current = null
    previous?.controller.abort()
  }, [])

  const reload = useCallback((): Promise<LoadResult> => {
    if (!mounted.current) return Promise.resolve('stale')
    // 상태 갱신 전 같은 틱에 호출돼도 진행 중인 요청 하나를 공유한다.
    if (pending.current) return pending.current.promise

    const seq = ++sequence.current
    const controller = new AbortController()
    setRefreshing(true)
    setRefreshError(null)
    if (!hasData.current) setHome({ status: 'loading' })

    const promise = fetchJson<HomeData>('/api/home', { signal: controller.signal })
      .then((data): LoadResult => {
        if (seq !== sequence.current) return 'stale'
        hasData.current = true
        setHome({ status: 'ready', data })
        return 'ok'
      })
      .catch((error: unknown): LoadResult => {
        if (seq !== sequence.current) return 'stale'
        const message = error instanceof ApiError ? error.message : '홈을 불러오지 못했습니다'
        if (hasData.current) setRefreshError(message)
        else setHome({ status: 'error', message })
        return 'error'
      })
      .finally(() => {
        if (seq !== sequence.current) return
        pending.current = null
        setRefreshing(false)
      })
    pending.current = { controller, promise }
    return promise
  }, [])

  useEffect(() => {
    mounted.current = true
    void reload()
    return () => {
      mounted.current = false
      invalidate()
    }
  }, [reload, invalidate])

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    const stopPolling = () => {
      clearInterval(timer)
      timer = undefined
    }
    const resume = (supersede: boolean) => {
      stopPolling()
      if (!online || document.visibilityState !== 'visible') return
      // 탭 복귀·재접속은 이전 연결의 요청을 폐기하고 새 데이터로 갱신한다.
      if (supersede) invalidate()
      void reload()
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') void reload()
      }, POLL_MS)
    }
    const onVisibility = () => resume(true)
    const reconnected = online && !wasOnline.current
    wasOnline.current = online
    resume(reconnected)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopPolling()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [online, reload, invalidate])

  return { home, refreshing, refreshError, reload }
}

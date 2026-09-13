import { useEffect, useState, useSyncExternalStore } from 'react'
import { ApiError, fetchJson } from './api'
import { comparisonHistoryUrl, comparisonKey, comparisonWindow, uniqueComparisons } from './comparison'
import type { ComparisonSelection } from './comparison'
import type { HistoryPoint, Loadable } from './types'

type ComparisonSnapshot = {
  hours: number
  until: number
  histories: Record<string, Loadable<HistoryPoint[]>>
}

type Request = {
  selection: ComparisonSelection
  hours: number
  generation: number
  controller: AbortController
}

const LOADING: Loadable<HistoryPoint[]> = { status: 'loading' }

/** Owns request lifetimes independently so retrying/removing one video leaves the others intact. */
export function createComparisonLoader() {
  let snapshot: ComparisonSnapshot = { hours: 24, until: Date.now(), histories: {} }
  let generation = 0
  const requests = new Map<string, Request>()
  const listeners = new Set<() => void>()

  function publish(next: ComparisonSnapshot) {
    snapshot = next
    listeners.forEach(listener => listener())
  }

  function load(selection: ComparisonSelection, hours: number) {
    const key = comparisonKey(selection)
    requests.get(key)?.controller.abort()
    const request: Request = { selection, hours, generation: ++generation, controller: new AbortController() }
    requests.set(key, request)
    publish({ ...snapshot, histories: { ...snapshot.histories, [key]: LOADING } })

    const isCurrent = () =>
      !request.controller.signal.aborted && requests.get(key)?.generation === request.generation
    const settle = (history: Loadable<HistoryPoint[]>) => {
      if (isCurrent()) publish({ ...snapshot, histories: { ...snapshot.histories, [key]: history } })
    }

    fetchJson<{ videoId: string; chartId?: string; points: HistoryPoint[] }>(
      comparisonHistoryUrl(selection, hours), { signal: request.controller.signal },
    ).then(response => {
      if (!isCurrent()) return
      if (!response || response.videoId !== selection.videoId || !Array.isArray(response.points)
        || (selection.chartId !== null && response.chartId !== selection.chartId)) {
        throw new ApiError(502, { error: '영상 이력 응답을 확인할 수 없습니다. 다시 시도해 주세요.' })
      }
      settle({ status: 'ready', data: response.points })
    }).catch((error: unknown) => {
      settle({
        status: 'error',
        message: error instanceof ApiError
          ? error.body.error ?? '영상 이력을 불러오지 못했습니다.'
          : '영상 이력을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
      })
    })
  }

  function update(selections: readonly ComparisonSelection[], hours: number) {
    const active = uniqueComparisons(selections)
    const keys = new Set(active.map(comparisonKey))
    for (const [key, request] of requests) {
      if (!keys.has(key) || request.hours !== hours) {
        request.controller.abort()
        requests.delete(key)
      }
    }
    const histories = Object.fromEntries(active.map(selection => {
      const key = comparisonKey(selection)
      return [key, requests.has(key) ? snapshot.histories[key] ?? LOADING : LOADING]
    }))
    publish({ hours, until: Date.now(), histories })
    for (const selection of active) {
      if (!requests.has(comparisonKey(selection))) load(selection, hours)
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update,
    retry: (selection: ComparisonSelection) => {
      const request = requests.get(comparisonKey(selection))
      if (!request) return
      publish({ ...snapshot, until: Date.now() })
      load(request.selection, request.hours)
    },
    cancel: () => {
      requests.forEach(request => request.controller.abort())
      requests.clear()
    },
  }
}

/** Histories are keyed by comparisonKey, including chart scope; route state remains parent-owned. */
export function useComparison(selections: readonly ComparisonSelection[], hours: number) {
  const [loader] = useState(createComparisonLoader)
  const snapshot = useSyncExternalStore(loader.subscribe, loader.getSnapshot, loader.getSnapshot)
  const active = uniqueComparisons(selections)
  const signature = JSON.stringify(active)

  useEffect(() => {
    loader.update(JSON.parse(signature) as ComparisonSelection[], hours)
  }, [loader, signature, hours])

  useEffect(() => () => loader.cancel(), [loader])

  // A render can precede the effect for a new period/selection. Never flash the old period's data.
  const histories: Record<string, Loadable<HistoryPoint[]>> = Object.fromEntries(active.map(selection => {
    const key = comparisonKey(selection)
    return [key, snapshot.hours === hours ? snapshot.histories[key] ?? LOADING : LOADING]
  }))
  return { histories, window: comparisonWindow(hours, snapshot.until), retry: loader.retry }
}

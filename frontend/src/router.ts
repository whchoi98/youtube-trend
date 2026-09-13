import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_EXPLORE, normalizeExplore, type ExploreFilters } from './explorer'
import { MAX_COMPARISONS, type ComparisonSelection, type CompareMetric } from './comparison'

/**
 * 해시 URL 상태. 화면·주제 포커스·선택 영상을 URL에 실어 뒤로가기·새로고침·
 * 링크 공유가 동작하게 한다. 서버 라우팅은 건드리지 않는다(해시는 서버로
 * 가지 않으므로 SPA 폴백·CloudFront 캐시 전략과 무관).
 *
 *   #/                         홈
 *   #/series  #/trends         서브 화면
 *   #/topic/<rowKey>           사이드바 주제 TOP 20 뷰
 *   ?v=<videoId>[&m=1][&c=<chartId>]
 *       선택 영상(히어로 빌보드) — m=1은 YouTube Music 유래, c는 그 곡이 실린
 *       차트 id(선택 추이를 차트 시계열로 그린다; c가 있으면 m은 항상 참)
 */
export type ViewKey = 'home' | 'explore' | 'compare' | 'series' | 'trends'

export interface Route {
  view: ViewKey
  /** 사이드바 주제(rowKey). 홈 화면에서만 의미가 있다. */
  focus: string | null
  /** 선택 영상 videoId. 홈 화면에서만 의미가 있다. */
  video: string | null
  /** 선택 영상이 YouTube Music 차트 유래인지 — 히어로 링크 분기용 */
  music: boolean
  /** 선택 영상이 실린 YouTube Music 차트 id — 선택 추이를 차트 시계열로 그린다 */
  chart: string | null
  explore: ExploreFilters
  compare: ComparisonSelection[]
  compareHours: number
  compareMetric: CompareMetric
}

export const HOME_ROUTE: Route = {
  view: 'home', focus: null, video: null, music: false, chart: null,
  explore: DEFAULT_EXPLORE, compare: [], compareHours: 168, compareMetric: 'views',
}

// 백엔드 히어로 썸네일 검증과 같은 형태 규칙 — URL에서 온 값이라 반드시 검증한다
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{5,20}$/
// 차트 id는 app/charts.py의 scope 접미사(소문자·숫자·하이픈)다
const CHART_ID_RE = /^[a-z][a-z0-9-]{0,19}$/

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return ''
  }
}

/** 해시 문자열 → Route. 알 수 없는 값은 홈으로 폴백한다(허용 목록 검증). */
export function parseHash(hash: string): Route {
  let h = hash.startsWith('#') ? hash.slice(1) : hash
  if (h.startsWith('/')) h = h.slice(1)
  const qi = h.indexOf('?')
  const path = qi >= 0 ? h.slice(0, qi) : h
  const params = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '')
  const segs = path.split('/').filter(Boolean)

  let view: ViewKey = 'home'
  let focus: string | null = null
  if (segs[0] === 'series' || segs[0] === 'trends' || segs[0] === 'explore' || segs[0] === 'compare') {
    view = segs[0]
  } else if (segs[0] === 'topic' && segs[1]) {
    focus = safeDecode(segs[1]) || null
  }

  const v = params.get('v')
  const video = view === 'home' && v && VIDEO_ID_RE.test(v) ? v : null
  const c = params.get('c')
  const chart = video !== null && c && CHART_ID_RE.test(c) ? c : null
  const music = video !== null && (chart !== null || params.get('m') === '1')
  const explore = view === 'explore' ? normalizeExplore({
    query: params.get('q'), source: params.get('source'), category: params.get('category'),
    momentum: params.get('momentum'), sort: params.get('sort'), layout: params.get('layout'),
    savedOnly: params.get('saved'),
  }) : DEFAULT_EXPLORE
  const compare: ComparisonSelection[] = []
  const seen = new Set<string>()
  for (const value of params.getAll('pick')) {
    const [id, chartId, extra] = value.split(':')
    if (!VIDEO_ID_RE.test(id) || extra !== undefined || (chartId !== undefined && !CHART_ID_RE.test(chartId))) continue
    if (seen.has(value)) continue
    seen.add(value)
    compare.push({ videoId: id, chartId: chartId ?? null })
    if (compare.length === MAX_COMPARISONS) break
  }
  const hours = Number(params.get('hours'))
  const metric = params.get('metric')
  return {
    view, focus, video, music, chart, explore, compare,
    compareHours: hours === 24 || hours === 720 ? hours : 168,
    compareMetric: metric === 'gain' || metric === 'rank' ? metric : 'views',
  }
}

/** Route → 해시 문자열. parseHash(buildHash(r))는 r과 동치다(정규화 왕복). */
export function buildHash(r: Route): string {
  let path = '/'
  if (r.view !== 'home') path = `/${r.view}`
  else if (r.focus) path = `/topic/${encodeURIComponent(r.focus)}`

  const params = new URLSearchParams()
  if (r.view === 'home' && r.video) {
    params.set('v', r.video)
    if (r.chart) params.set('c', r.chart)
    else if (r.music) params.set('m', '1')
  }
  if (r.view === 'explore') {
    const e = normalizeExplore(r.explore)
    if (e.query) params.set('q', e.query)
    if (e.source !== 'all') params.set('source', e.source)
    if (e.category !== 'all') params.set('category', e.category)
    if (e.momentum !== 'all') params.set('momentum', e.momentum)
    if (e.sort !== 'rank') params.set('sort', e.sort)
    if (e.layout !== 'grid') params.set('layout', e.layout)
    if (e.savedOnly) params.set('saved', '1')
  }
  for (const selection of r.compare) {
    params.append('pick', selection.chartId ? `${selection.videoId}:${selection.chartId}` : selection.videoId)
  }
  if (r.compareHours !== 168) params.set('hours', String(r.compareHours))
  if (r.compareMetric !== 'views') params.set('metric', r.compareMetric)
  const q = params.toString()
  return `#${path}${q ? `?${q}` : ''}`
}

export function sameRoute(a: Route, b: Route): boolean {
  return buildHash(a) === buildHash(b)
}

/** 현재 해시를 구독하는 훅. navigate는 히스토리 항목을 남기고(뒤로가기 대상),
 *  replace는 현재 항목을 바꾼다(데이터 회전으로 선택 해제 같은 정정용). */
export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))
  const routeRef = useRef(route)
  routeRef.current = route

  useEffect(() => {
    const onChange = () => {
      const next = parseHash(window.location.hash)
      routeRef.current = next
      setRoute(next)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const navigate = useCallback((update: Route | ((current: Route) => Route)) => {
    const next = typeof update === 'function' ? update(routeRef.current) : update
    const hash = buildHash(next)
    const normalized = parseHash(hash)
    if (sameRoute(routeRef.current, normalized)) return
    routeRef.current = normalized
    setRoute(normalized)
    if (window.location.hash !== hash) window.location.hash = hash
  }, [])

  const replace = useCallback((next: Route) => {
    const hash = buildHash(next)
    try {
      window.history.replaceState(null, '', hash)
    } catch {
      // 일부 임베디드 브라우저는 replaceState를 거부한다 — 상태만 갱신
    }
    const normalized = parseHash(hash)
    routeRef.current = normalized
    setRoute(normalized)
  }, [])

  return { route, navigate, replace }
}

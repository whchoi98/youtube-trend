import { describe, expect, it } from 'vitest'
import { buildHash, HOME_ROUTE, parseHash, type Route } from './router'
import { DEFAULT_EXPLORE } from './explorer'

const home = (over: Partial<Route>): Route => ({ ...HOME_ROUTE, ...over })

describe('parseHash', () => {
  it('빈 해시·루트 해시는 홈이다', () => {
    expect(parseHash('')).toEqual(HOME_ROUTE)
    expect(parseHash('#')).toEqual(HOME_ROUTE)
    expect(parseHash('#/')).toEqual(HOME_ROUTE)
  })

  it('서브 화면을 인식한다', () => {
    expect(parseHash('#/series').view).toBe('series')
    expect(parseHash('#/trends').view).toBe('trends')
  })

  it('알 수 없는 경로는 홈으로 폴백한다', () => {
    expect(parseHash('#/nope')).toEqual(HOME_ROUTE)
    expect(parseHash('#/topic')).toEqual(HOME_ROUTE) // rowKey 없는 topic
  })

  it('주제 rowKey를 디코드한다(한글·콜론 포함)', () => {
    const key = 'chart:YouTube Music · 인기곡 (주간)'
    const r = parseHash(`#/topic/${encodeURIComponent(key)}`)
    expect(r.view).toBe('home')
    expect(r.focus).toBe(key)
  })

  it('선택 영상은 형태 검증을 통과해야 한다', () => {
    expect(parseHash('#/?v=abcDEF123_-').video).toBe('abcDEF123_-')
    expect(parseHash('#/?v=<script>').video).toBeNull()
    expect(parseHash('#/?v=ab').video).toBeNull()
  })

  it('music 플래그는 선택 영상이 있을 때만 참이다', () => {
    expect(parseHash('#/?v=abcde&m=1').music).toBe(true)
    expect(parseHash('#/?v=abcde').music).toBe(false)
    expect(parseHash('#/?m=1').music).toBe(false)
  })

  it('차트 id는 형태 검증을 통과해야 하고, 있으면 music을 함의한다', () => {
    expect(parseHash('#/?v=abcde&c=mv-daily')).toEqual(home({ video: 'abcde', music: true, chart: 'mv-daily' }))
    expect(parseHash('#/?v=abcde&c=Bad_Id').chart).toBeNull()
    expect(parseHash('#/?c=songs').chart).toBeNull() // 영상 없이 차트만은 무의미
  })

  it('서브 화면에서는 선택 영상을 무시한다', () => {
    const r = parseHash('#/series?v=abcde&m=1&c=songs')
    expect(r.view).toBe('series')
    expect(r.video).toBeNull()
    expect(r.music).toBe(false)
    expect(r.chart).toBeNull()
  })

  it('손상된 퍼센트 인코딩에도 예외를 내지 않는다', () => {
    expect(parseHash('#/topic/%E0%A4%A')).toEqual(HOME_ROUTE)
  })
})

describe('buildHash', () => {
  it('홈 라우트는 #/ 이다', () => {
    expect(buildHash(HOME_ROUTE)).toBe('#/')
  })

  it('왕복이 정규화된 라우트를 보존한다', () => {
    const cases: Route[] = [
      home({ focus: 'cat-10' }),
      home({ focus: 'rgn-US', video: 'abcde12345' }),
      home({ focus: 'chart:YouTube Music · 인기곡 (주간)', video: 'abcde', music: true }),
      home({ video: 'xyz_-9', music: true }),
      home({ video: 'xyz_-9', music: true, chart: 'songs' }),
      home({ view: 'series' }),
      home({ view: 'trends' }),
    ]
    for (const r of cases) expect(parseHash(buildHash(r))).toEqual(r)
  })

  it('차트가 있으면 c만 싣고 m은 생략한다(c가 m을 함의)', () => {
    expect(buildHash(home({ video: 'abcde', music: true, chart: 'live' }))).toBe('#/?v=abcde&c=live')
  })

  it('서브 화면 라우트는 영상·포커스를 싣지 않는다', () => {
    expect(buildHash(home({ view: 'series', focus: 'cat-10', video: 'abcde', music: true, chart: 'songs' }))).toBe('#/series')
  })
})

describe('discovery workspace routes', () => {
  it('restores all explorer filters from a shareable URL', () => {
    const route = parseHash('#/explore?q=%E3%85%85%E3%85%87&source=chart%3Asongs&category=10&momentum=new&sort=velocity&layout=table&saved=1')
    expect(route.view).toBe('explore')
    expect(route.explore).toEqual({
      query: 'ㅅㅇ', source: 'chart:songs', category: '10', momentum: 'new',
      sort: 'velocity', layout: 'table', savedOnly: true,
    })
    expect(parseHash(buildHash(route))).toEqual(route)
  })

  it('keeps selected videos from different charts distinct and limits selections', () => {
    const route = parseHash('#/compare?pick=video000001&pick=video000001&pick=video000001:songs&pick=video000002&pick=video000003&pick=video000004&hours=24&metric=gain')
    expect(route.compare).toEqual([
      { videoId: 'video000001', chartId: null },
      { videoId: 'video000001', chartId: 'songs' },
      { videoId: 'video000002', chartId: null },
      { videoId: 'video000003', chartId: null },
    ])
    expect(route.compareHours).toBe(24)
    expect(route.compareMetric).toBe('gain')
    expect(parseHash(buildHash(route))).toEqual(route)
  })

  it('rejects malformed comparison identities and unsupported periods', () => {
    const route = parseHash('#/compare?pick=%3Cscript%3E&pick=abc&pick=video000001:../songs&pick=video000002:Bad&hours=9999&metric=bad')
    expect(route.compare).toEqual([])
    expect(route.compareHours).toBe(168)
    expect(route.compareMetric).toBe('views')
  })

  it('retains comparison selections while browsing other screens', () => {
    const route = home({
      view: 'explore', explore: { ...DEFAULT_EXPLORE, savedOnly: true },
      compare: [{ videoId: 'video000001', chartId: 'songs' }],
      compareHours: 720, compareMetric: 'rank',
    })
    expect(parseHash(buildHash(route))).toEqual(route)
    expect(parseHash(buildHash({ ...route, view: 'series', explore: DEFAULT_EXPLORE })).compare).toEqual(route.compare)
  })

  it('normalizes unsupported filter values instead of retaining invalid state', () => {
    const route = parseHash('#/explore?sort=bad&layout=bad&source=..%2F&momentum=bad')
    expect(route.explore).toEqual(DEFAULT_EXPLORE)
  })
})

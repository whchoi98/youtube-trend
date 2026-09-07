import { describe, expect, it } from 'vitest'
import { buildHash, HOME_ROUTE, parseHash, type Route } from './router'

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
      { view: 'series', focus: null, video: null, music: false, chart: null },
      { view: 'trends', focus: null, video: null, music: false, chart: null },
    ]
    for (const r of cases) expect(parseHash(buildHash(r))).toEqual(r)
  })

  it('차트가 있으면 c만 싣고 m은 생략한다(c가 m을 함의)', () => {
    expect(buildHash(home({ video: 'abcde', music: true, chart: 'live' }))).toBe('#/?v=abcde&c=live')
  })

  it('서브 화면 라우트는 영상·포커스를 싣지 않는다', () => {
    expect(buildHash({ view: 'series', focus: 'cat-10', video: 'abcde', music: true, chart: 'songs' })).toBe('#/series')
  })
})

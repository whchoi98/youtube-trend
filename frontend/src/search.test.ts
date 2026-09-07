import { describe, expect, it } from 'vitest'
import { chosung, countMatches, decomposeJamo, indexHome, isChosungQuery, normalize, searchCards } from './search'
import type { HomeCard, HomeData } from './types'

function card(videoId: string, rank: number, title: string, channel = '채널', extra: Partial<HomeCard> = {}): HomeCard {
  return {
    rank, videoId, title, channel, views: 100, likes: 1, category: '음악', categoryId: '10',
    thumbnail: '', publishedAt: '', baseline: null, prevRank: null, delta: null, viewsPerHour: null,
    ...extra,
  }
}

function home(rows: HomeData['rows']): HomeData {
  return { capturedAt: '', tagged: false, llmEnabled: false, insights: [], hero: null, rows, channels: null }
}

describe('normalize / chosung', () => {
  it('공백을 제거하고 소문자로 만든다', () => {
    expect(normalize('  Hello  World ')).toBe('helloworld')
  })
  it('한글 음절을 초성으로 바꾸고 비한글은 남긴다', () => {
    expect(chosung('도파민 A1')).toBe('ㄷㅍㅁ A1')
    expect(chosung('힐링')).toBe('ㅎㄹ')
  })
  it('초성 질의 판정은 자음만 허용한다', () => {
    expect(isChosungQuery('ㄷㅍㅁ')).toBe(true)
    expect(isChosungQuery('ㄷㅏ')).toBe(false)
    expect(isChosungQuery('도파')).toBe(false)
    expect(isChosungQuery('')).toBe(false)
  })
  it('IME가 합성한 겹자음(ㄳ·ㄵ·ㅄ…)은 초성 두 개로 풀어 검색한다', () => {
    // 2벌식 IME는 ㄱ+ㅅ 를 모음 없이 치면 ㄳ 으로 합성한다 — 사용자는 "가수"의 초성을 친 것이다
    expect(decomposeJamo('ㄳ')).toBe('ㄱㅅ')
    expect(decomposeJamo('ㅄㄻ')).toBe('ㅂㅅㄹㅁ')
    expect(decomposeJamo('ㄷㅍㅁ')).toBe('ㄷㅍㅁ')
    expect(isChosungQuery('ㄳ')).toBe(true)
  })
})

describe('indexHome', () => {
  it('여러 행에 실린 같은 영상을 하나로 합치고 출처를 모은다', () => {
    const a = card('a1234', 1, '도파민 챌린지')
    const idx = indexHome(home([
      { kind: 'top10', title: 'TOP 10', items: [a] },
      { kind: 'category', title: '음악', categoryId: '10', items: [{ ...a }] },
    ]))
    expect(idx).toHaveLength(1)
    expect(idx[0].sources).toEqual(['TOP 10', '음악'])
    expect(idx[0].music).toBe(false)
  })

  it('차트 행에서만 온 카드는 music, 일반 행에도 있으면 아니다', () => {
    const s = card('song1', 1, '노래')
    const both = card('both1', 2, '겹침')
    const idx = indexHome(home([
      { kind: 'chart', title: 'YouTube Music · 인기곡', chartId: 'songs', items: [s, both] },
      { kind: 'top10', title: 'TOP 10', items: [both] },
    ]))
    const byId = Object.fromEntries(idx.map((e) => [e.card.videoId, e]))
    expect(byId.song1.music).toBe(true)
    expect(byId.song1.chartId).toBe('songs')
    expect(byId.both1.music).toBe(false)
    // 일반 행에도 실린 영상은 급상승 영상으로 다룬다 — music과 chartId가 함께 풀려야
    // 선택 시(music || chartId !== null) 일관된다. 행 순서와도 무관하다
    expect(byId.both1.chartId).toBeNull()
    const reversed = indexHome(home([
      { kind: 'top10', title: 'TOP 10', items: [both] },
      { kind: 'chart', title: 'YouTube Music · 인기곡', chartId: 'songs', items: [s, both] },
    ]))
    const r = Object.fromEntries(reversed.map((e) => [e.card.videoId, e]))
    expect(r.both1).toMatchObject({ music: false, chartId: null })
    expect(r.song1).toMatchObject({ music: true, chartId: 'songs' })
  })

  it('행 안 순위와 전체 순위를 구분한다 — 급상승 행 카드를 우선 보존한다', () => {
    const local = card('x1234', 1, '분야 1위지만 전체 25위')
    const global = { ...local, rank: 25 }
    const idx = indexHome(home([
      { kind: 'category', title: '게임', categoryId: '20', items: [local] },
      { kind: 'region', title: '일본은 지금', regionCode: 'JP', items: [card('r1234', 1, '일본 1위')] },
      { kind: 'top10', title: 'TOP 10', items: [global] },
      { kind: 'chart', title: 'YouTube Music · 인기곡', chartId: 'songs', items: [card('s1234', 2, '노래')] },
    ]))
    const byId = Object.fromEntries(idx.map((e) => [e.card.videoId, e]))
    expect(byId.x1234.rankKind).toBe('kr')
    expect(byId.x1234.card.rank).toBe(25)
    expect(byId.r1234.rankKind).toBeNull()
    expect(byId.s1234.rankKind).toBe('chart')
  })

  it('클라이언트 행(extraRows)도 색인한다', () => {
    const idx = indexHome(home([]), [{ kind: 'quiz', title: '추천', items: [card('q1234', 5, '퀴즈 추천')] }])
    expect(idx.map((e) => e.card.videoId)).toEqual(['q1234'])
  })
})

describe('searchCards', () => {
  const idx = indexHome(home([{
    kind: 'top10', title: 'TOP 10', items: [
      card('v1111', 3, '도파민 폭발 먹방', '먹방왕'),
      card('v2222', 1, '힐링 브이로그', '도파민TV'),
      card('v3333', 2, 'LISA - SaWaDiKa', 'LISA', { category: '음악', tags: { topics: ['커버·댄스'], age: null, vibe: '도파민' } }),
      card('v4444', 4, '뉴스 속보', '뉴스채널', { category: '뉴스/정치' }),
    ],
  }]))

  it('빈 질의는 빈 결과다', () => {
    expect(searchCards(idx, '')).toEqual([])
    expect(searchCards(idx, '   ')).toEqual([])
  })

  it('제목 접두 > 제목 포함 > 채널 > 태그 순으로 정렬한다', () => {
    const ids = searchCards(idx, '도파민').map((e) => e.card.videoId)
    // v1111 제목 접두(4), v2222 채널(2), v3333 태그 vibe(1)
    expect(ids).toEqual(['v1111', 'v2222', 'v3333'])
  })

  it('공백·대소문자를 무시한다', () => {
    expect(searchCards(idx, 'sawadi ka').map((e) => e.card.videoId)).toEqual(['v3333'])
    expect(searchCards(idx, 'lisa').map((e) => e.card.videoId)).toEqual(['v3333'])
  })

  it('겹자음 초성 질의도 매칭된다', () => {
    const idx = indexHome(home([{ kind: 'top10', title: 'TOP 10', items: [
      card('a1234', 1, '가수 김철수'), card('b1234', 2, '너와 나'),
    ] }]))
    expect(searchCards(idx, 'ㄳ').map((e) => e.card.videoId)).toEqual(['a1234'])
    expect(searchCards(idx, 'ㄳㄱ').map((e) => e.card.videoId)).toEqual(['a1234'])
  })
  it('countMatches 는 상한과 무관한 총 매칭 수다', () => {
    const items = Array.from({ length: 25 }, (_, i) => card(`v${i}`.padEnd(5, 'x'), i + 1, `도파민 ${i}`))
    const idx = indexHome(home([{ kind: 'top10', title: 'TOP 10', items }]))
    expect(searchCards(idx, '도파민')).toHaveLength(20)
    expect(countMatches(idx, '도파민')).toBe(25)
    expect(countMatches(idx, '')).toBe(0)
  })
  it('초성 검색을 지원한다', () => {
    expect(searchCards(idx, 'ㄷㅍㅁ').map((e) => e.card.videoId)).toEqual(['v1111', 'v2222'])
    expect(searchCards(idx, 'ㄴㅅ').map((e) => e.card.videoId)).toEqual(['v4444'])
  })

  it('분야명으로도 찾는다', () => {
    expect(searchCards(idx, '뉴스/정치').map((e) => e.card.videoId)).toEqual(['v4444'])
  })

  it('동점 정렬에서 행 안 순위(분야·국가)는 전체 순위 뒤로 간다', () => {
    const idx = indexHome(home([
      { kind: 'category', title: '게임', categoryId: '20', items: [card('c1234', 1, '테스트 게임')] },
      { kind: 'top10', title: 'TOP 10', items: [card('t1234', 9, '테스트 영상')] },
    ]))
    expect(searchCards(idx, '테스트').map((e) => e.card.videoId)).toEqual(['t1234', 'c1234'])
  })

  it('동점은 전체 순위 오름차순이다', () => {
    const idx2 = indexHome(home([{
      kind: 'top10', title: 'T', items: [card('b', 7, '같은 제목'), card('a', 2, '같은 제목')],
    }]))
    expect(searchCards(idx2, '같은').map((e) => e.card.videoId)).toEqual(['a', 'b'])
  })

  it('상한을 지킨다', () => {
    const many = indexHome(home([{
      kind: 'top10', title: 'T', items: Array.from({ length: 30 }, (_, i) => card(`id${i}`, i + 1, `영상 ${i}`)),
    }]))
    expect(searchCards(many, '영상', 5)).toHaveLength(5)
  })
})

import { describe, expect, it, beforeEach } from 'vitest'
import {
  BOOKMARKS_MAX, parseBookmarks, readBookmarks, toggleBookmark, removeBookmark, __resetForTests,
} from './bookmarks'
import type { HomeCard } from './types'

// vitest 기본 환경(node)에는 localStorage·window가 없다 — 프라이빗 모드·저장 차단
// 환경과 같은 조건이라, 저장소 없이도 앱이 동작해야 한다는 계약을 그대로 검증한다.

function card(id: string, title = `제목 ${id}`): HomeCard {
  return {
    rank: 1, videoId: id, title, channel: '채널', views: 10, likes: 1, category: '음악',
    categoryId: '10', thumbnail: 'http://t/img.jpg', publishedAt: '', baseline: null,
    prevRank: null, delta: null, viewsPerHour: null,
  }
}

beforeEach(() => __resetForTests())

describe('parseBookmarks', () => {
  it('손상된 항목과 잘못된 형태는 버리고 필드 기본값을 채운다', () => {
    const raw = JSON.stringify([
      { videoId: 'a', title: 'A', music: true, chartId: 'songs' },
      { videoId: '', title: 'no id' },
      { title: 'no videoId' },
      'garbage',
      { videoId: 'b', title: 'B', channel: 3, chartId: '' },
    ])
    const out = parseBookmarks(raw)
    expect(out.map((b) => b.videoId)).toEqual(['a', 'b'])
    expect(out[0]).toMatchObject({ music: true, chartId: 'songs', channel: '' })
    expect(out[1]).toMatchObject({ music: false, chartId: null, channel: '' })
  })
  it('JSON이 아니거나 배열이 아니면 빈 목록이다', () => {
    expect(parseBookmarks('{not json')).toEqual([])
    expect(parseBookmarks('{"a":1}')).toEqual([])
    expect(parseBookmarks(null)).toEqual([])
  })
})

describe('toggleBookmark without storage', () => {
  it('저장소가 없어도 세션 메모리로 동작하되 persisted=false 로 알린다', () => {
    const r1 = toggleBookmark(card('v1'), false, null, new Date('2026-09-07T00:00:00Z'))
    expect(r1).toEqual({ saved: true, persisted: false })
    expect(readBookmarks().map((b) => b.videoId)).toEqual(['v1'])

    const r2 = toggleBookmark(card('v1'), false, null)
    expect(r2).toEqual({ saved: false, persisted: false })
    expect(readBookmarks()).toEqual([])
  })

  it('최신이 앞에 오고 상한(50)을 넘으면 오래된 것이 잘린다', () => {
    for (let i = 0; i < BOOKMARKS_MAX + 3; i++) toggleBookmark(card(`v${i}`), false, null)
    const list = readBookmarks()
    expect(list).toHaveLength(BOOKMARKS_MAX)
    expect(list[0].videoId).toBe(`v${BOOKMARKS_MAX + 2}`)
    expect(list.some((b) => b.videoId === 'v0')).toBe(false)
  })

  it('차트 id가 있으면 music 이 참이 된다', () => {
    toggleBookmark(card('song'), false, 'songs')
    expect(readBookmarks()[0]).toMatchObject({ music: true, chartId: 'songs' })
  })

  it('저장 시 카테고리 id를 보존해 오프라인 필터에서도 사용할 수 있다', () => {
    toggleBookmark(card('video000001'), false, null)
    expect(readBookmarks()[0]).toMatchObject({ categoryId: '10', category: '음악' })
  })

  it('removeBookmark 는 해당 항목만 지운다', () => {
    toggleBookmark(card('a'), false, null)
    toggleBookmark(card('b'), false, null)
    removeBookmark('a')
    expect(readBookmarks().map((b) => b.videoId)).toEqual(['b'])
  })
})

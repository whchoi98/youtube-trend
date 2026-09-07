import { describe, expect, it } from 'vitest'
import { diffNew, parseSeen, SEEN_REFRESH_MS, shouldRefreshSeen, visit } from './lastVisit'

describe('parseSeen', () => {
  it('정상 JSON을 파싱하고 비문자 id를 버린다', () => {
    expect(parseSeen('{"at":"2026-09-07T00:00:00Z","ids":["a","b",1,""]}'))
      .toEqual({ at: '2026-09-07T00:00:00Z', ids: ['a', 'b'] })
  })
  it('이전 세대(prevAt/prevIds)는 둘이 다 있을 때만 싣는다', () => {
    expect(parseSeen('{"at":"t2","ids":["b"],"prevAt":"t1","prevIds":["a"]}'))
      .toEqual({ at: 't2', ids: ['b'], prevAt: 't1', prevIds: ['a'] })
    expect(parseSeen('{"at":"t2","ids":["b"],"prevAt":"t1"}')).toEqual({ at: 't2', ids: ['b'] })
  })
  it('없거나 손상되면 null이다', () => {
    expect(parseSeen(null)).toBeNull()
    expect(parseSeen('{')).toBeNull()
    expect(parseSeen('{"ids":["a"]}')).toBeNull()
    expect(parseSeen('{"at":"x","ids":"a"}')).toBeNull()
  })
})

describe('diffNew', () => {
  it('첫 방문(기준 없음)은 빈 배열이다 — 전부 새 영상으로 알리지 않는다', () => {
    expect(diffNew(null, ['a', 'b'])).toEqual([])
  })
  it('기준 집합에 없던 id만 현재 순서로 돌려준다', () => {
    expect(diffNew({ at: 'x', ids: ['a', 'c'] }, ['c', 'b', 'a', 'd'])).toEqual(['b', 'd'])
  })
})

describe('shouldRefreshSeen', () => {
  const now = Date.parse('2026-09-07T16:00:00Z')
  it('첫 방문·손상 기록은 갱신한다', () => {
    expect(shouldRefreshSeen(null, now)).toBe(true)
    expect(shouldRefreshSeen({ at: 'bad', ids: [] }, now)).toBe(true)
  })
  it('간격 안의 재방문은 같은 방문으로 본다', () => {
    const recent = new Date(now - SEEN_REFRESH_MS + 1000).toISOString()
    expect(shouldRefreshSeen({ at: recent, ids: [] }, now)).toBe(false)
    const old = new Date(now - SEEN_REFRESH_MS).toISOString()
    expect(shouldRefreshSeen({ at: old, ids: [] }, now)).toBe(true)
  })
})

describe('visit', () => {
  const t1 = Date.parse('2026-09-07T10:00:00Z')
  const t2 = Date.parse('2026-09-07T14:00:00Z')
  const t3 = t2 + 5 * 60_000 // 같은 방문 안의 새로고침

  it('첫 방문은 기준이 없고 기록만 만든다', () => {
    const r = visit(null, ['a', 'b'], t1)
    expect(r.baseline).toBeNull()
    expect(r.next).toEqual({ at: new Date(t1).toISOString(), ids: ['a', 'b'], prevAt: undefined, prevIds: undefined })
  })

  it('재방문은 이전 기록을 기준으로 삼고 세대를 한 칸 밀어 저장한다', () => {
    const first = visit(null, ['a', 'b'], t1).next!
    const r = visit(first, ['b', 'c'], t2)
    expect(r.baseline).toEqual({ at: first.at, ids: ['a', 'b'] })
    expect(diffNew(r.baseline, ['b', 'c'])).toEqual(['c'])
    expect(r.next).toEqual({ at: new Date(t2).toISOString(), ids: ['b', 'c'], prevAt: first.at, prevIds: ['a', 'b'] })
  })

  it('같은 방문의 새로고침은 그 전 방문을 기준으로 다시 비교하고 저장하지 않는다', () => {
    const first = visit(null, ['a', 'b'], t1).next!
    const second = visit(first, ['b', 'c'], t2).next!
    const r = visit(second, ['b', 'c', 'd'], t3)
    expect(r.baseline).toEqual({ at: first.at, ids: ['a', 'b'] })
    expect(diffNew(r.baseline, ['b', 'c', 'd'])).toEqual(['c', 'd'])
    expect(r.next).toBeNull()
  })

  it('이전 세대가 없는 기록의 재로드는 기준이 없다', () => {
    const first = visit(null, ['a'], t1).next!
    const r = visit(first, ['a', 'z'], t1 + 60_000)
    expect(r.baseline).toBeNull()
    expect(r.next).toBeNull()
  })
})

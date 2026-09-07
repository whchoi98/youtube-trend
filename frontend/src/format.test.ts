import { describe, expect, it } from 'vitest'
import {
  formatClockKst, formatCount, formatRelative, formatTsKst, hoursSince, minutesToNextCollection,
} from './format'

const NOW = Date.parse('2026-09-07T16:30:00Z')

describe('formatCount', () => {
  it('만/억 단위로 축약하고 .0을 지운다', () => {
    expect(formatCount(999)).toBe('999')
    expect(formatCount(12_345)).toBe('1.2만')
    expect(formatCount(100_000)).toBe('10만')
    expect(formatCount(250_000_000)).toBe('2.5억')
  })
})

describe('formatRelative', () => {
  it('경과 시간을 한국어 단위로 표기한다', () => {
    expect(formatRelative('2026-09-07T16:29:40Z', NOW)).toBe('방금')
    expect(formatRelative('2026-09-07T16:25:00Z', NOW)).toBe('5분 전')
    expect(formatRelative('2026-09-07T13:30:00Z', NOW)).toBe('3시간 전')
    expect(formatRelative('2026-09-05T16:30:00Z', NOW)).toBe('2일 전')
    expect(formatRelative('2026-08-24T16:30:00Z', NOW)).toBe('2주 전')
    expect(formatRelative('2026-06-07T16:30:00Z', NOW)).toBe('3개월 전')
    expect(formatRelative('2024-09-07T16:30:00Z', NOW)).toBe('2년 전')
  })
  it('비정상 입력과 미래 시각은 빈 문자열이다', () => {
    expect(formatRelative('', NOW)).toBe('')
    expect(formatRelative('not-a-date', NOW)).toBe('')
    expect(formatRelative('2026-09-07T17:00:00Z', NOW)).toBe('')
  })
})

describe('minutesToNextCollection', () => {
  it('다음 정시까지 남은 분을 올림으로 돌려준다', () => {
    expect(minutesToNextCollection(Date.parse('2026-09-07T16:30:00Z'))).toBe(30)
    expect(minutesToNextCollection(Date.parse('2026-09-07T16:59:30Z'))).toBe(1)
    expect(minutesToNextCollection(Date.parse('2026-09-07T16:00:00Z'))).toBe(60)
    expect(minutesToNextCollection(Date.parse('2026-09-07T16:00:01Z'))).toBe(60)
  })
})

describe('hoursSince', () => {
  it('묵은 시간을 내림 정수로 돌려주고 비정상 입력은 0이다', () => {
    expect(hoursSince('2026-09-07T16:00:00Z', NOW)).toBe(0)
    expect(hoursSince('2026-09-07T13:29:00Z', NOW)).toBe(3)
    expect(hoursSince('bad', NOW)).toBe(0)
    expect(hoursSince('2026-09-08T00:00:00Z', NOW)).toBe(0)
  })
})

describe('KST 표기', () => {
  it('타임존과 무관하게 KST 벽시계를 만든다', () => {
    expect(formatClockKst('2026-09-07T16:05:00Z')).toBe('01:05')
    expect(formatTsKst('2026-08-04T15')).toBe('8/5 0시')
    expect(formatClockKst('bad')).toBe('')
  })
})

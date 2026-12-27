import { describe, expect, it } from 'vitest'
import { OTHER_ID, shareRows } from './trends'
import type { TrendBucket } from './types'

const bucket = (ts: string, shares: Record<string, number>): TrendBucket =>
  ({ ts, shares, entered: null, exited: null })

describe('shareRows', () => {
  it('keeps the category definition order and fills hours without a category with zero', () => {
    const { ids, rows } = shareRows([
      bucket('2026-12-26T12', { '20': 2 }),
      bucket('2026-12-26T13', { '10': 3 }),
    ], ['10', '20', '24'])
    expect(ids).toEqual(['10', '20'])
    expect(rows.map((r) => [r['10'], r['20']])).toEqual([[0, 2], [3, 0]])
  })

  it('adds categories outside the definition into one trailing group', () => {
    const { ids, rows } = shareRows([
      bucket('2026-12-26T12', { '10': 27, '22': 1, '27': 2 }),
      bucket('2026-12-26T13', { '10': 29, '': 1 }),
    ], ['10', '20'])
    expect(ids).toEqual(['10', OTHER_ID])
    expect(rows.map((r) => r[OTHER_ID])).toEqual([3, 1])
  })
})

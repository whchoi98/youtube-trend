import { describe, expect, it } from 'vitest'
import { serializeCsv } from './csv'

describe('CSV export', () => {
  it('preserves Korean, quotes, commas and newlines for spreadsheet import', () => {
    expect(serializeCsv([
      ['제목', '조회수'],
      ['라이브, "서울"\n공연', 1200],
      ['비어 있음', null],
    ])).toBe('\uFEFF제목,조회수\r\n"라이브, ""서울""\n공연",1200\r\n비어 있음,\r\n')
  })

  it('neutralizes untrusted formulas without corrupting measured negative values', () => {
    expect(serializeCsv([
      ['=HYPERLINK("bad")', ' +SUM(A1:A2)', '@user', '-2+3', -250],
      ['\t=cmd', '\r=cmd', '정상 제목', 0, undefined],
    ])).toBe('\uFEFF"\'=HYPERLINK(""bad"")",\' +SUM(A1:A2),\'@user,\'-2+3,-250\r\n\'\t=cmd,"\'\r=cmd",정상 제목,0,\r\n')
  })
})

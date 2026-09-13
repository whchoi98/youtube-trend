import type { HomeCard, HomeData, HomeRow, RowKind } from './types'

/**
 * 전역 검색 — 홈 응답 전체(모든 행의 카드)를 클라이언트에서 검색한다.
 * 서버 호출이 없으므로 즉시 반응하고, 오프라인에서도 동작한다.
 */
export interface SearchEntry {
  card: HomeCard
  /** 이 카드가 실린 행 제목들(출처 칩) */
  sources: string[]
  /** YouTube Music 차트에서만 왔는지 — 히어로 링크를 뮤직으로 보낸다 */
  music: boolean
  /** 처음 실린 차트 id — 선택 추이를 차트 시계열로 그린다 */
  chartId: string | null
  /** card.rank의 의미 — 'kr'은 한국 급상승 전체 순위, 'chart'는 YouTube Music 차트 순위,
   *  null은 행 안 순위(분야·국가·채널)라 전체 순위처럼 표시·정렬하면 안 된다 */
  rankKind: 'kr' | 'chart' | null
  titleN: string
  channelN: string
  extraN: string
  titleCho: string
  channelCho: string
}

export const SEARCH_LIMIT = 20

/** 소문자·공백 제거 정규화. 한글은 대소문자가 없으므로 공백 제거가 핵심이다. */
export function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, '')
}

// 한글 음절(가~힣)의 초성 19개 — 호환 자모(U+3131~)로 표기해 키보드 입력과 맞춘다
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']

/** 문자열의 한글 음절을 초성으로 바꾼다. 비한글 문자는 그대로 둔다. */
export function chosung(s: string): string {
  let out = ''
  for (const ch of s) {
    const code = ch.charCodeAt(0)
    if (code >= 0xac00 && code <= 0xd7a3) out += CHO[Math.floor((code - 0xac00) / 588)]
    else out += ch
  }
  return out
}

/** 질의가 초성 자모로만 이뤄졌는가(예: "ㄷㅍㅁ"). 초성 검색 모드 판정.
 *  겹자음(ㄳ·ㄵ…)도 자음 범위(U+3131~U+314E) 안이라 초성 질의로 인정된다 —
 *  매칭 전에 decomposeJamo로 초성 두 개로 푼다. */
export function isChosungQuery(q: string): boolean {
  if (!q) return false
  for (const ch of q) {
    const code = ch.charCodeAt(0)
    if (code < 0x3131 || code > 0x314e) return false
    // 모음(ㅏ~ㅣ, U+314F~)은 위 범위 밖이라 자동 제외된다
  }
  return true
}

// 2벌식 IME는 자음 두 개를 모음 없이 연달아 치면 겹받침 자모로 합성한다
// (ㄱ+ㅅ → ㄳ). 사용자는 "가수"의 초성 ㄱㅅ을 친 것이므로 낱자음으로 되돌린다.
const COMPOUND: Record<string, string> = {
  'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ',
  'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ',
}

/** 겹자음을 낱자음 두 개로 푼다(그 외 문자는 그대로). */
export function decomposeJamo(s: string): string {
  let out = ''
  for (const ch of s) out += COMPOUND[ch] ?? ch
  return out
}

// 카드의 rank가 한국 급상승 전체(Top30) 순위인 행 — 분야·국가·채널·차트 행의 rank는
// 그 행 안의 1..N 로컬 순위라 전체 순위와 섞어 정렬·표시할 수 없다
// topic/vibe도 backend.build_rows의 all_items를 그대로 나누므로 전체 순위를 유지한다.
export const KR_RANK_KINDS: ReadonlySet<RowKind> = new Set([
  'top10', 'accel', 'new', 'climb', 'quiz', 'since', 'topic', 'vibe',
])

function rankKindOf(kind: RowKind): SearchEntry['rankKind'] {
  if (KR_RANK_KINDS.has(kind)) return 'kr'
  return kind === 'chart' ? 'chart' : null
}

/** 홈 행들을 videoId 기준 유일 카드로 색인한다. 퀴즈·관심 등 클라이언트 행도 함께 넘길 수 있다.
 *  같은 영상이 여러 행에 있으면 급상승 전체 순위 행의 카드를 우선 보존한다. */
export function indexHome(data: HomeData, extraRows: HomeRow[] = []): SearchEntry[] {
  const byId = new Map<string, SearchEntry>()
  for (const row of [...extraRows, ...data.rows]) {
    for (const card of row.items) {
      const id = card.videoId
      if (!id) continue
      const hit = byId.get(id)
      if (hit) {
        if (!hit.sources.includes(row.title)) hit.sources.push(row.title)
        // 일반 행(급상승·분야 등)에도 실린 영상은 뮤직 차트 유래로 다루지 않는다 —
        // 행 순서와 무관하게 music/chartId가 함께 풀려야 선택 시 일관된다
        if (row.kind !== 'chart') {
          hit.music = false
          hit.chartId = null
        }
        // 급상승 행을 뒤에서 만나면 그 카드로 바꿔 전체 순위를 쓴다
        if (hit.rankKind !== 'kr' && KR_RANK_KINDS.has(row.kind)) {
          hit.card = card
          hit.rankKind = 'kr'
        }
        continue
      }
      const tags = card.tags ? [...card.tags.topics, card.tags.vibe ?? '', card.tags.age ?? ''] : []
      const title = card.title ?? ''
      const channel = card.channel ?? ''
      byId.set(id, {
        card,
        sources: [row.title],
        music: row.kind === 'chart',
        chartId: row.kind === 'chart' ? row.chartId ?? null : null,
        rankKind: rankKindOf(row.kind),
        titleN: normalize(title),
        channelN: normalize(channel),
        extraN: normalize([card.category ?? '', ...tags].join(' ')),
        titleCho: chosung(normalize(title)),
        channelCho: chosung(normalize(channel)),
      })
    }
  }
  return Array.from(byId.values())
}

function score(e: SearchEntry, q: string, cho: boolean): number {
  if (cho) {
    if (e.titleCho.startsWith(q)) return 4
    if (e.titleCho.includes(q)) return 3
    if (e.channelCho.includes(q)) return 2
    return 0
  }
  if (e.titleN.startsWith(q)) return 4
  if (e.titleN.includes(q)) return 3
  if (e.channelN.includes(q)) return 2
  if (e.extraN.includes(q)) return 1
  return 0
}

function scoreAll(index: SearchEntry[], query: string): { e: SearchEntry; s: number }[] {
  const q0 = normalize(query)
  if (!q0) return []
  const cho = isChosungQuery(q0)
  const q = cho ? decomposeJamo(q0) : q0
  const scored: { e: SearchEntry; s: number }[] = []
  for (const e of index) {
    const s = score(e, q, cho)
    if (s > 0) scored.push({ e, s })
  }
  return scored
}

// 동점 정렬용 전체 순위 — 급상승 전체 순위가 아닌 카드(행 안 순위)는 뒤로 보낸다
const krRank = (e: SearchEntry) => (e.rankKind === 'kr' && e.card.rank > 0 ? e.card.rank : 999)

/** 점수 내림차순 → 급상승 전체 순위 오름차순 → 제목순. 빈 질의는 빈 결과다. 결과는 limit개로 잘린다. */
export function searchCards(index: SearchEntry[], query: string, limit = SEARCH_LIMIT): SearchEntry[] {
  const scored = scoreAll(index, query)
  scored.sort((a, b) =>
    b.s - a.s
    || krRank(a.e) - krRank(b.e)
    || a.e.titleN.localeCompare(b.e.titleN, 'ko'))
  return scored.slice(0, limit).map((x) => x.e)
}

/** 상한과 무관한 총 매칭 수 — 결과 개수 표기용("N개 중 20개"). */
export function countMatches(index: SearchEntry[], query: string): number {
  return scoreAll(index, query).length
}

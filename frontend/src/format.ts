/** 조회수/좋아요 등 큰 수를 한국식 만/억 단위로 축약한다. 예: 12345 -> "1.2만", 250000000 -> "2.5억" */
export function formatCount(n: number): string {
  const trimmed = (v: number) => v.toFixed(1).replace(/\.0$/, '')
  if (n >= 100_000_000) return `${trimmed(n / 100_000_000)}억`
  if (n >= 10_000) return `${trimmed(n / 10_000)}만`
  return n.toLocaleString('ko-KR')
}

/** ISO 시각을 KST(UTC+9) "HH:MM" 시계 표기로 변환한다. 로컬 타임존과 무관. */
export function formatClockKst(iso: string): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const kst = new Date(t + 9 * 3_600_000)
  const hh = String(kst.getUTCHours()).padStart(2, '0')
  const mm = String(kst.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

/** 상대 시간 표기 — 업로드 경과·마지막 방문 등. 비정상 입력이나 미래 시각은
 *  빈 문자열이다(호출부가 칩 자체를 생략한다). */
export function formatRelative(iso: string, nowMs = Date.now()): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const diff = nowMs - t
  if (diff < 0) return ''
  if (diff < MINUTE_MS) return '방금'
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)}분 전`
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)}시간 전`
  const days = Math.floor(diff / DAY_MS)
  if (days < 7) return `${days}일 전`
  if (days < 30) return `${Math.floor(days / 7)}주 전`
  if (days < 365) return `${Math.floor(days / 30)}개월 전`
  return `${Math.floor(days / 365)}년 전`
}

/** 다음 정시 수집까지 남은 분(1~60). 수집 cron은 매시 정각(UTC minute=0)이고
 *  정각은 모든 타임존에서 같은 순간이므로 KST 변환이 필요 없다. */
export function minutesToNextCollection(nowMs = Date.now()): number {
  const intoHour = nowMs % HOUR_MS
  return Math.max(1, Math.ceil((HOUR_MS - intoHour) / MINUTE_MS))
}

/** 수집 시각이 몇 시간 묵었는지(정수, 내림). 비정상 입력은 0. */
export function hoursSince(iso: string, nowMs = Date.now()): number {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t) || nowMs < t) return 0
  return Math.floor((nowMs - t) / HOUR_MS)
}

/** 카드/히어로에서 YouTube 시청 URL 조립 — 항상 새 탭으로 연다. */
export function youtubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
}

/** YouTube Music 재생 URL — 차트 유래 콘텐츠는 뮤직 앱으로 보낸다. */
export function musicUrl(videoId: string): string {
  return `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`
}

/** UTC 시 버킷 문자열("YYYY-MM-DDTHH") → epoch ms. 숫자 시간축(X 도메인 고정)용. */
export function bucketMs(ts: string): number {
  return Date.parse(`${ts}:00:00Z`)
}

/** epoch ms → KST 표기. coarse=true면 "M/D"(주·월 축 눈금), 아니면 "M/D H시". */
export function formatMsKst(ms: number, coarse = false): string {
  const kst = new Date(ms + 9 * 3_600_000)
  const md = `${kst.getUTCMonth() + 1}/${kst.getUTCDate()}`
  return coarse ? md : `${md} ${kst.getUTCHours()}시`
}

/**
 * UTC 시 버킷 문자열("YYYY-MM-DDTHH")을 KST(UTC+9, DST 없음) 표기로 변환한다.
 * 예: "2026-08-04T15" -> "8/5 0시". Date를 +9h 이동시킨 뒤 getUTC* 접근자로 값을
 * 읽어, 실행 환경의 로컬 타임존과 무관하게 항상 KST 벽시계 값을 얻는다.
 */
export function formatTsKst(ts: string): string {
  const utc = new Date(`${ts}:00:00Z`)
  const kst = new Date(utc.getTime() + 9 * 3_600_000)
  const month = kst.getUTCMonth() + 1
  const day = kst.getUTCDate()
  const hour = kst.getUTCHours()
  return `${month}/${day} ${hour}시`
}

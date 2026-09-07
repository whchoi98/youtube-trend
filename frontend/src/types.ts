export interface Card {
  rank: number; videoId: string; title: string; channel: string;
  views: number; likes: number; category: string; categoryId: string;
  thumbnail: string; publishedAt: string;
  /** 간단한 소개(수집 시 200자 절단). 도입 이전 스냅샷에는 없다. */
  description?: string;
  baseline: string | null; prevRank: number | null;
  delta: number | null; viewsPerHour: number | null;
}

/** 비동기 로드 공용 상태 — 신규 컴포넌트/훅은 이 타입을 재사용한다. */
export type Loadable<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T }
export interface Category { id: string; name: string }
export interface HistoryPoint { ts: string; rank: number | null; views: number }
// entered/exited는 첫 버킷(비교 기준 없음)에서 null이다 — null vs 0 계약
export interface TrendBucket { ts: string; shares: Record<string, number>; entered: number | null; exited: number | null }

/** AI 태깅 결과 — 수집 후 배치 태깅이라 없을 수 있다(카드에 tags 필드 자체가 없음).
 *  comment는 한 줄 AI 분석(80자 상한) — 도입 이전 버킷의 태그에는 없다. */
export interface Tags { topics: string[]; age: string | null; vibe: string | null; comment?: string | null }

/** 순위 스파크라인 포인트 — 시간 버킷("YYYY-MM-DDTHH")과 그 시각 순위. */
export interface RankPoint { ts: string; rank: number | null }

export interface HomeCard extends Card {
  tags?: Tags
  /** top10 행 상위 10개 카드에만 실리는 최근 6시간 순위(시간 오름차순).
   *  기록 없음은 빈 배열, 필드 부재는 미제공(다른 행·구버전 응답)이다. */
  rankHistory?: RankPoint[]
}

/** 홈 스트립 행. 'quiz'·'bookmarks'·'since'는 클라이언트에서 만드는 행이다
 *  (퀴즈 결과 / 이 기기의 관심 영상 / 지난 방문 이후 새로 뜬 영상). */
export type RowKind =
  | 'top10' | 'accel' | 'new' | 'climb' | 'chart' | 'spotlight' | 'topic'
  | 'vibe' | 'category' | 'region' | 'quiz' | 'bookmarks' | 'since'
export interface HomeRow {
  kind: RowKind
  title: string
  categoryId?: string
  regionCode?: string
  chartId?: string
  spotId?: string
  items: HomeCard[]
}

/** '지금 뜨는 채널' 랭킹 항목 — 급상승 기여(합산 조회수) 기준.
 *  subscribers는 비공개 채널이면 null이다(실측 0과 구분). */
export interface ChannelStat {
  rank: number
  channelId: string
  name: string
  thumbnail: string
  subscribers: number | null
  totalViews: number | null
  trendingCount: number
  trendingViews: number
  topVideoId: string
  topVideoTitle: string
}

/** Top30 분야 분포 — 8분야 정의 순서(색 슬롯) + count>0일 때만 붙는 기타(id ""). */
export interface CategoryShare { id: string; name: string; count: number }

export interface HomeHero extends HomeCard { tenureHours: number; heroThumbnail: string }
export interface HomeData {
  capturedAt: string
  tagged: boolean
  llmEnabled: boolean
  insights: string[]
  hero: HomeHero | null
  rows: HomeRow[]
  channels: ChannelStat[] | null
  /** 구버전 백엔드 응답에는 없을 수 있다 — 없으면 분포 바를 그리지 않는다. */
  categoryShares?: CategoryShare[]
}

export interface QuizAnswers { mood: string; time: string; style: string }
export interface QuizResult { type: string; items: HomeCard[] }

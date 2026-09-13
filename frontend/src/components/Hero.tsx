import { useState } from 'react'
import type { HomeCard, HomeHero } from '../types'
import { formatCount, formatRelative, musicUrl, youtubeUrl } from '../format'
import { BookmarkIcon, CompareIcon, ShareIcon } from './Icons'

function maxresUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/maxresdefault.jpg`
}

/** 홈 최상단 히어로. 기본은 전체 1위 영상이고, 타일에서 콘텐츠를 선택하면
 *  넷플릭스 빌보드처럼 그 콘텐츠의 제목·카테고리·간단한 소개·링크로 바뀐다.
 *  maxres가 없는 영상(404)은 onError로 저장된 일반 썸네일로 폴백한다.
 *  콘텐츠 블록은 videoId를 key로 재마운트해 전환 연출(hero-in)이 매번 재생된다. */
export function Hero({ hero, selected, music, bookmarked, compared, sourceLabel, onQuiz, onClear, onBookmark, onShare, onCompare }: {
  hero: HomeHero | null
  selected: HomeCard | null
  /** 선택 콘텐츠가 YouTube Music 차트 유래면 뮤직 링크로 보낸다 */
  music: boolean
  bookmarked: boolean
  compared: boolean
  sourceLabel: string | null | undefined
  onQuiz: () => void
  onClear: () => void
  onBookmark: () => void
  onShare: () => void
  onCompare: () => void
}) {
  // 실패를 videoId 단위로 기억한다 — boolean이면 표시 대상이 교체돼도 실패
  // 상태가 남아 새 콘텐츠의 maxres 배경까지 비활성화된다
  const [failedId, setFailedId] = useState<string | null>(null)
  const card = selected ?? hero
  if (!card) return null

  const isNew = card.baseline !== null && card.prevRank === null
  // 차트 밖 관심 영상(rank 0)은 저장된 썸네일밖에 없다 — maxres를 시도하되 실패 시 폴백
  const maxres = selected ? maxresUrl(selected.videoId) : hero?.heroThumbnail ?? ''
  const bg = failedId === card.videoId || !maxres ? card.thumbnail : maxres
  const vph = card.viewsPerHour !== null && card.viewsPerHour > 0
    ? ` (+${formatCount(card.viewsPerHour)}/시)` : ''
  const uploaded = formatRelative(card.publishedAt)
  const offChart = card.rank <= 0

  // 차트 유래 곡의 rank는 YouTube Music 차트 순위다 — 급상승 순위로 읽히지 않게 구분한다
  const rankLabel = selected
    ? (offChart ? '현재 수집 목록 밖'
      : music ? `YouTube Music 차트 ${card.rank}위` : `${sourceLabel || '한국 급상승'} ${card.rank}위`)
    : `지금 한국 1위${hero && hero.tenureHours > 1 ? ` · ${hero.tenureHours}시간째 차트인` : ''}`

  return (
    <div className="hero">
      {bg && (
        // key=bg: 선택이 바뀌면 배경을 다시 마운트해 페이드인·느린 줌 연출이 매번 재생된다
        <img
          key={bg}
          className="hero-bg"
          src={bg}
          alt=""
          aria-hidden="true"
          onError={() => setFailedId(card.videoId)}
        />
      )}
      <div className="hero-info" key={card.videoId}>
        <div className="hero-rank">
          {rankLabel}
          {card.category && <span className="hero-cat">{card.category}</span>}
          {isNew && <span className="hero-new">오늘 첫 진입</span>}
        </div>
        <h1 className="hero-title">{card.title}</h1>
        {card.description && <p className="hero-desc">{card.description}</p>}
        {card.tags?.comment && (
          <p className="hero-ai"><span className="ai-chip">AI</span>{card.tags.comment}</p>
        )}
        <div className="hero-meta">
          {card.channel}
          {uploaded && ` · ${uploaded} 업로드`}
          {card.views > 0 && ` · 조회 ${formatCount(card.views)}${vph}`}
          {card.likes > 0 && ` · 좋아요 ${formatCount(card.likes)}`}
        </div>
        <div className="hero-actions">
          <a
            className="btn-play"
            href={selected && music ? musicUrl(card.videoId) : youtubeUrl(card.videoId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {selected && music ? '▶ YouTube Music에서 듣기' : '▶ 보러가기'}
          </a>
          <button
            type="button"
            className={bookmarked ? 'btn-icon active' : 'btn-icon'}
            aria-pressed={bookmarked}
            aria-label={bookmarked ? '관심 영상에서 제거' : '관심 영상에 추가'}
            title={bookmarked ? '관심 영상에서 제거' : '관심 영상에 추가 (이 기기에 저장)'}
            onClick={onBookmark}
          >
            <BookmarkIcon filled={bookmarked} />
            <span className="btn-icon-label">{bookmarked ? '저장됨' : '관심'}</span>
          </button>
          <button type="button" className="btn-icon" aria-label="공유" title="링크 공유" onClick={onShare}>
            <ShareIcon />
            <span className="btn-icon-label">공유</span>
          </button>
          <button type="button" className={compared ? 'btn-icon active' : 'btn-icon'} aria-pressed={compared}
            aria-label={compared ? '비교 목록에서 제거' : '비교 목록에 추가'} title="최대 4편의 추이 비교" onClick={onCompare}>
            <CompareIcon /><span className="btn-icon-label">{compared ? '비교 중' : '비교'}</span>
          </button>
          {selected ? (
            <button type="button" className="btn-quiz" onClick={onClear}>
              홈 화면으로
            </button>
          ) : (
            <button type="button" className="btn-quiz" onClick={onQuiz}>
              내 취향 찾기
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

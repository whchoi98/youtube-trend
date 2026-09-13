import type { ExplorerEntry } from '../explorer'
import { formatCount, formatRelative } from '../format'
import { BookmarkIcon, CompareIcon } from './Icons'

export interface ExplorerCardProps {
  entry: ExplorerEntry
  compared: boolean
  compareFull: boolean
  onPick: () => void
  onBookmark: () => void
  onCompare: () => void
}

export function EntryMomentum({ entry }: { entry: ExplorerEntry }) {
  const { card } = entry
  if (!entry.available || card.baseline === null) return <span className="entry-change unknown">비교 기록 없음</span>
  if (card.prevRank === null) return <span className="entry-change fresh">NEW</span>
  if (card.delta === null) return <span className="entry-change unknown">—</span>
  if (card.delta === 0) return <span className="entry-change">순위 유지</span>
  return <span className={`entry-change ${card.delta > 0 ? 'up' : 'down'}`}>{card.delta > 0 ? '▲' : '▼'} {Math.abs(card.delta)}위</span>
}

export function EntryActions({ entry, compared, compareFull, onBookmark, onCompare }: Pick<ExplorerCardProps, 'entry' | 'compared' | 'compareFull' | 'onBookmark' | 'onCompare'>) {
  const saved = entry.savedAt !== null
  return (
    <div className="entry-actions">
      <button
        type="button" className={`entry-save ${saved ? 'active' : ''}`} onClick={onBookmark}
        aria-pressed={saved} aria-label={`${entry.card.title} ${saved ? '저장 해제' : '저장'}`}
        title={saved ? '관심 보관함에서 제거' : '관심 보관함에 저장'}
      ><BookmarkIcon filled={saved} /></button>
      <button
        type="button" className={`entry-compare ${compared ? 'active' : ''}`} onClick={onCompare}
        aria-pressed={compared} disabled={compareFull && !compared}
        aria-label={`${entry.card.title} 비교 ${compared ? '제거' : '추가'}`}
        title={compareFull && !compared ? '한 번에 4편까지 비교할 수 있습니다' : '추이 비교 목록에 추가'}
      ><CompareIcon />{compared ? '비교 중' : '비교'}</button>
    </div>
  )
}

export function ExplorerCard(props: ExplorerCardProps) {
  const { entry, onPick } = props
  const { card } = entry
  return (
    <article className={`explorer-card ${props.compared ? 'is-compared' : ''}`}>
      <button type="button" className="entry-thumbnail" onClick={onPick} aria-label={`${card.title} 상세 보기`}>
        {card.thumbnail && <img key={card.thumbnail} src={card.thumbnail} alt="" loading="lazy" decoding="async" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />}
        {entry.available && card.rank > 0 && <span className="entry-rank">#{card.rank}</span>}
        <span className="entry-thumb-caption">{entry.available ? entry.sourceLabel : '현재 목록 밖 · 저장 정보'}</span>
      </button>
      <div className="entry-body">
        <div className="entry-kicker"><span>{card.category || '미분류'}</span><EntryMomentum entry={entry} /></div>
        <button type="button" className="entry-title" onClick={onPick}>{card.title}</button>
        <p className="entry-channel">{card.channel}</p>
        {entry.available ? (
          <dl className="entry-stats">
            <div><dt>조회수</dt><dd>{formatCount(card.views)}</dd></div>
            <div><dt>시간당 증가</dt><dd>{card.viewsPerHour === null ? '—' : `${card.viewsPerHour > 0 ? '+' : ''}${formatCount(card.viewsPerHour)}`}</dd></div>
          </dl>
        ) : <p className="entry-archived">현재 수집 목록에 없어 저장한 정보로 표시합니다.</p>}
        <div className="entry-footer">
          <span className="entry-age">{entry.available ? formatRelative(card.publishedAt) || '업로드 시각 없음' : '이 기기에 저장됨'}</span>
          <EntryActions {...props} />
        </div>
      </div>
    </article>
  )
}

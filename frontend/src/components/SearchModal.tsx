import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { countMatches, searchCards, type SearchEntry } from '../search'
import { formatCount } from '../format'
import { Modal } from './Modal'
import { SearchIcon } from './Icons'

const LIST_ID = 'search-results'
const optionId = (i: number) => `search-opt-${i}`

/** 전역 검색 모달 — 홈 데이터 전체를 즉시 검색(서버 호출 없음). ↑↓ Enter로
 *  결과를 고르면 그 영상이 히어로에 선택된다. 초성 검색(ㄱㄴㄷ)도 된다. */
export function SearchModal({ index, onClose, onPick }: {
  index: SearchEntry[]
  onClose: () => void
  onPick: (entry: SearchEntry) => void
}) {
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const results = useMemo(() => searchCards(index, q), [index, q])
  const total = useMemo(() => countMatches(index, q), [index, q])

  // Modal이 마운트 시 다이얼로그로 포커스를 옮기므로 그 뒤에 입력창으로 가져온다
  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => setCursor(0), [q])
  // 폴링으로 색인이 바뀌어 결과가 줄면 커서를 범위 안으로 되돌린다(Enter 무반응 방지)
  useEffect(() => {
    setCursor((c) => Math.min(c, Math.max(0, results.length - 1)))
  }, [results.length])

  useEffect(() => {
    if (results.length === 0) return
    document.getElementById(optionId(cursor))?.scrollIntoView({ block: 'nearest' })
  }, [cursor, results.length])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (results.length) setCursor((c) => (c + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (results.length) setCursor((c) => (c - 1 + results.length) % results.length)
    } else if (e.key === 'Enter') {
      const hit = results[cursor]
      if (hit) {
        e.preventDefault()
        onPick(hit)
      }
    }
  }

  const trimmed = q.trim()
  return (
    <Modal onClose={onClose} label="영상 검색" className="search-modal">
      <div className="search-box">
        <SearchIcon />
        <input
          ref={inputRef}
          className="search-input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="제목 · 채널 · 태그 검색 (초성도 가능)"
          aria-label="영상 검색"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={LIST_ID}
          aria-activedescendant={results.length ? optionId(cursor) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <span className="search-count" aria-live="polite">
          {trimmed
            ? (total > results.length ? `${total}개 중 ${results.length}개` : `${results.length}개`)
            : `${index.length}개 영상`}
        </span>
      </div>

      {!trimmed && (
        <p className="search-hint">
          지금 홈에 실린 모든 영상을 검색합니다. <kbd>↑</kbd><kbd>↓</kbd>로 이동, <kbd>Enter</kbd>로 선택
        </p>
      )}
      {trimmed && results.length === 0 && (
        <p className="search-hint">「{trimmed}」에 맞는 영상이 없습니다</p>
      )}

      {/* ul의 tabIndex -1: 스크롤 컨테이너가 Tab 순서에 끼어 포커스 트랩을 벗어나지 않게 한다 */}
      {results.length > 0 && (
        <ul className="search-results" role="listbox" id={LIST_ID} aria-label="검색 결과" tabIndex={-1}>
          {results.map((e, i) => (
            <li key={e.card.videoId} id={optionId(i)} role="option" aria-selected={i === cursor}>
              <button
                type="button"
                className={i === cursor ? 'sr-item active' : 'sr-item'}
                onClick={() => onPick(e)}
                onMouseMove={() => setCursor(i)}
                tabIndex={-1}
              >
                {e.card.thumbnail
                  ? <img src={e.card.thumbnail} alt="" loading="lazy" />
                  : <span className="sr-thumb-fallback" aria-hidden="true" />}
                <span className="sr-body">
                  <span className="sr-title">{e.card.title}</span>
                  <span className="sr-meta">
                    {e.card.channel}
                    {e.card.category ? ` · ${e.card.category}` : ''}
                    {e.card.views > 0 ? ` · 조회 ${formatCount(e.card.views)}` : ''}
                  </span>
                  <span className="sr-src">
                    {e.sources.slice(0, 3).map((s) => <span key={s} className="tagchip">{s}</span>)}
                  </span>
                </span>
                {/* 행 안 순위(분야·국가·채널)는 전체 순위처럼 읽히므로 표시하지 않는다 */}
                {e.card.rank > 0 && e.rankKind === 'kr' && <span className="sr-rank">{e.card.rank}위</span>}
                {e.card.rank > 0 && e.rankKind === 'chart' && <span className="sr-rank">차트 {e.card.rank}위</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

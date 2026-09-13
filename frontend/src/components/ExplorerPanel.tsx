import { useId, useMemo, useRef, useState } from 'react'
import type { Bookmark } from '../bookmarks'
import { comparisonKey, MAX_COMPARISONS, type ComparisonSelection } from '../comparison'
import { downloadCsv } from '../csv'
import { buildExplorerEntries, DEFAULT_EXPLORE, EXPLORE_PAGE_SIZE, explorerCsvRows, filterExplorer, type ExploreFilters, type ExplorerEntry } from '../explorer'
import { formatClockKst, formatCount } from '../format'
import { useToast } from '../toastContext'
import type { HomeData } from '../types'
import { EntryActions, EntryMomentum, ExplorerCard } from './ExplorerCard'
import { BookmarkIcon, CloseIcon, DownloadIcon, FilterIcon, GridIcon, SearchIcon, ShareIcon, TableIcon } from './Icons'
import '../explorer.css'

interface Props {
  data: HomeData | null
  bookmarks: Bookmark[]
  filters: ExploreFilters
  compare: ComparisonSelection[]
  onFiltersChange: (filters: ExploreFilters, replace?: boolean) => void
  onPick: (entry: ExplorerEntry) => void
  onBookmark: (entry: ExplorerEntry) => void
  onCompare: (entry: ExplorerEntry) => void
  onShare: () => void
}

export function ExplorerPanel({ data, bookmarks, filters, compare, onFiltersChange, onPick, onBookmark, onCompare, onShare }: Props) {
  const { toast } = useToast()
  const filtersId = useId()
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const resultsRef = useRef<HTMLDivElement>(null)
  const entries = useMemo(() => buildExplorerEntries(data, bookmarks, filters.source, filters.savedOnly), [data, bookmarks, filters.source, filters.savedOnly])
  const filtered = useMemo(() => filterExplorer(entries, filters), [entries, filters])
  const filterKey = JSON.stringify({ ...filters, layout: null })
  const [pagination, setPagination] = useState({ key: filterKey, page: 1 })
  const pages = Math.max(1, Math.ceil(filtered.length / EXPLORE_PAGE_SIZE))
  const page = pagination.key === filterKey ? Math.min(pagination.page, pages) : 1
  const visible = filtered.slice((page - 1) * EXPLORE_PAGE_SIZE, page * EXPLORE_PAGE_SIZE)
  const compareKeys = new Set(compare.map(comparisonKey))
  const compareFull = compare.length >= MAX_COMPARISONS
  const change = (patch: Partial<ExploreFilters>, replace = false) => onFiltersChange({ ...filters, ...patch }, replace)

  const sources = useMemo(() => {
    const options = [
      { value: 'all', label: '모든 출처' }, { value: 'kr', label: '한국 전체 급상승' },
      { value: 'music', label: 'YouTube Music 전체' }, { value: 'global', label: '해외 급상승 전체' },
      { value: 'spotlight', label: '채널 스포트라이트' },
    ]
    for (const row of data?.rows ?? []) {
      const value = row.kind === 'chart' ? `chart:${row.chartId}` : row.kind === 'region' ? `region:${row.regionCode}` : null
      if (value && !options.some(o => o.value === value)) options.push({ value, label: row.title })
    }
    for (const bookmark of bookmarks) {
      if (!bookmark.chartId) continue
      const value = `chart:${bookmark.chartId}`
      if (!options.some(o => o.value === value)) options.push({ value, label: `보관된 음악 차트 · ${bookmark.chartId}` })
    }
    return options
  }, [data, bookmarks])
  const categories = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of data?.categoryShares ?? []) if (category.id) map.set(category.id, category.name)
    for (const row of data?.rows ?? []) for (const card of row.items) if (card.categoryId) map.set(card.categoryId, card.category || card.categoryId)
    for (const bookmark of bookmarks) if (bookmark.categoryId) map.set(bookmark.categoryId, bookmark.category || bookmark.categoryId)
    return [...map].sort((a, b) => a[1].localeCompare(b[1], 'ko'))
  }, [data, bookmarks])
  const activeCandidates: ({ label: string; patch: Partial<ExploreFilters> } | false | '')[] = [
    filters.query && { label: `검색: ${filters.query}`, patch: { query: '' } },
    filters.source !== 'all' && { label: sources.find(s => s.value === filters.source)?.label ?? filters.source, patch: { source: 'all' } },
    filters.category !== 'all' && { label: categories.find(c => c[0] === filters.category)?.[1] ?? filters.category, patch: { category: 'all' } },
    filters.momentum !== 'all' && { label: filters.momentum === 'new' ? '신규 진입' : '순위 상승', patch: { momentum: 'all' as const } },
  ]
  const active = activeCandidates.filter((v): v is { label: string; patch: Partial<ExploreFilters> } => Boolean(v))

  const exportResults = () => {
    try {
      downloadCsv(`youtube-trends-${filters.savedOnly ? 'saved' : 'explore'}-${new Date().toISOString().slice(0, 10)}.csv`, explorerCsvRows(filtered))
      toast(`${filtered.length}편의 영상 정보를 CSV로 내보냈습니다`, 'success')
    } catch {
      toast('파일을 다운로드하지 못했습니다. 다시 시도해 주세요.', 'error')
    }
  }
  const goPage = (next: number) => {
    setPagination({ key: filterKey, page: next })
    resultsRef.current?.focus({ preventScroll: true })
    resultsRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' })
  }
  const actionsFor = (entry: ExplorerEntry) => ({
    entry, compared: compareKeys.has(comparisonKey({ videoId: entry.card.videoId, chartId: entry.chartId })),
    compareFull, onBookmark: () => onBookmark(entry), onCompare: () => onCompare(entry),
  })

  return (
    <div className="workspace-page explorer-page">
      <div className="workspace-heading">
        <div>
          <p className="workspace-eyebrow">{filters.savedOnly ? 'MY COLLECTION' : 'TREND EXPLORER'}</p>
          <h1>{filters.savedOnly ? '관심 보관함' : '영상 탐색'}<span className="workspace-heading-dot" /></h1>
          <p className="workspace-description">{filters.savedOnly ? '저장한 영상을 다시 보고, 변화를 함께 살펴보세요.' : '지금 주목받는 영상에서 다음 아이디어를 발견하세요.'}</p>
        </div>
        <div className="workspace-actions">
          <button type="button" className="workspace-button" onClick={onShare}><ShareIcon />링크 공유</button>
          <button type="button" className="workspace-button primary" onClick={exportResults} disabled={filtered.length === 0}><DownloadIcon />CSV 내보내기</button>
        </div>
      </div>

      <section className="explorer-controls" aria-label="영상 탐색 필터">
        <div className="explorer-search-row">
          <div className="explorer-search">
            <SearchIcon />
            <input type="search" value={filters.query} maxLength={100} onChange={e => change({ query: e.target.value }, true)}
              aria-label="영상 탐색 검색" placeholder="제목, 채널, 주제로 검색 · 초성도 가능해요" />
            {filters.query && <button type="button" onClick={() => change({ query: '' })} aria-label="검색어 지우기"><CloseIcon /></button>}
          </div>
          <button type="button" className={`saved-filter ${filters.savedOnly ? 'active' : ''}`} aria-pressed={filters.savedOnly}
            onClick={() => change({ savedOnly: !filters.savedOnly })}><BookmarkIcon filled={filters.savedOnly} />관심 영상<span>{bookmarks.length}</span></button>
          <button type="button" className="explorer-filter-toggle" aria-label="상세 필터" aria-expanded={filtersExpanded} aria-controls={filtersId}
            onClick={() => setFiltersExpanded(open => !open)}><FilterIcon />필터{active.length > 0 && <span>{active.length}</span>}</button>
        </div>
        <div className={`explorer-filters ${filtersExpanded ? 'expanded' : ''}`} id={filtersId}>
          <label>출처<select value={filters.source} onChange={e => change({ source: e.target.value })}>
            {sources.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            {!sources.some(s => s.value === filters.source) && <option value={filters.source}>이전 출처 · {filters.source}</option>}
          </select></label>
          <label>카테고리<select value={filters.category} onChange={e => change({ category: e.target.value })}>
            <option value="all">모든 카테고리</option>
            {categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            {filters.category !== 'all' && !categories.some(c => c[0] === filters.category) && <option value={filters.category}>이전 카테고리 · {filters.category}</option>}
          </select></label>
          <label>순위 움직임<select value={filters.momentum} onChange={e => change({ momentum: e.target.value as ExploreFilters['momentum'] })}>
            <option value="all">전체 움직임</option><option value="rising">순위 상승</option><option value="new">신규 진입</option>
          </select></label>
          <div className="explorer-capture"><span className="status-dot" />{data ? `${formatClockKst(data.capturedAt)} 수집 기준` : '저장한 정보로 탐색 중'}</div>
        </div>
        {active.length > 0 && <div className="active-filters">
          {active.map(f => <button type="button" key={f.label} onClick={() => change(f.patch)} aria-label={`${f.label} 필터 해제`}>{f.label}<CloseIcon /></button>)}
          <button type="button" className="filter-reset" onClick={() => onFiltersChange({ ...DEFAULT_EXPLORE, savedOnly: filters.savedOnly, layout: filters.layout })}>필터 초기화</button>
        </div>}
      </section>

      <div className="explorer-results" ref={resultsRef} tabIndex={-1}>
        <div className="explorer-toolbar">
          <p role="status" aria-live="polite"><strong>{filtered.length.toLocaleString('ko-KR')}</strong>편의 영상<span> · 중복 영상 제외</span></p>
          <div className="explorer-display">
            <select aria-label="정렬" value={filters.sort} onChange={e => change({ sort: e.target.value as ExploreFilters['sort'] })}>
              <option value="rank">순위 · 출처별</option><option value="velocity">시간당 증가순</option><option value="views">조회수순</option><option value="recent">최근 업로드순</option><option value="saved">최근 저장순</option>
            </select>
            <div className="view-switch" role="group" aria-label="보기 방식">
              <button type="button" aria-label="카드 보기" aria-pressed={filters.layout === 'grid'} onClick={() => change({ layout: 'grid' })}><GridIcon /></button>
              <button type="button" aria-label="표 보기" aria-pressed={filters.layout === 'table'} onClick={() => change({ layout: 'table' })}><TableIcon /></button>
            </div>
          </div>
        </div>

        {visible.length > 0 && filters.layout === 'grid' && (
          <div className="explorer-grid">{visible.map(entry => <ExplorerCard key={entry.card.videoId} {...actionsFor(entry)} onPick={() => onPick(entry)} />)}</div>
        )}
        {visible.length > 0 && filters.layout === 'table' && (
          <div className="explorer-table-scroll" tabIndex={0} role="region" aria-label="영상 목록 표 · 가로 스크롤 가능">
            <table className="explorer-table">
              <caption className="sr-only">필터에 맞는 영상의 출처, 순위, 조회수와 시간당 증가량</caption>
              <thead><tr><th scope="col">영상</th><th scope="col">순위 · 출처</th><th scope="col">조회수</th><th scope="col">시간당 증가</th><th scope="col">저장 · 비교</th></tr></thead>
              <tbody>{visible.map(entry => <tr key={entry.card.videoId} className={actionsFor(entry).compared ? 'is-compared' : ''}>
                <td><button type="button" className="table-video" onClick={() => onPick(entry)}>
                  <span className="table-thumbnail">{entry.card.thumbnail && <img src={entry.card.thumbnail} alt="" loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />}</span>
                  <span><strong>{entry.card.title}</strong><small>{entry.card.channel}</small></span>
                </button></td>
                <td><strong>{entry.available && entry.card.rank > 0 ? `${entry.card.rank}위` : '현재 목록 밖'}</strong><small>{entry.sourceLabel}</small><EntryMomentum entry={entry} /></td>
                <td className="numeric">{entry.available ? formatCount(entry.card.views) : '—'}</td>
                <td className="numeric">{entry.available && entry.card.viewsPerHour !== null ? `${entry.card.viewsPerHour > 0 ? '+' : ''}${formatCount(entry.card.viewsPerHour)}` : '—'}</td>
                <td><EntryActions {...actionsFor(entry)} /></td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
        {visible.length === 0 && <div className="workspace-empty">
          {filters.savedOnly && bookmarks.length === 0 ? <BookmarkIcon /> : <SearchIcon />}
          <h2>{filters.savedOnly && bookmarks.length === 0 ? '나만의 관심 목록을 만들어 보세요' : '조건에 맞는 영상이 없어요'}</h2>
          <p>{filters.savedOnly && bookmarks.length === 0 ? '영상의 저장 버튼을 누르면 이 기기에서 다시 찾아볼 수 있습니다.' : '검색어를 줄이거나 필터를 바꿔 다른 영상을 찾아보세요.'}</p>
          <button type="button" className="workspace-button primary" onClick={() => onFiltersChange({ ...DEFAULT_EXPLORE })}>전체 영상 탐색</button>
        </div>}
        {pages > 1 && <nav className="explorer-pagination" aria-label="검색 결과 페이지">
          <button type="button" className="workspace-button" disabled={page === 1} onClick={() => goPage(page - 1)}>이전</button>
          <span aria-current="page">{page} <span>/ {pages} 페이지</span></span>
          <button type="button" className="workspace-button" disabled={page === pages} onClick={() => goPage(page + 1)}>다음</button>
        </nav>}
      </div>
      <p className="explorer-footnote">각 영상의 순위는 표시된 출처 기준입니다. ‘—’는 비교할 기록이 없다는 뜻입니다. 관심 영상은 이 기기에 저장됩니다.</p>
    </div>
  )
}

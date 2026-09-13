import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HomeCard, HomeRow, RowKind } from './types'
import { formatClockKst, formatCount, formatRelative, hoursSince, minutesToNextCollection } from './format'
import { getTheme, setTheme } from './theme'
import { buildHash, HOME_ROUTE, useRoute, type ViewKey } from './router'
import { indexHome, type SearchEntry } from './search'
import { BOOKMARKS_MAX, toggleBookmark, useBookmarks } from './bookmarks'
import { buildExplorerEntries, cardFromBookmark, DEFAULT_EXPLORE, resolveDetailEntry, type ExplorerEntry } from './explorer'
import { comparisonKey, MAX_COMPARISONS, type ComparisonSelection } from './comparison'
import { diffNew, readSeen, visit, writeSeen } from './lastVisit'
import { appLinkFor, share } from './share'
import { useToast } from './toastContext'
import { useOnline } from './useOnline'
import { useHomeFeed } from './useHomeFeed'
import { MOD_KEY, useShortcuts } from './useShortcuts'
import { Hero } from './components/Hero'
import { InsightChips } from './components/InsightChips'
import { CategoryBar } from './components/CategoryBar'
import { Row } from './components/Row'
import { ChannelStrip } from './components/ChannelStrip'
import { Sidebar, rowKey } from './components/Sidebar'
import { ErrorBoundary } from './components/ErrorBoundary'
import { isChunkLoadError } from './chunkError'
import { HomeSkeleton, PanelSkeleton } from './components/Skeleton'
import { BackToTop } from './components/BackToTop'
import { ComparisonTray } from './components/ComparisonTray'
import { ArrowRightIcon, BookmarkIcon, ChartIcon, CompareIcon, CompassIcon, HomeIcon, KeyboardIcon, PaletteIcon, RefreshIcon, ReportIcon, SearchIcon } from './components/Icons'

// 서브 화면·모달·선택 추이는 코드 분할 — recharts·react-markdown이 홈 첫 로드에 실리지 않는다
const SelectedTrend = lazy(() => import('./components/SelectedTrend').then((m) => ({ default: m.SelectedTrend })))
const VideoSeriesPanel = lazy(() => import('./components/VideoSeriesPanel').then((m) => ({ default: m.VideoSeriesPanel })))
const ChartSeriesPanel = lazy(() => import('./components/ChartSeriesPanel').then((m) => ({ default: m.ChartSeriesPanel })))
const TrendsPanel = lazy(() => import('./components/TrendsPanel').then((m) => ({ default: m.TrendsPanel })))
const BriefPanel = lazy(() => import('./components/BriefPanel').then((m) => ({ default: m.BriefPanel })))
const QuizModal = lazy(() => import('./components/QuizModal').then((m) => ({ default: m.QuizModal })))
const ThemeModal = lazy(() => import('./components/ThemeModal').then((m) => ({ default: m.ThemeModal })))
const SearchModal = lazy(() => import('./components/SearchModal').then((m) => ({ default: m.SearchModal })))
const ShortcutsModal = lazy(() => import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })))
const ExplorerPanel = lazy(() => import('./components/ExplorerPanel').then((m) => ({ default: m.ExplorerPanel })))
const ComparePanel = lazy(() => import('./components/ComparePanel').then((m) => ({ default: m.ComparePanel })))

type ModalKey = 'quiz' | 'theme' | 'search' | 'help' | null

const CLOCK_MS = 30_000
// 수집이 이만큼 묵으면 톱바 표기를 지연 경고로 바꾼다(수집은 매시 정각)
const STALE_HOURS = 2
const TITLE_BASE = 'YouTube Trend Monitor'
// 첫 화면에 보이는 행은 즉시 그린다 — 나머지는 뷰포트 근접 시 렌더
const EAGER_ROWS = 2

/** 상단 메뉴 — 화면 전환은 해시 라우트를 바꾼다(뒤로가기·링크 공유 대상). */
const VIEWS: { key: ViewKey; label: string }[] = [
  { key: 'home', label: '홈' },
  { key: 'explore', label: '영상 탐색' },
  { key: 'compare', label: '비교 분석' },
  { key: 'series', label: '시계열 추이' },
  { key: 'trends', label: '점유율 · 리포트' },
]
const VIEW_ICONS = { home: HomeIcon, explore: CompassIcon, compare: CompareIcon, series: ChartIcon, trends: ReportIcon }
const MOBILE_LABELS = { home: '홈', explore: '탐색', compare: '비교', series: '시계열', trends: '리포트' }

const ROW_HINTS: Partial<Record<RowKind, string>> = {
  topic: 'AI 태깅 · 추정',
  vibe: 'AI 태깅 · 추정',
  accel: '시간당 증가 기준',
  new: '기준선에 없던 신규 차트인',
  climb: '순위 상승폭 기준',
  spotlight: '공식 채널 인기 영상',
  chart: 'YouTube Music 공식 차트',
}

function scrollTop(smooth = true) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: smooth && !reduce ? 'smooth' : 'auto' })
}

export default function App() {
  const { route, navigate, replace } = useRoute()
  const { toast } = useToast()
  const online = useOnline()
  const bookmarks = useBookmarks()
  const { home, refreshing: busy, refreshError, reload: loadHome } = useHomeFeed(online)
  const [quizRow, setQuizRow] = useState<HomeRow | null>(null)
  // 지난 방문 이후 새로 뜬 영상 id — 세션 첫 로드에 한 번 계산한다
  const [sinceIds, setSinceIds] = useState<string[] | null>(null)
  const [sinceAt, setSinceAt] = useState<string | null>(null)
  const [theme, setThemeState] = useState<string>(() => getTheme())
  const [modal, setModal] = useState<ModalKey>(null)
  // 서브 화면 패널은 수동 새로고침 때만 remount로 재조회한다
  const [panelKey, setPanelKey] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const view = route.view
  const focus = view === 'home' ? route.focus : null
  const data = home.status === 'ready' ? home.data : null

  // 시계 — 다음 수집 카운트다운·수집 지연 표기 갱신
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), CLOCK_MS)
    return () => clearInterval(id)
  }, [])

  // 수동 새로고침 — 화면을 지우지 않고(조용히) 갱신한 뒤 결과를 토스트로 알린다
  const refresh = useCallback(() => {
    if (busy) return
    setPanelKey((k) => k + 1)
    loadHome().then((r) => {
      if (r === 'ok') toast('최신 데이터로 갱신했습니다', 'success')
      else if (r === 'error') toast('갱신에 실패했습니다 — 잠시 후 다시 시도하세요', 'error')
    })
  }, [busy, loadHome, toast])

  // 오프라인 → 온라인 복귀 시 자동 갱신
  const wasOffline = useRef(false)
  useEffect(() => {
    if (!online) {
      wasOffline.current = true
      return
    }
    if (wasOffline.current) {
      wasOffline.current = false
      toast('다시 온라인 — 데이터를 갱신합니다', 'success')
    }
  }, [online, loadHome, toast])

  useEffect(() => {
    const label = VIEWS.find((v) => v.key === view)?.label ?? ''
    document.title = view === 'home' ? `${TITLE_BASE} — KR 급상승` : `${TITLE_BASE} — ${label}`
  }, [view])

  const selectTheme = (id: string) => {
    setTheme(id)
    setThemeState(id)
  }

  const bookmarkIds = useMemo(() => new Set(bookmarks.map((b) => b.videoId)), [bookmarks])
  const bookmarkById = useMemo(() => new Map(bookmarks.map((b) => [b.videoId, b])), [bookmarks])
  const exploreIndex = useMemo(() => buildExplorerEntries(data, bookmarks), [data, bookmarks])
  const libraryIndex = useMemo(() => buildExplorerEntries(data, bookmarks, 'all', true), [data, bookmarks])
  const comparisonIndex = useMemo<SearchEntry[]>(() => [
    ...exploreIndex,
    ...libraryIndex.map(e => ({ ...e, rankKind: e.chartId ? 'chart' as const : e.rankKind })),
    ...(data?.rows.filter(r => r.kind === 'chart').flatMap(row => indexHome({ ...data, rows: [row] })) ?? []),
  ], [exploreIndex, libraryIndex, data])

  // 모든 행의 카드 — videoId → 카드(첫 등장 우선; top10 행이 앞이라 rankHistory가 보존된다).
  // URL의 선택 영상, 검색, 관심·지난 방문 행을 이 맵으로 해석한다.
  const cardById = useMemo(() => {
    const m = new Map<string, HomeCard>()
    for (const entry of exploreIndex) m.set(entry.card.videoId, entry.card)
    if (quizRow) for (const c of quizRow.items) if (!m.has(c.videoId)) m.set(c.videoId, c)
    // 차트 밖 관심 영상은 저장본으로 복원 — 히어로 선택이 가능해야 한다
    for (const b of bookmarks) if (!m.has(b.videoId)) m.set(b.videoId, cardFromBookmark(b))
    return m
  }, [exploreIndex, quizRow, bookmarks])

  const resolveEntry = useCallback((videoId: string, chartId: string | null) =>
    resolveDetailEntry(data, bookmarks, videoId, chartId, cardById.get(videoId)), [data, bookmarks, cardById])

  // 차트에서 빠진 영상은 메타데이터만 복원한다. 다른 출처의 현재 순위를 가져오지 않는다.
  const resolveCard = useCallback((videoId: string, chartId: string | null): HomeCard | undefined => {
    return resolveEntry(videoId, chartId)?.card
  }, [resolveEntry])

  const selected = view === 'home' && route.video ? resolveCard(route.video, route.chart) ?? null : null

  // 데이터 회전으로 선택 영상이 사라졌으면 URL을 정정한다(히스토리 항목을 남기지 않는다)
  useEffect(() => {
    if (data && view === 'home' && route.video && !cardById.has(route.video)) {
      replace({ ...route, video: null, music: false, chart: null })
    }
  }, [data, view, route, cardById, replace])

  // 클라이언트 행 — 관심 영상(이 기기 저장), 지난 방문 이후 새로 뜬 영상
  const bookmarkRow = useMemo<HomeRow | null>(() => {
    if (bookmarks.length === 0) return null
    return {
      kind: 'bookmarks', title: '내 관심 영상',
      items: bookmarks.map((b) => resolveCard(b.videoId, b.chartId) ?? cardFromBookmark(b)),
    }
  }, [bookmarks, resolveCard])

  const sinceRow = useMemo<HomeRow | null>(() => {
    if (!sinceIds || !data) return null
    const items = sinceIds
      .map((id) => cardById.get(id))
      .filter((c): c is HomeCard => Boolean(c) && (c as HomeCard).rank > 0)
    return items.length > 0 ? { kind: 'since', title: '지난 방문 이후 새로 뜬 영상', items } : null
  }, [sinceIds, data, cardById])

  // 세션 첫 ready에 한 번 — 마지막 방문 기준과 비교하고 기준을 갱신한다
  const seenChecked = useRef(false)
  useEffect(() => {
    if (!data || seenChecked.current) return
    seenChecked.current = true
    const top = data.rows.find((r) => r.kind === 'top10')
    const ids = top ? top.items.map((c) => c.videoId) : []
    if (ids.length === 0) return
    const { baseline, next } = visit(readSeen(), ids, Date.now())
    const fresh = diffNew(baseline, ids)
    if (baseline && fresh.length > 0) {
      setSinceIds(fresh)
      setSinceAt(baseline.at)
      toast(`지난 방문 이후 새로 뜬 영상 ${fresh.length}편`)
    }
    if (next) writeSeen(next)
  }, [data, toast])

  // '지금 뜨는 채널' 스트립을 끼울 앵커 행 — 급증 행 뒤, 없으면 TOP 10 뒤
  const channelAnchor = useMemo(() => {
    if (!data) return 'accel'
    return data.rows.some((r) => r.kind === 'accel') ? 'accel' : 'top10'
  }, [data])

  // 포커스된 주제의 원본 행 — 타일 선택 시 차트 id·music 유래를 알아야 한다
  const focusSrc = useMemo<HomeRow | null>(() => {
    if (!focus || !data) return null
    return data.rows.find((r) => rowKey(r) === focus) ?? null
  }, [focus, data])

  // 포커스된 주제를 TOP 20 큰 순위 숫자 행으로 변환. 폴링으로 주제가
  // 사라지면 null이 되어 아래 effect가 URL을 홈으로 정정한다.
  const focusRow = useMemo<HomeRow | null>(() => {
    if (!focusSrc) return null
    const items = focusSrc.items.slice(0, 20)
    return { kind: 'top10', title: `${focusSrc.title} — TOP ${items.length}`, items }
  }, [focusSrc])

  useEffect(() => {
    if (focus && data && !focusRow) replace({ ...route, focus: null })
  }, [focus, data, focusRow, replace, route])

  const activeCategory = focus?.startsWith('cat-') ? focus.slice(4) : null

  // 검색 색인 — 홈 행 + 클라이언트 행. 데이터가 바뀔 때만 다시 만든다
  const searchIndex = useMemo(() => {
    if (!data) return [] as SearchEntry[]
    const extra = [bookmarkRow, sinceRow, quizRow].filter((r): r is HomeRow => r !== null)
    return indexHome(data, extra)
  }, [data, bookmarkRow, sinceRow, quizRow])

  // ---- 상호작용 ---------------------------------------------------------
  const selectCard = (card: HomeCard, music = false, chartId: string | null = null) => {
    navigate({ ...route, view: 'home', focus, video: card.videoId, music: music || chartId !== null, chart: chartId })
    scrollTop()
  }
  /** 행에서 타일을 골랐을 때 — 차트 행이면 차트 id를 실어 추이를 차트 시계열로 그린다 */
  const selectFromRow = (row: HomeRow) => (card: HomeCard) =>
    selectCard(card, row.kind === 'chart', row.kind === 'chart' ? row.chartId ?? null : null)
  const selectBookmarked = (card: HomeCard) => {
    const b = bookmarkById.get(card.videoId)
    selectCard(card, b?.music ?? false, b?.chartId ?? null)
  }
  const clearSelected = () => navigate({ ...route, view: 'home', focus, video: null, music: false, chart: null })
  const switchView = (v: ViewKey) => {
    navigate({ ...route, view: v, focus: null, video: null, music: false, chart: null })
    scrollTop(false)
  }
  const openExplorer = (savedOnly = false) => {
    navigate({ ...route, view: 'explore', focus: null, video: null, music: false, chart: null, explore: { ...DEFAULT_EXPLORE, savedOnly } })
    scrollTop(false)
  }
  const setFocus = (key: string | null) => {
    navigate({ ...route, view: 'home', focus: key })
  }
  const pickCategory = (id: string) => {
    if (!data?.rows.some((r) => r.kind === 'category' && r.categoryId === id)) return
    setFocus(`cat-${id}`)
    scrollTop()
  }
  const closeModal = () => setModal(null)
  // 모달 청크(코드 분할)를 못 불러오거나 모달 렌더가 깨지면 앱 전체 대신 모달만 닫고 알린다
  const onModalError = useCallback((error: Error) => {
    toast(isChunkLoadError(error)
      ? '새 버전이 배포되어 창을 불러오지 못했습니다 — 새로고침해 주세요'
      : '창을 그리지 못했습니다 — 다시 시도해 주세요', 'error')
    setModal(null)
  }, [toast])
  const onPickSearch = (e: SearchEntry) => {
    closeModal()
    if (e.rankKind === 'kr') {
      selectCard(e.card, false, null)
      return
    }
    const b = bookmarkById.get(e.card.videoId)
    selectCard(e.card, e.music || b?.music === true, e.chartId ?? b?.chartId ?? null)
  }

  const heroCard = selected ?? data?.hero ?? null
  const heroMusic = selected ? route.music : false
  const heroChart = selected ? route.chart : null
  const heroEntry = selected ? resolveEntry(selected.videoId, heroChart) : null
  const saveCard = (card: HomeCard, music: boolean, chart: string | null) => {
    if (!bookmarkIds.has(card.videoId) && bookmarks.length >= BOOKMARKS_MAX) {
      toast(`관심 영상은 ${BOOKMARKS_MAX}편까지 저장할 수 있습니다. 보관함에서 한 편을 지워 주세요.`)
      return
    }
    const { saved, persisted } = toggleBookmark(card, music, chart)
    if (!persisted) {
      // 프라이빗 모드·저장 차단 — 세션 메모리로만 동작한다는 사실을 숨기지 않는다
      toast(saved
        ? '관심 영상에 추가했습니다 — 이 브라우저는 저장을 막아 새로고침하면 사라집니다'
        : '관심 영상에서 제거했습니다 — 이 브라우저는 저장을 막아 새로고침하면 되살아납니다', 'error')
      return
    }
    toast(saved ? '관심 보관함에 저장했습니다' : '관심 영상에서 제거했습니다',
      saved ? 'success' : 'info')
  }
  const onBookmark = () => {
    if (heroCard) saveCard(heroCard, heroMusic, heroChart)
  }
  const toggleCompare = (selection: ComparisonSelection) => {
    const exists = route.compare.some(s => comparisonKey(s) === comparisonKey(selection))
    if (!exists && route.compare.length >= MAX_COMPARISONS) {
      toast('한 번에 4편까지 비교할 수 있습니다. 목록에서 한 편을 빼 주세요.')
      return
    }
    navigate(current => {
      const selected = current.compare.some(s => comparisonKey(s) === comparisonKey(selection))
      return { ...current, compare: selected
        ? current.compare.filter(s => comparisonKey(s) !== comparisonKey(selection))
        : [...current.compare, selection].slice(0, MAX_COMPARISONS) }
    })
  }
  const removeComparison = (selection: ComparisonSelection) =>
    navigate(current => ({ ...current, compare: current.compare.filter(s => comparisonKey(s) !== comparisonKey(selection)) }))
  const shareWorkspace = async () => {
    const result = await share({
      title: `YouTube Trend Monitor · ${view === 'compare' ? '영상 비교' : '영상 탐색'}`,
      text: view === 'compare' ? '선택한 영상의 추이를 함께 살펴보세요.' : '이 조건으로 찾은 영상을 함께 살펴보세요.',
      url: appLinkFor(buildHash(route)),
    })
    if (result === 'copied') toast('현재 조건이 담긴 링크를 복사했습니다', 'success')
    else if (result === 'failed') toast('공유하지 못했습니다. 주소창의 링크를 복사해 주세요.', 'error')
  }
  const pickExplorerEntry = (entry: ExplorerEntry) => selectCard(entry.card, entry.music, entry.chartId)
  const onShare = async () => {
    if (!heroCard) return
    const url = appLinkFor(buildHash({
      ...HOME_ROUTE, video: heroCard.videoId, music: heroMusic, chart: heroChart,
    }))
    // 차트 유래 곡의 rank는 YouTube Music 차트 순위다 — 급상승 순위로 적지 않는다(히어로 라벨과 동일 규칙)
    const rank = heroCard.rank > 0
      ? (heroMusic ? `YouTube Music 차트 ${heroCard.rank}위 · ` : `${heroEntry?.sourceLabel || '한국 급상승'} ${heroCard.rank}위 · `)
      : ''
    const out = await share({ title: heroCard.title, text: `${rank}${heroCard.title} — ${heroCard.channel}`, url })
    if (out === 'copied') toast('링크를 복사했습니다', 'success')
    else if (out === 'failed') toast('공유할 수 없습니다 — 주소창의 링크를 복사해 주세요', 'error')
  }

  useShortcuts({
    onSearch: () => setModal('search'),
    onView: switchView,
    onRefresh: refresh,
    onTheme: () => setModal('theme'),
    onHelp: () => setModal('help'),
  }, modal === null)

  // ---- 톱바 상태 ---------------------------------------------------------
  const staleHours = data ? hoursSince(data.capturedAt, nowMs) : 0
  const statusText = data
    ? (staleHours >= STALE_HOURS
      ? `수집 ${formatClockKst(data.capturedAt)} · ${staleHours}시간 지연`
      : `수집 ${formatClockKst(data.capturedAt)} · 다음 ${minutesToNextCollection(nowMs)}분 후`)
    : ''

  const bookmarkMeta = (c: HomeCard) => c.rank > 0
    ? <span>조회 {formatCount(c.views)}</span>
    : <span className="chip-out">지금은 차트 밖</span>

  return (
    <div className={`app ${route.compare.length > 0 && view !== 'compare' ? 'has-comparisons' : ''}`}>
      <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus() }}>본문으로 건너뛰기</a>
      <header className="topbar">
        <a className="logo" href={buildHash({ ...route, view: 'home', focus: null, video: null, music: false, chart: null })} onClick={() => scrollTop(false)}>
          <span className="logo-mark" aria-hidden="true"><span /></span><span className="logo-wordmark"><small>YOUTUBE</small>TREND MONITOR</span>
        </a>
        <nav className="nav-tabs" aria-label="주요 메뉴">
          {VIEWS.map((v) => {
            const Icon = VIEW_ICONS[v.key]
            return <a
              key={v.key}
              href={buildHash({ ...route, view: v.key, focus: null, video: null, music: false, chart: null })}
              aria-label={v.label}
              aria-current={view === v.key ? 'page' : undefined}
              className={view === v.key ? 'nav-tab active' : 'nav-tab'}
              onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); switchView(v.key) } }}
            >
              <Icon /><span className="nav-label-full">{v.label}</span><span className="nav-label-short" aria-hidden="true">{MOBILE_LABELS[v.key]}</span>
            </a>
          })}
        </nav>
        {data && (
          <span
            className={staleHours >= STALE_HOURS ? 'last-at stale' : 'last-at'}
            title="수집은 매시 정각(KST)에 실행됩니다"
          >
            {statusText}
          </span>
        )}
        <div className="spacer" />
        <button type="button" className="tb-btn" onClick={() => setModal('search')} aria-label="검색 (단축키 /)" title={`검색 — / 또는 ${MOD_KEY}K`}>
          <SearchIcon />
          <span className="tb-label">검색</span>
          <kbd className="tb-kbd">/</kbd>
        </button>
        <button type="button" className={`tb-btn tb-saved ${view === 'explore' && route.explore.savedOnly ? 'active' : ''}`} onClick={() => openExplorer(true)} aria-label={`관심 보관함 ${bookmarks.length}편`} title="관심 보관함">
          <BookmarkIcon /><span className="tb-save-count">{bookmarks.length}</span>
        </button>
        <button type="button" className="tb-btn" onClick={refresh} disabled={busy} aria-label="새로고침 (단축키 r)" title="새로고침 — r">
          {busy ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
          <span className="tb-label">새로고침</span>
        </button>
        <button type="button" className="tb-btn" onClick={() => setModal('theme')} aria-label="테마 (단축키 t)" title="테마 — t">
          <PaletteIcon />
          <span className="tb-label">테마</span>
        </button>
        <button type="button" className="tb-btn tb-help" onClick={() => setModal('help')} aria-label="키보드 단축키 (단축키 ?)" title="단축키 — ?">
          <KeyboardIcon />
        </button>
        {/* sticky 헤더 안에 절대 배치 — 히어로의 음수 마진에 가려지지 않고 헤더와 함께 고정된다 */}
        {!online && (
          <div className="offline-banner" role="status">
            오프라인 — 마지막으로 받은 데이터를 표시합니다. 연결되면 자동으로 갱신됩니다.
          </div>
        )}
      </header>

      <main id="main-content" tabIndex={-1}>
      {refreshError && data && <div className="refresh-notice" role="status"><span>마지막으로 받은 데이터를 표시하고 있습니다. {refreshError}</span><button type="button" disabled={busy} onClick={refresh}>다시 시도</button></div>}

      {view === 'home' && home.status === 'loading' && !selected && <HomeSkeleton />}

      {view === 'home' && home.status === 'error' && (
        <div className={selected ? 'refresh-notice' : 'msg'} role="alert">
          <p>{home.message}</p>
          <button type="button" className="tb-btn" onClick={() => loadHome()}>다시 시도</button>
        </div>
      )}

      {view === 'home' && (data || selected) && (
        <ErrorBoundary resetKey={data?.capturedAt ?? selected?.videoId} label="홈 화면을 그리지 못했습니다">
          <Hero
            hero={data?.hero ?? null}
            selected={selected}
            music={route.music}
            bookmarked={heroCard ? bookmarkIds.has(heroCard.videoId) : false}
            onQuiz={() => setModal('quiz')}
            onClear={clearSelected}
            onBookmark={onBookmark}
            onShare={onShare}
            compared={heroCard ? route.compare.some(s => s.videoId === heroCard.videoId && s.chartId === heroChart) : false}
            onCompare={() => { if (heroCard) toggleCompare({ videoId: heroCard.videoId, chartId: heroChart }) }}
            sourceLabel={heroEntry?.rankKind === 'kr' ? '한국 급상승' : heroEntry?.sourceLabel}
          />
          {selected && selected.rank > 0 && (
            <section className="panel hero-trend">
              <h2>선택한 콘텐츠 추이</h2>
              <ErrorBoundary resetKey={selected.videoId} label="추이 차트를 그리지 못했습니다">
                <Suspense fallback={<PanelSkeleton height={200} />}>
                  <SelectedTrend card={selected} chartId={route.chart} />
                </Suspense>
              </ErrorBoundary>
            </section>
          )}
          {data && <>
          <InsightChips items={data.insights} />
          {data.categoryShares && data.categoryShares.length > 0 && (
            <CategoryBar shares={data.categoryShares} activeId={activeCategory} onPick={pickCategory} />
          )}
          {!focus && <section className="discovery-callout" aria-label="영상 탐색 바로가기">
            <div className="discovery-copy"><span className="discovery-icon"><CompassIcon /></span><div><h2>한 편의 발견에서, 트렌드의 흐름까지</h2><p>{exploreIndex.length.toLocaleString('ko-KR')}편을 검색하고, 최대 4편의 성장 추이를 비교해 보세요.</p></div></div>
            <div className="discovery-actions"><button type="button" onClick={() => openExplorer(true)}><BookmarkIcon />관심 보관함<span>{bookmarks.length}</span></button><button type="button" className="discovery-primary" onClick={() => openExplorer()}>영상 탐색<ArrowRightIcon /></button></div>
          </section>}

          <div className="home-layout">
            <Sidebar rows={data.rows} focus={focus} onSelect={setFocus} />
            <div className="rows">
              {focusRow ? (
                <Row
                  row={focusRow}
                  eager
                  onTile={focusSrc ? selectFromRow(focusSrc) : selectCard}
                />
              ) : (
                <>
                  {bookmarkRow && (
                    <Row
                      row={bookmarkRow}
                      eager
                      hint="이 기기에 저장 · 관심 보관함에서 관리"
                      meta={bookmarkMeta}
                      onTile={selectBookmarked}
                    />
                  )}
                  {sinceRow && (
                    <Row
                      row={sinceRow}
                      eager
                      hint={sinceAt ? `${formatRelative(sinceAt, nowMs) || '직전'} 방문 기준` : undefined}
                      onTile={selectCard}
                    />
                  )}
                  {quizRow && <Row row={quizRow} eager hint="퀴즈 맞춤" onTile={selectCard} />}
                  {data.rows.map((row, i) => (
                    <Fragment key={rowKey(row)}>
                      <Row
                        row={row}
                        eager={i < EAGER_ROWS}
                        hint={ROW_HINTS[row.kind]}
                        onTile={selectFromRow(row)}
                        limit={row.kind === 'top10' ? 10 : undefined}
                      />
                      {row.kind === channelAnchor && data.channels && data.channels.length > 0 && (
                        <ChannelStrip channels={data.channels} />
                      )}
                    </Fragment>
                  ))}
                  {!data.tagged && data.llmEnabled && (
                    <div className="msg small">AI 태깅 진행 중 — 잠시 후 주제별 행이 추가됩니다</div>
                  )}
                </>
              )}
            </div>
          </div>
          </>}
        </ErrorBoundary>
      )}

      {view === 'explore' && (
        <ErrorBoundary resetKey={`${panelKey}-${home.status}`} label="영상 탐색을 불러오지 못했습니다">
          {home.status === 'loading' && !route.explore.savedOnly ? <div className="page"><PanelSkeleton height={500} /></div>
            : home.status === 'error' && !route.explore.savedOnly ? <div className="msg" role="alert"><p>{home.message}</p><button type="button" className="tb-btn" onClick={() => loadHome()}>다시 시도</button></div>
            : <Suspense fallback={<div className="page"><PanelSkeleton height={500} /></div>}>
              {home.status === 'error' && <div className="refresh-notice" role="status"><span>현재 데이터를 불러오지 못해 저장한 정보로 표시합니다.</span><button type="button" onClick={refresh}>다시 시도</button></div>}
              <ExplorerPanel data={data} bookmarks={bookmarks} filters={route.explore} compare={route.compare}
                onFiltersChange={(explore, shouldReplace) => (shouldReplace ? replace : navigate)({ ...route, explore })}
                onPick={pickExplorerEntry} onBookmark={entry => saveCard(entry.card, entry.music, entry.chartId)}
                onCompare={entry => toggleCompare({ videoId: entry.card.videoId, chartId: entry.chartId })}
                onShare={shareWorkspace} />
            </Suspense>}
        </ErrorBoundary>
      )}

      {view === 'compare' && (
        <ErrorBoundary resetKey={panelKey} label="비교 분석을 불러오지 못했습니다">
          <Suspense fallback={<div className="page"><PanelSkeleton height={500} /></div>}>
            <ComparePanel key={panelKey} selections={route.compare} index={comparisonIndex}
              hours={route.compareHours} metric={route.compareMetric}
              onHoursChange={compareHours => navigate({ ...route, compareHours })}
              onMetricChange={compareMetric => navigate({ ...route, compareMetric })}
              onRemove={removeComparison} onBrowse={() => openExplorer()} onShare={shareWorkspace} />
          </Suspense>
        </ErrorBoundary>
      )}

      {view === 'series' && (
        <div className="page">
          <section className="panel">
            <h2>영상 시계열</h2>
            <ErrorBoundary resetKey={panelKey} label="시계열 패널을 그리지 못했습니다">
              <Suspense fallback={<PanelSkeleton />}>
                <VideoSeriesPanel key={`series-${panelKey}`} />
              </Suspense>
            </ErrorBoundary>
          </section>
          <section className="panel">
            <h2>YouTube Music 시계열</h2>
            <ErrorBoundary resetKey={panelKey} label="차트 시계열 패널을 그리지 못했습니다">
              <Suspense fallback={<PanelSkeleton />}>
                <ChartSeriesPanel key={`chart-series-${panelKey}`} />
              </Suspense>
            </ErrorBoundary>
          </section>
        </div>
      )}

      {view === 'trends' && (
        <div className="page">
          <section className="panel">
            <h2>카테고리 점유율 추이</h2>
            <ErrorBoundary resetKey={panelKey} label="점유율 차트를 그리지 못했습니다">
              <Suspense fallback={<PanelSkeleton />}>
                <TrendsPanel key={`trends-${panelKey}`} />
              </Suspense>
            </ErrorBoundary>
          </section>
          <section className="panel">
            <h2>AI 브리핑</h2>
            <ErrorBoundary resetKey={panelKey} label="브리핑 패널을 그리지 못했습니다">
              <Suspense fallback={<PanelSkeleton height={120} />}>
                <BriefPanel key={`brief-${panelKey}`} />
              </Suspense>
            </ErrorBoundary>
          </section>
        </div>
      )}

      </main>
      <footer className="site-footer"><span>YOUTUBE TREND MONITOR</span><p>수집된 데이터로 읽는 영상의 흐름 · 매시간 업데이트</p></footer>
      {view !== 'compare' && <ComparisonTray selections={route.compare} index={comparisonIndex} onRemove={removeComparison} onClear={() => navigate({ ...route, compare: [] })} onOpen={() => switchView('compare')} />}
      <BackToTop />

      {/* 모달 청크 로드 실패·렌더 오류는 모달만 닫고 토스트로 알린다(resetKey=modal: 닫히면 경계가 초기화된다) */}
      <ErrorBoundary resetKey={modal} fallback={null} onError={onModalError}>
        <Suspense fallback={null}>
          {modal === 'quiz' && <QuizModal onClose={closeModal} onResult={setQuizRow} />}
          {modal === 'theme' && <ThemeModal current={theme} onSelect={selectTheme} onClose={closeModal} />}
          {modal === 'search' && <SearchModal index={searchIndex} onClose={closeModal} onPick={onPickSearch} />}
          {modal === 'help' && <ShortcutsModal onClose={closeModal} />}
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}

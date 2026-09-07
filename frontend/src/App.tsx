import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, fetchJson } from './api'
import type { HomeCard, HomeData, HomeRow, RowKind } from './types'
import { formatClockKst, formatCount, formatRelative, hoursSince, minutesToNextCollection } from './format'
import { getTheme, setTheme } from './theme'
import { buildHash, useRoute, type ViewKey } from './router'
import { indexHome, type SearchEntry } from './search'
import { toggleBookmark, useBookmarks, type Bookmark } from './bookmarks'
import { diffNew, readSeen, visit, writeSeen } from './lastVisit'
import { appLinkFor, share } from './share'
import { useToast } from './toastContext'
import { useOnline } from './useOnline'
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
import { KeyboardIcon, PaletteIcon, RefreshIcon, SearchIcon } from './components/Icons'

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

type HomeState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: HomeData }

type LoadResult = 'ok' | 'error' | 'stale'
type ModalKey = 'quiz' | 'theme' | 'search' | 'help' | null

const POLL_MS = 60_000
const CLOCK_MS = 30_000
// 수집이 이만큼 묵으면 톱바 표기를 지연 경고로 바꾼다(수집은 매시 정각)
const STALE_HOURS = 2
const TITLE_BASE = 'YouTube Trend Monitor'
// 첫 화면에 보이는 행은 즉시 그린다 — 나머지는 뷰포트 근접 시 렌더
const EAGER_ROWS = 2

/** 상단 메뉴 — 화면 전환은 해시 라우트를 바꾼다(뒤로가기·링크 공유 대상). */
const VIEWS: { key: ViewKey; label: string }[] = [
  { key: 'home', label: '홈' },
  { key: 'series', label: '시계열 추이' },
  { key: 'trends', label: '점유율 · 리포트' },
]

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

/** 차트 밖으로 나간 관심 영상 — 저장해 둔 정보로 카드를 복원한다(rank 0 = 순위 없음). */
function cardFromBookmark(b: Bookmark): HomeCard {
  return {
    rank: 0, videoId: b.videoId, title: b.title, channel: b.channel,
    views: 0, likes: 0, category: b.category, categoryId: '',
    thumbnail: b.thumbnail, publishedAt: '',
    baseline: null, prevRank: null, delta: null, viewsPerHour: null,
  }
}

export default function App() {
  const { route, navigate, replace } = useRoute()
  const { toast } = useToast()
  const online = useOnline()
  const bookmarks = useBookmarks()
  const [home, setHome] = useState<HomeState>({ status: 'loading' })
  const [busy, setBusy] = useState(false) // 수동 새로고침 진행 중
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

  // 폴링과 수동 새로고침이 겹칠 수 있다 — 세대 가드로 늦은 응답을 폐기한다
  const seqRef = useRef(0)
  const loadHome = useCallback((silent = false): Promise<LoadResult> => {
    const seq = ++seqRef.current
    if (!silent) setHome({ status: 'loading' })
    return fetchJson<HomeData>('/api/home')
      .then((d) => {
        if (seq !== seqRef.current) return 'stale' as const
        setHome({ status: 'ready', data: d })
        return 'ok' as const
      })
      .catch((err: unknown) => {
        if (seq !== seqRef.current) return 'stale' as const
        if (!silent) { // 자동 갱신 실패는 기존 화면을 유지한다
          const message = err instanceof ApiError
            ? (err.body.error ?? '홈을 불러오지 못했습니다')
            : '네트워크 오류'
          setHome({ status: 'error', message })
        }
        return 'error' as const
      })
  }, [])

  useEffect(() => {
    loadHome()
    const id = setInterval(() => loadHome(true), POLL_MS)
    return () => clearInterval(id)
  }, [loadHome])

  // 수동 새로고침 — 화면을 지우지 않고(조용히) 갱신한 뒤 결과를 토스트로 알린다
  const refresh = useCallback(() => {
    if (busy) return
    setBusy(true)
    setPanelKey((k) => k + 1)
    const p = home.status === 'ready' ? loadHome(true) : loadHome()
    p.then((r) => {
      setBusy(false)
      if (r === 'ok') toast('최신 데이터로 갱신했습니다', 'success')
      else if (r === 'error') toast('갱신에 실패했습니다 — 잠시 후 다시 시도하세요', 'error')
    })
  }, [busy, home.status, loadHome, toast])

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
      loadHome(true)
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

  // 모든 행의 카드 — videoId → 카드(첫 등장 우선; top10 행이 앞이라 rankHistory가 보존된다).
  // URL의 선택 영상, 검색, 관심·지난 방문 행을 이 맵으로 해석한다.
  const cardById = useMemo(() => {
    const m = new Map<string, HomeCard>()
    if (data) {
      for (const row of data.rows) for (const c of row.items) if (c.videoId && !m.has(c.videoId)) m.set(c.videoId, c)
    }
    if (quizRow) for (const c of quizRow.items) if (!m.has(c.videoId)) m.set(c.videoId, c)
    // 차트 밖 관심 영상은 저장본으로 복원 — 히어로 선택이 가능해야 한다
    for (const b of bookmarks) if (!m.has(b.videoId)) m.set(b.videoId, cardFromBookmark(b))
    return m
  }, [data, quizRow, bookmarks])

  // 차트 유래 선택(c=<chartId>)은 그 차트 행의 카드를 우선한다 — 같은 곡이 급상승 행에도
  // 있으면 cardById(첫 등장)는 급상승 순위를 들고 있어 히어로가 "차트 N위"를 잘못 읊는다
  const resolveCard = useCallback((videoId: string, chartId: string | null): HomeCard | undefined => {
    if (chartId && data) {
      const row = data.rows.find((r) => r.kind === 'chart' && r.chartId === chartId)
      const hit = row?.items.find((c) => c.videoId === videoId)
      if (hit) return hit
    }
    return cardById.get(videoId)
  }, [data, cardById])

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
    navigate({ view: 'home', focus, video: card.videoId, music: music || chartId !== null, chart: chartId })
    scrollTop()
  }
  /** 행에서 타일을 골랐을 때 — 차트 행이면 차트 id를 실어 추이를 차트 시계열로 그린다 */
  const selectFromRow = (row: HomeRow) => (card: HomeCard) =>
    selectCard(card, row.kind === 'chart', row.kind === 'chart' ? row.chartId ?? null : null)
  const selectBookmarked = (card: HomeCard) => {
    const b = bookmarkById.get(card.videoId)
    selectCard(card, b?.music ?? false, b?.chartId ?? null)
  }
  const clearSelected = () => navigate({ view: 'home', focus, video: null, music: false, chart: null })
  const switchView = (v: ViewKey) => {
    navigate({ view: v, focus: null, video: null, music: false, chart: null })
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
    const b = bookmarkById.get(e.card.videoId)
    selectCard(e.card, e.music || b?.music === true, e.chartId ?? b?.chartId ?? null)
  }

  const heroCard = selected ?? data?.hero ?? null
  const heroMusic = selected ? route.music : false
  const heroChart = selected ? route.chart : null
  const onBookmark = () => {
    if (!heroCard) return
    const { saved, persisted } = toggleBookmark(heroCard, heroMusic, heroChart)
    if (!persisted) {
      // 프라이빗 모드·저장 차단 — 세션 메모리로만 동작한다는 사실을 숨기지 않는다
      toast(saved
        ? '관심 영상에 추가했습니다 — 이 브라우저는 저장을 막아 새로고침하면 사라집니다'
        : '관심 영상에서 제거했습니다 — 이 브라우저는 저장을 막아 새로고침하면 되살아납니다', 'error')
      return
    }
    toast(saved ? '관심 영상에 추가했습니다 — 홈 위쪽 「내 관심 영상」에서 봅니다' : '관심 영상에서 제거했습니다',
      saved ? 'success' : 'info')
  }
  const onShare = async () => {
    if (!heroCard) return
    const url = appLinkFor(buildHash({
      view: 'home', focus: null, video: heroCard.videoId, music: heroMusic, chart: heroChart,
    }))
    // 차트 유래 곡의 rank는 YouTube Music 차트 순위다 — 급상승 순위로 적지 않는다(히어로 라벨과 동일 규칙)
    const rank = heroCard.rank > 0
      ? (heroMusic ? `YouTube Music 차트 ${heroCard.rank}위 · ` : `YouTube 급상승 ${heroCard.rank}위 · `)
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
    <div className="app">
      <header className="topbar">
        <a className="logo" href="#/" onClick={() => scrollTop(false)}>YOUTUBE TREND MONITOR</a>
        <nav className="nav-tabs" role="tablist" aria-label="화면 선택">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={view === v.key}
              className={view === v.key ? 'nav-tab active' : 'nav-tab'}
              onClick={() => switchView(v.key)}
            >
              {v.label}
            </button>
          ))}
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

      {view === 'home' && home.status === 'loading' && <HomeSkeleton />}

      {view === 'home' && home.status === 'error' && (
        <div className="msg" role="alert">
          <p>{home.message}</p>
          <button type="button" className="tb-btn" onClick={() => loadHome()}>다시 시도</button>
        </div>
      )}

      {view === 'home' && data && (
        <ErrorBoundary resetKey={data.capturedAt} label="홈 화면을 그리지 못했습니다">
          <Hero
            hero={data.hero}
            selected={selected}
            music={route.music}
            bookmarked={heroCard ? bookmarkIds.has(heroCard.videoId) : false}
            onQuiz={() => setModal('quiz')}
            onClear={clearSelected}
            onBookmark={onBookmark}
            onShare={onShare}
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
          <InsightChips items={data.insights} />
          {data.categoryShares && data.categoryShares.length > 0 && (
            <CategoryBar shares={data.categoryShares} activeId={activeCategory} onPick={pickCategory} />
          )}

          <div className="home-layout">
            <Sidebar rows={data.rows} focus={focus} onSelect={setFocus} />
            <main className="rows">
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
                      hint="이 기기에 저장 · 히어로의 관심 버튼으로 해제"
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
            </main>
          </div>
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

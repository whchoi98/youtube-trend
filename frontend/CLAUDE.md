# Frontend Module (React SPA)

## Role

React 19 + Vite + TypeScript SPA(로고: YOUTUBE TREND MONITOR)다. 상단 메뉴(라운드 세그먼트 박스 — 활성 탭은 액센트 필)로 3화면을 전환한다: **홈**(히어로 빌보드 → 선택 콘텐츠 추이 → 인사이트 칩 → 분야 분포 바 → 좌측 사이드바 + 가로 스트립 행들 — 클라이언트 행 bookmarks(내 관심 영상)/since(지난 방문 이후 새로 뜬 영상)/quiz 뒤에 top10/accel/new/climb/chart×5/topic/vibe/category/region/spotlight), **시계열 추이**(영상 + YouTube Music 차트 시계열 패널, 기간 토글 24h/일주일/한 달), **점유율·리포트**(카테고리 점유율 추이 48h/일주일/한 달 + AI 브리핑 SSE 스트리밍). 화면·주제·선택 영상은 해시 URL(`src/router.ts` — `#/`, `#/series`, `#/trends`, `#/topic/<rowKey>`, `?v=<videoId>[&m=1][&c=<chartId>]`)에서 파생되어 뒤로가기·새로고침·링크 공유가 동작하고, 60초 폴링으로 `/api/home`을 자동 갱신한다. 전역 검색(초성 지원)·관심 영상·공유·토스트·오프라인 배너·오류 경계·스켈레톤·단축키를 갖추며, 서브 화면·모달·선택 추이는 `React.lazy()` 코드 분할이다. 홈 화면 설치형 PWA다(`public/manifest.webmanifest`, `sw.js`, `icons/`).

- `src/App.tsx` — 톱바(홈 링크 로고·상단 메뉴·"수집 HH:MM · 다음 N분 후"/"N시간 지연" 상태·검색/새로고침/테마/단축키 버튼)·route 파생 상태(view/focus/selected/chart)·홈 로드(60초 폴링 + 세대 가드, 수동 새로고침은 silent + 토스트)·`cardById` 맵(첫 등장 우선)과 `resolveCard(videoId, chartId)`(차트 유래 선택·관심 영상은 그 차트 행의 카드를 우선 — 같은 곡이 급상승 행에도 있으면 순위가 다르다)·타일 선택 헬퍼 `selectFromRow(row)`(chart 행이면 music + chartId 전달)·`selectBookmarked`(저장된 music/chartId 복원)·관심/공유/지난 방문/오프라인 복귀·단축키·lazy 화면 조립
- `src/router.ts` — 해시 URL 상태 `Route = {view, focus, video, music, chart}`: `parseHash`(허용 목록 검증, videoId `^[A-Za-z0-9_-]{5,20}$`·chartId `^[a-z][a-z0-9-]{0,19}$` 형태 검증 — 둘 다 유효한 `v`가 있을 때만, chart가 있으면 music 참, 손상 인코딩 내성)/`buildHash`(왕복 보존 — chart가 있으면 `c=`, 아니면 music일 때 `m=1`)/`useRoute`(`hashchange` 구독, `navigate` push, `replace`)
- `src/search.ts` — `indexHome`(행 전체를 videoId로 유일화, 출처 행·music 여부·chart 행에서만 온 카드에 `chartId` — 일반 행에도 실리면 music·chartId를 함께 푼다, 정규화·초성 열)·`searchCards`(제목 접두 4 > 제목 3 > 채널 2 > 분야/태그 1, 초성 질의 모드 — IME 겹자음 ㄳ·ㄵ·ㅄ…은 `decomposeJamo`로 낱자음 두 개로 풀어 대조, 동점은 전체 순위, 상한 20)·`countMatches`(상한 무관 총 매칭 수 — "N개 중 20개" 표기). 항목의 `rankKind`(kr/chart/null)가 `card.rank`의 의미를 구분한다 — 분야·국가·채널 행의 rank는 행 안 순위라 급상승 행(top10/accel/new/climb/quiz/since) 카드를 우선 보존하고, 동점 정렬과 결과 칩("N위"/"차트 N위")은 kr/chart일 때만 전체 순위로 다룬다
- `src/bookmarks.ts` — 관심 영상 localStorage(`yt-bookmarks`, 최대 50, 최신 우선, 항목에 `music`·`chartId` 보존). `toggleBookmark(card, music, chartId)`는 `{saved, persisted}`를 돌려준다 — 저장소를 못 쓰면(프라이빗 모드·용량 초과) 세션 메모리 폴백으로 동작하되 `persisted=false`로 알려 App이 경고 토스트를 띄운다. `removeBookmark`/`useBookmarks`(`useSyncExternalStore` — 같은 탭 커스텀 이벤트 + `storage` 이벤트)
- `src/lastVisit.ts` — 지난 방문 기준(`yt-seen`, 2세대 at/ids + prevAt/prevIds). `visit(prev, ids, now)`가 비교 기준과 저장할 기록을 돌려주고 30분(`SEEN_REFRESH_MS`) 안의 재로드는 같은 방문으로 본다. `diffNew`
- `src/share.ts` — `share()` Web Share API → 클립보드 복사 폴백(결과 shared/copied/cancelled/failed), `appLinkFor(hash)` 앱 딥링크
- `src/toastContext.ts` / `src/components/ToastProvider.tsx` — `useToast().toast(text, kind)`, 최대 3개·4초 자동 소멸·`aria-live="polite"`(main.tsx에서 마운트)
- `src/useOnline.ts` — `navigator.onLine` + online/offline 이벤트(오프라인 배너, 복귀 시 토스트 + 재폴링)
- `src/useShortcuts.ts` — 단축키 단일 목록 `SHORTCUTS`(`/`·`⌘K`/`Ctrl+K` 검색 — 표기는 `MOD_KEY`로 플랫폼별 ⌘/Ctrl, `1/2/3` 화면, `r` 새로고침, `t` 테마, `?` 도움말). `e.key`와 물리 키 `e.code`를 함께 봐 Caps Lock·한글 자판 상태에서도 동작하고, IME 조합 중·입력 요소 포커스·모달 열림 시 무시
- `src/components/Hero.tsx` — 빌보드: 기본은 전체 1위, 타일 선택 시 해당 콘텐츠의 제목·카테고리 칩·간단한 소개·"N시간 전 업로드"·YouTube/YouTube Music 링크로 전환. 관심(aria-pressed)·공유 버튼, `key=videoId` 재마운트로 `hero-in` 연출, 배경 느린 줌(reduced-motion 비활성). 차트 밖 관심 영상(rank 0)은 "지금은 차트 밖 · 관심 영상"
- `src/components/Row.tsx` — 스트립 행 + Tile(좌상단 순위 칩 — rank 0은 미표시, 우상단 ▲/▼/NEW/– 배지, 업로드 경과 `.age` 칩)·TopTile(큰 순위 숫자 + `rankHistory` 스파크라인). `eager`가 아니면 IntersectionObserver(600px)로 뷰포트 근접 전에는 제목 + 스켈레톤 타일만 렌더. `meta` prop으로 통계 줄 대체(관심 행 "지금은 차트 밖")
- `src/components/Sidebar.tsx` — 좌측 사이드바(랭킹/YouTube Music/AI 추천/분야/국가/채널 그룹). 주제 선택 시 TOP 20 빅넘버 뷰(`#/topic/<rowKey>`)
- `src/components/PreviewCard.tsx` — 타일 hover 팝오버(포털, 350ms 지연, 정밀 포인터 전용): 썸네일·메타(업로드 경과 포함)·소개·AI 한 줄·태그 칩
- `src/components/SearchModal.tsx` — 검색 콤보박스(`role="combobox"`/`listbox`(tabIndex -1 — 스크롤 컨테이너가 Tab 순서에 끼지 않게), ↑↓ Enter, 결과 수 live — 상한을 넘으면 "N개 중 20개", 폴링으로 결과가 줄면 커서를 범위 안으로 클램프). 선택 시 히어로 선택으로 이동
- `src/components/ShortcutsModal.tsx` — 단축키 도움말(`SHORTCUTS` 렌더)
- `src/components/CategoryBar.tsx` — Top30 분야 분포 세그먼트 바(`categoryShares`, 정의 순서 슬롯 색, 기타는 중립색·비활성, 클릭 시 분야 TOP 20)
- `src/components/Sparkline.tsx` — 64×18 인라인 SVG 순위 스파크라인(순위 1이 위, 로컬 범위 스케일, up/down/flat 색, aria-label은 점 개수가 아니라 `hours`(기본 6) 기준 "최근 6시간 N위에서 M위로")
- `src/components/Skeleton.tsx` — `HomeSkeleton`/`RowSkeleton`/`SkeletonTiles`/`PanelSkeleton`(시머, reduced-motion 정지)
- `src/components/ErrorBoundary.tsx` — 화면·패널 단위 오류 경계. `resetKey` 변경 시 `componentDidUpdate`에서 초기화한다(`getDerivedStateFromProps`로 지우면 오류 직후 재렌더에서 자식이 다시 throw 해 루트 경계로 상승 — 앱 전체가 빈다). 청크 로드 오류(`isChunkLoadError` — 재배포 뒤 옛 index가 사라진 청크를 import)는 React.lazy가 재시도하지 않으므로 "새로고침" 버튼만 보이고, 그 외는 "다시 시도"+"새로고침". `fallback`(null 가능)·`onError` prop — App은 모달 Suspense를 `resetKey={modal} fallback={null} onError`로 감싸 모달 청크 실패 시 모달만 닫고 토스트를 띄운다
- `src/components/BackToTop.tsx` — 600px 이상 스크롤 시 맨 위로 FAB
- `src/components/Icons.tsx` — 인라인 SVG 아이콘(currentColor, aria-hidden)
- `src/components/ChartSeriesPanel.tsx` — YouTube Music 차트·곡 선택 시계열 (music.youtube.com 링크)
- `src/components/PeriodToggle.tsx` — 시계열 기간 토글(기본 24h/일주일/한 달, `periods` prop으로 커스텀 — TrendsPanel은 48h/일주일/한 달)
- `src/components/ChannelStrip.tsx` — 지금 뜨는 채널 랭킹 스트립
- `src/components/InsightChips.tsx` — 인사이트 칩 (LLM 미호출 계산값)
- `src/components/Modal.tsx` — 공용 모달 (포커스 트랩 — 활성 요소가 포커스 목록 밖(다이얼로그 자체·키보드 포커스 가능한 스크롤 컨테이너)이어도 안쪽 끝으로 되돌린다, `className` 변형 — 검색 모달은 `search-modal`)
- `src/components/SelectedTrend.tsx` — 선택 콘텐츠의 시계열 차트 (히어로 아래 패널, lazy). `chartId` prop(`route.chart`)이 있으면 YouTube Music 차트 곡 시계열(`/api/charts/...`, maxRank 20, 차트 적재 안내)을 그린다
- `src/components/VideoSeriesPanel.tsx` — 상단 셀렉터로 전체 Top30 중 영상을 골라 추이를 보는 하단 패널 (구 추이 분석 탭 복원)
- `src/components/HistoryCharts.tsx` — 순위/조회수 차트 쌍 + 로그/선형 토글 (공용)
- `src/useVideoHistory.ts` — 시계열 로드 훅 `useVideoHistory(videoId, hours = 168, chartId = null)` (세대 가드 포함 — chartId가 있으면 `/api/charts/{chartId}/videos/{videoId}/history`를 대신 조회. SelectedTrend·VideoSeriesPanel이 공유)
- `src/components/QuizModal.tsx` — 취향 퀴즈 3문항 → `/api/quiz` → 맞춤 행 추가
- `src/components/ThemeModal.tsx` — 테마 10종 선택 (`src/themes.ts`와 styles.css 동기)
- `src/components/TrendsPanel.tsx` — 점유율 스택 AreaChart + 진입/이탈 BarChart
- `src/components/BriefPanel.tsx` — LLM 브리핑/리포트 (react-markdown 렌더)
- `src/api.ts` — 단일 API 클라이언트. 모든 백엔드 호출은 이 파일을 거친다.
- `src/format.ts` — 만/억 축약, KST 시각·버킷 표기, `formatRelative`(상대 시간), `minutesToNextCollection`, `hoursSince`, youtube/music URL 조립, bucketMs/formatMsKst(숫자 시간축)
- `src/types.ts` — API 계약 타입 (TrendBucket.entered/exited는 `number | null` — 첫 버킷 null. `RankPoint`·`HomeCard.rankHistory?`·`CategoryShare`·`HomeData.categoryShares?`, `RowKind`의 클라이언트 행 bookmarks/since)
- `src/theme.ts` / `src/themes.ts` — localStorage 테마 접근자 / 테마 10종 정의
- `src/*.test.ts` — vitest 단위 테스트(router, search, format, lastVisit, bookmarks — 54개)

## Rules

- 게이트 명령: `cd frontend && npx tsc --noEmit && npm run test && npm run build`. 세 단계가 모두 통과해야 변경 완료다(린트 `npm run lint`는 경고 확인용).
- 해시 라우트 규칙: 화면(view)·주제(focus)·선택 영상(video/music/chart)은 `useRoute()`의 route에서만 파생한다 — 별도 useState로 복제하지 않는다. 사용자 동작(타일 클릭·메뉴·사이드바·검색 선택)은 `navigate`(히스토리 push), 데이터 회전으로 선택 영상·주제가 사라졌을 때의 정정은 `replace`(히스토리 항목 없음)를 쓴다. URL에서 온 videoId·chartId는 `parseHash`가 형태 검증한다. YouTube Music 차트 행에서 고른 곡은 `c=<chartId>`를 실어(`selectFromRow`) 선택 추이가 차트 시계열을 읽게 한다 — chart가 있으면 music은 자동으로 참이다. 라우터 라이브러리를 추가하지 않는다.
- 세대 토큰 레이스 가드 패턴: 폴링/스코프 전환/모달 전환으로 새 요청을 보낼 때 세대 토큰(요청 시점의 세대 값)을 캡처하고, 응답 도착 시 현재 세대와 다르면 상태 반영을 건너뛴다. 비동기 fetch 후 setState 하는 코드를 추가할 때 이 패턴을 유지한다.
- localStorage 규칙: 키는 `yt-theme`·`yt-bookmarks`·`yt-seen` 세 개다. 읽기·쓰기는 전부 try/catch로 감싸고 실패 시 조용히 메모리 동작으로 강등한다(프라이빗 모드·저장 차단). 개인화는 기기 단위이며 서버 계정·동기화를 도입하지 않는다.
- 코드 분할 규칙: 서브 화면 패널(VideoSeriesPanel/ChartSeriesPanel/TrendsPanel/BriefPanel)·모달·SelectedTrend는 `React.lazy()` + `Suspense`(스켈레톤 폴백) + `ErrorBoundary`로 감싼다. recharts·react-markdown을 홈 첫 로드 경로에서 정적 import 하지 않는다. `react-is`는 recharts의 peer dependency라 `package.json` dependencies에 반드시 남긴다(`--legacy-peer-deps` 설치가 자동 설치를 건너뛴다).
- 행 지연 렌더: 새 행을 추가할 때 첫 화면에 보이는 행만 `eager`로 표시하고 나머지는 Row의 IntersectionObserver 지연 렌더에 맡긴다.
- react-markdown에 `rehype-raw`를 추가하지 않는다. LLM 출력의 raw HTML을 렌더하면 XSS 경로가 열린다 — 마크다운 문법만 렌더한다.
- API 오류는 `{"error": "<한국어>"}` 본문으로 온다. 오류 표시 시 이 필드를 그대로 사용자에게 보여준다.
- 테마는 CSS 변수 세트다: styles.css의 `[data-theme=...]` 10종이 단일 진실이고, `src/themes.ts`의 스와치 hex와 index.html 부트스트랩의 유효 id 목록을 함께 갱신한다. localStorage 키는 `yt-theme`.
- recharts 계열 색은 CSS var() 불가 — `src/chartColors.ts`의 테마 무관 고정 팔레트(슬롯 귀속)를 쓴다. 분야 분포 바도 같은 팔레트의 정의 순서 슬롯을 쓴다.
- 애니메이션(히어로 전환·느린 줌·스켈레톤 시머·토스트)은 전역 `prefers-reduced-motion` 규칙이 지속시간을 0으로 만든다는 전제로 CSS에만 둔다. JS 스크롤은 `matchMedia`로 reduced-motion을 직접 확인한다.
- PWA 자산: `public/sw.js`·`manifest.webmanifest`는 백엔드 catch-all이 no-cache로 서빙한다. 로컬에서 프로덕션 빌드를 띄우면 서비스 워커가 등록되므로, 자산이 낡아 보이면 브라우저 SW 캐시(shell/assets)를 지운다. `/api/*`는 SW가 캐시하지 않는다.
- 파생 필드 null vs 0 계약: 배지는 `baseline===null`이면 미렌더, `prevRank===null`이면 NEW다. 혼용하지 않는다. `rankHistory`의 `[]`는 "기록 없음"(사실)이고 필드 부재는 "미제공"이다. 차트 밖 관심 영상은 `rank 0`으로 복원되며 순위 칩·조회수를 표시하지 않는다.

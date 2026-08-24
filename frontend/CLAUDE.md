# Frontend Module (React SPA)

## Role

React 19 + Vite + TypeScript SPA(로고: YOUTUBE TREND MONITOR)다. 상단 메뉴(라운드 세그먼트 박스 — 활성 탭은 액센트 필)로 3화면을 전환한다: **홈**(히어로 빌보드 → 선택 콘텐츠 추이 → 인사이트 칩 → 좌측 사이드바 + 가로 스트립 행들 top10/accel/new/climb/chart×5/topic/vibe/category/region/spotlight/퀴즈 맞춤), **시계열 추이**(영상 + YouTube Music 차트 시계열 패널, 기간 토글 24h/일주일/한 달), **점유율·리포트**(카테고리 점유율 추이 48h/일주일/한 달 + AI 브리핑 SSE 스트리밍). 라우터 없이 view 상태 하나로 전환하며, 60초 폴링으로 `/api/home`을 자동 갱신한다. 홈 화면 설치형 PWA다(`public/manifest.webmanifest`, `sw.js`, `icons/`).

- `src/App.tsx` — 톱바(로고·상단 메뉴·새로고침·테마)·view 전환·홈 로드(60초 폴링 + 세대 가드)·선택 콘텐츠 상태·모달 상태
- `src/components/Hero.tsx` — 빌보드: 기본은 전체 1위, 타일 선택 시 해당 콘텐츠의 제목·카테고리 칩·간단한 소개(description)·YouTube 링크로 전환 (maxres 배경 + onError 폴백)
- `src/components/Row.tsx` — 스트립 행 + Tile(좌상단 순위 칩, 우상단 ▲/▼/NEW/– 배지)·TopTile(큰 순위 숫자)·태그 칩. 타일 클릭은 히어로 선택으로 이어진다
- `src/components/Sidebar.tsx` — 좌측 사이드바(랭킹/YouTube Music/AI 추천/분야/국가/채널 그룹). 주제 선택 시 TOP 20 빅넘버 뷰
- `src/components/PreviewCard.tsx` — 타일 hover 팝오버(포털, 350ms 지연, 정밀 포인터 전용): 썸네일·메타·소개·AI 한 줄·태그 칩
- `src/components/ChartSeriesPanel.tsx` — YouTube Music 차트·곡 선택 시계열 (music.youtube.com 링크)
- `src/components/PeriodToggle.tsx` — 시계열 기간 토글(기본 24h/일주일/한 달, `periods` prop으로 커스텀 — TrendsPanel은 48h/일주일/한 달)
- `src/components/ChannelStrip.tsx` — 지금 뜨는 채널 랭킹 스트립
- `src/components/InsightChips.tsx` — 인사이트 칩 (LLM 미호출 계산값)
- `src/components/Modal.tsx` — 공용 모달 (포커스 트랩)
- `src/components/SelectedTrend.tsx` — 선택 콘텐츠의 시계열 차트 (히어로 아래 패널)
- `src/components/VideoSeriesPanel.tsx` — 상단 셀렉터로 전체 Top30 중 영상을 골라 추이를 보는 하단 패널 (구 추이 분석 탭 복원)
- `src/components/HistoryCharts.tsx` — 순위/조회수 차트 쌍 + 로그/선형 토글 (공용)
- `src/useVideoHistory.ts` — 시계열 로드 훅 (세대 가드 포함, 위 두 곳이 공유)
- `src/components/QuizModal.tsx` — 취향 퀴즈 3문항 → `/api/quiz` → 맞춤 행 추가
- `src/components/ThemeModal.tsx` — 테마 10종 선택 (`src/themes.ts`와 styles.css 동기)
- `src/components/TrendsPanel.tsx` — 점유율 스택 AreaChart + 진입/이탈 BarChart
- `src/components/BriefPanel.tsx` — LLM 브리핑/리포트 (react-markdown 렌더)
- `src/api.ts` — 단일 API 클라이언트. 모든 백엔드 호출은 이 파일을 거친다.
- `src/format.ts` — 만/억 축약, KST 시각·버킷 표기, youtube/music URL 조립, bucketMs/formatMsKst(숫자 시간축)
- `src/types.ts` — API 계약 타입 (TrendBucket.entered/exited는 `number | null` — 첫 버킷 null)
- `src/theme.ts` / `src/themes.ts` — localStorage 테마 접근자 / 테마 10종 정의

## Rules

- 게이트 명령: `cd frontend && npx tsc --noEmit && npm run build`. 이 두 단계가 모두 통과해야 변경 완료다.
- 세대 토큰 레이스 가드 패턴: 폴링/스코프 전환/모달 전환으로 새 요청을 보낼 때 세대 토큰(요청 시점의 세대 값)을 캡처하고, 응답 도착 시 현재 세대와 다르면 상태 반영을 건너뛴다. 비동기 fetch 후 setState 하는 코드를 추가할 때 이 패턴을 유지한다.
- react-markdown에 `rehype-raw`를 추가하지 않는다. LLM 출력의 raw HTML을 렌더하면 XSS 경로가 열린다 — 마크다운 문법만 렌더한다.
- API 오류는 `{"error": "<한국어>"}` 본문으로 온다. 오류 표시 시 이 필드를 그대로 사용자에게 보여준다.
- 테마는 CSS 변수 세트다: styles.css의 `[data-theme=...]` 10종이 단일 진실이고, `src/themes.ts`의 스와치 hex와 index.html 부트스트랩의 유효 id 목록을 함께 갱신한다. localStorage 키는 `yt-theme`.
- recharts 계열 색은 CSS var() 불가 — `src/chartColors.ts`의 테마 무관 고정 팔레트(슬롯 귀속)를 쓴다.
- PWA 자산: `public/sw.js`·`manifest.webmanifest`는 백엔드 catch-all이 no-cache로 서빙한다. 로컬에서 프로덕션 빌드를 띄우면 서비스 워커가 등록되므로, 자산이 낡아 보이면 브라우저 SW 캐시(shell/assets)를 지운다. `/api/*`는 SW가 캐시하지 않는다.
- 파생 필드 null vs 0 계약: 배지는 `baseline===null`이면 미렌더, `prevRank===null`이면 NEW다. 혼용하지 않는다.

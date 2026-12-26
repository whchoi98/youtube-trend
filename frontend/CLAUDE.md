# Frontend Module (React SPA)

## 역할과 화면

React 19 + Vite + TypeScript SPA다. Node.js 22.12 이상(22 계열), 24 계열 또는 26 이상을 사용한다. 루트 `.nvmrc`는 22다.

화면은 홈, 영상 탐색, 비교 분석, 시계열 추이, 점유율·리포트의 다섯 개다. 관심 보관함은 탐색의 `savedOnly` 필터로 연다. 모든 화면 상태는 해시 URL에서 파생하며, 개인 데이터는 기기 localStorage에만 저장한다.

- 홈: 히어로 → 선택 추이 → 인사이트·분야 분포 → 탐색 바로가기 → 사이드바·영상 행. 관심/지난 방문/퀴즈 행이 서버 행 앞에 온다.
- 탐색: 출처·카테고리·순위 움직임·초성 검색을 조합한다. 순위/시간당 증가/조회수/최근 업로드/최근 저장 정렬, 카드/표 보기, 24개 단위 페이지 이동, 전체 결과 CSV를 제공한다. 모바일 상세 필터는 접을 수 있다.
- 비교: 최대 4개 `{videoId, chartId}`를 24/168/720시간으로 비교한다. 지표는 조회수·첫 관측 대비 증가량·순위다. 선택은 다른 화면에서도 유지하며 하단 비교 바에서 관리한다.
- 시계열·리포트: 기존 영상/음악 차트 시계열, 카테고리 점유율, AI 브리핑 SSE를 유지한다.

## 주요 모듈

경로는 `frontend/` 기준이다. 함께 나열한 파일은 첫 파일과 같은 디렉터리에 있다.

| 모듈 | 책임 |
|---|---|
| `src/App.tsx` | 라우트 파생 상태, 화면 조립, 저장·공유·비교 동작, 보관 영상 복원, 데스크톱/모바일 내비게이션 |
| `src/router.ts` | `parseHash`, `buildHash`, `useRoute`. 기존 홈·주제·영상 링크와 탐색/비교 상태의 검증·왕복 |
| `src/explorer.ts` | 필터 정규화, 출처별 색인·정렬, 보관함 복원, `resolveDetailEntry` 출처 일치 상세, 탐색 CSV 행 |
| `src/comparison.ts` | 선택 키·중복/상한, 출처별 URL, 관측 정규화·요약·결측 시간 병합, 비교 CSV 행 |
| `src/trends.ts` | 점유율 시계열을 차트 행으로 변환 (분야 정의 순서, 8분야 밖은 `기타`로 묶음) |
| `src/api.ts` | 공용 JSON 요청. `ApiError`, 제한 시간(GET 20초/POST 120초), 외부 AbortSignal, 취소·타이머 정리, JSON 오류 |
| `src/useHomeFeed.ts` | 초기 홈 조회, 표시 중·온라인 탭의 60초 폴링, 복귀 갱신, 요청 병합·취소·세대 가드, 이전 데이터와 갱신 오류 유지 |
| `src/useComparison.ts` | 영상별 조회, 세대 가드·취소, 부분 실패·재시도, 기간 창 고정 |
| `src/csv.ts` | UTF-8 BOM, 따옴표/개행 이스케이프, 수식 방어, Blob 다운로드·해제 |
| `src/search.ts` | 전역 검색 색인·점수·초성/겹자음 처리. `rankKind`가 한국 전체/음악 차트/지역 등 순위를 구분한다 |
| `src/bookmarks.ts` | `yt-bookmarks`, 최대 50개. 같은 탭·다른 탭 구독과 저장 실패 시 메모리 폴백 |
| `src/lastVisit.ts` | `yt-seen`의 현재/이전 방문 집합과 신규 영상 계산 |
| `src/share.ts` | Web Share → clipboard 폴백과 앱 링크 생성 |
| `src/useShortcuts.ts` | 기존 1/2/3 화면 단축키, 신규 4=탐색/5=비교, 검색·테마·갱신·도움말 |
| `src/components/ExplorerPanel.tsx`, `ExplorerCard.tsx` | 탐색·보관함 필터, 결과·페이지, 즉시 저장/비교와 카드/표 표현 |
| `src/components/ComparePanel.tsx` | 비교 범례·기간·지표·차트·요약표·시계열 CSV |
| `src/components/ComparisonTray.tsx` | 선택 목록·개별 제거·비우기·비교 화면 진입 |
| `src/components/Hero.tsx` | 기본 1위/선택 영상 빌보드, 현재 출처·보관 상태, 시청·저장·공유·비교·퀴즈 |
| `src/components/Row.tsx`, `Sidebar.tsx`, `PreviewCard.tsx` | 기존 주제별 피드·지연 렌더·호버 미리보기 |
| `src/components/HistoryCharts.tsx`, `SelectedTrend.tsx`, `VideoSeriesPanel.tsx`, `ChartSeriesPanel.tsx` | 기존 단일 영상/차트 추이와 기간 선택 |
| `src/components/TrendsPanel.tsx`, `BriefPanel.tsx` | 점유율 차트와 SSE 마크다운 브리핑 |
| `src/components/Modal.tsx`, `ErrorBoundary.tsx`, `Skeleton.tsx`, `ToastProvider.tsx` | 포커스 트랩, 부분 오류·청크 실패, 로딩, 상태 알림 |
| `src/styles.css`, `explorer.css`, `comparison.css` | 공통 셸·테마, 탐색, 비교 스타일. 테마 예외 토큰은 기본 토큰 뒤에 선언한다 |

## URL 계약

`Route = { view, focus, video, music, chart, explore, compare, compareHours, compareMetric }`.

- 기존: `#/`, `#/topic/<rowKey>`, `#/series`, `#/trends`, `v=<videoId>`, `m=1`, `c=<chartId>`.
- 탐색: `#/explore?q=...&source=...&category=...&momentum=new|rising&sort=...&layout=table&saved=1`.
- 비교: `#/compare?pick=<videoId>&pick=<videoId>:<chartId>&hours=24|720&metric=gain|rank`. 기본 168시간·조회수는 생략한다.
- 비교 `pick`과 기간·지표는 다른 화면에서도 해시에 유지한다. 선택의 식별자는 videoId와 chartId의 쌍이다.
- 잘못된 영상/차트 ID는 버리고 중복 제거 후 4개로 제한한다. 잘못된 필터는 기본값으로 정규화한다.
- `navigate`는 히스토리를 남기며 함수형 업데이트도 받는다. `replace`는 검색어 입력이나 데이터 정정에 사용한다. 훅은 라우트 참조를 동기 갱신해 연속 동작의 선택 손실을 막는다.

## 데이터·사용성 규칙

- null은 미관측/계산 불가, 0은 실측이다. 조회수 정정에 따른 음수 증가량도 보존한다.
- 일반 영상의 시계열은 한국 전체 급상승 이력이다. 지역·분야·채널의 현재 순위를 전체 순위처럼 설명하지 않는다.
- 음악 상세·비교는 지정 chartId의 기록을 사용한다. 해당 차트에서 사라진 영상은 메타데이터만 복원하며 다른 차트의 순위를 빌리지 않는다.
- 비교 증가량은 선택 창의 첫 조회수 관측 기준이다. 한 번만 관측했으면 증가량은 null이다. 결측 시간은 null 포인트로 두어 선을 끊는다.
- 보관함의 차트 밖 카드는 rank 0으로 복원하고 현재 수치를 표시하지 않는다. 홈 API 실패 시에도 저장 정보와 그 상세는 열 수 있다.
- 태깅 topic/vibe 행도 한국 전체 순위를 사용한다. 정렬은 행 제목보다 실제 순위를 우선하며, 카테고리·국가·음악 차트는 각각의 출처 안에서 정렬한다.
- 저장된 음악은 현재 목록에 없어도 일치하는 음악/개별 차트 필터에 남긴다. 신규 북마크는 categoryId를 보존하고 구형 북마크는 현재 카테고리 목록에서 이름을 대조해 복원한다.
- UI는 50개 저장 한도에서 기존 영상을 조용히 밀어내지 않는다. 저장소 접근은 try/catch, `persisted=false`이면 새로고침 시 유지되지 않는다는 안내를 표시한다.
- 저장 키는 기존 `yt-theme`, `yt-bookmarks`, `yt-seen`이다. 계정·서버 동기화는 없다. 공유 링크는 개인 보관함 데이터를 전송하지 않는다.
- 새 서브 패널/모달은 `React.lazy` + `Suspense` + `ErrorBoundary`로 감싼다. recharts/react-markdown이 홈 초기 번들에 들어가면 안 된다. `react-is`는 명시적 의존성이다.
- JSON API 요청은 `api.ts`를 사용한다. `BriefPanel`의 SSE는 직접 fetch하고 스트림을 읽으며 자체 세대 가드와 AbortController를 유지한다. 비동기 응답은 오래된 요청을 격리해야 한다.
- 테마 10종은 `styles.css`가 진실이며 `themes.ts` 스와치와 `index.html` 유효 ID 목록을 함께 유지한다. 차트 선 색은 `chartColors.ts` 고정 팔레트와 선 패턴을 사용한다.
- 키보드 포커스, `aria-current` 내비게이션, 작은 화면 가로 넘침, reduced-motion, PWA 안전 영역을 유지한다. 해시 라우터와 충돌하는 일반 앵커 이동을 만들지 않는다.
- LLM 출력에는 raw HTML을 허용하지 않는다. `rehype-raw`를 도입하지 않는다.
- 서비스 워커는 API를 캐시하지 않는다. 새 화면은 기존 보수적 PWA 자산 정책을 사용한다.

## 검증

```bash
npm run typecheck
npm run test
npm run lint
npm run build
npm run test:e2e
```

Vitest는 `src/**/*.test.ts`만 실행한다. Playwright는 `e2e/`에서 실제 프로덕션 빌드에 결정적 API fixtures를 연결하고 데스크톱/모바일 Chromium을 검증한다. API 키는 필요 없다. 기본 로컬 포트는 4317이며 `E2E_PORT`로 바꿀 수 있다. 결과·스크린샷·trace는 git에서 제외한다. 서비스 워커는 브라우저 테스트에서 차단하므로 라이브 PWA 검증을 대신하지 않는다.

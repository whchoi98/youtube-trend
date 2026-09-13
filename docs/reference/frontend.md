# Frontend / Frontend 구현 상세

[English](#english) · [한국어](#korean)

<a id="english"></a>
## English

### 1. Scope and runtime

React 19, Vite and TypeScript implement five views: home, exploration, comparison, time series, and category trends/reports. The saved collection is exploration with `savedOnly`, not an additional route. Existing backend APIs provide the data; there are no server accounts or bookmark synchronization.

Use the Node.js versions accepted by [package.json](../../frontend/package.json); the repository [.nvmrc](../../.nvmrc) selects Node.js 22. [frontend/CLAUDE.md](../../frontend/CLAUDE.md) defines the module rules. This reference describes state and data flow; [ui.md](ui.md) covers presentation and interaction.

### 2. Module responsibilities

Paths below are relative to `frontend/`; grouped component filenames share the `src/components/` directory.

| Module | Responsibility |
|---|---|
| `src/App.tsx` | Composes views, derives selection from the route, integrates feed/bookmark subscriptions, and handles navigation, saving, sharing and comparison. Builds source-aware metadata indexes and resolves archived details. |
| `src/router.ts` | Parses, validates and builds hash URLs; `useRoute` supplies navigation and replacement, including functional navigation updates. |
| `src/explorer.ts` | Normalizes filters, selects source rows before video deduplication, sorts by canonical scope then numeric rank, restores saved metadata, resolves source-specific details and builds export rows. |
| `src/comparison.ts` | Defines comparison identity/limits, resolves history URLs/metadata, normalizes observations and builds summaries, missing-hour rows and CSV rows. |
| `src/useComparison.ts` | Owns per-selection `Loadable<HistoryPoint[]>`, cancellation/generation guards, independent retries and the shared time window. |
| `src/api.ts`, `src/useHomeFeed.ts` | JSON request/error/timeout handling; home loading, visible/online polling, coalescing, cancellation and preservation of successful data on refresh failure. |
| `src/search.ts` | Searches loaded titles/channels/categories/tags, including Korean initial/compound consonants. `rankKind` distinguishes KR overall, music-chart and row-local provenance. |
| `src/bookmarks.ts`, `src/lastVisit.ts` | Local bookmarks with subscriptions and storage-failure fallback; two-generation last-visit baseline and new-video detection. |
| `src/csv.ts`, `src/share.ts` | Shared CSV serialization/download; Web Share with clipboard fallback and application links. |
| `src/components/ExplorerPanel.tsx`, `ExplorerCard.tsx`, `ComparePanel.tsx`, `ComparisonTray.tsx` | Exploration/collection controls, cards/table/pagination, comparison chart/summary/export and the cross-view selection tray. |
| `src/styles.css`, `src/explorer.css`, `src/comparison.css` | Shared shell/themes and independently loaded exploration/comparison styles. |

Existing video/music/category charts and streamed briefings remain in their dedicated panels; their inventory is in [ui.md](ui.md).

### 3. URL and state contract

`Route` contains `view`, `focus`, `video`, `music`, `chart`, `explore`, `compare`, `compareHours` and `compareMetric`.

| Scope | URL representation and meaning |
|---|---|
| Home/topic | `#/` or `#/topic/<rowKey>`. `v=<videoId>` selects the hero; optional `c=<chartId>` selects its music-chart scope, otherwise `m=1` retains music origin. These fields apply only on home; `c` requires a valid `v` and implies music. |
| Existing analysis | `#/series` and `#/trends`. |
| Exploration | `#/explore`; `q`, `source`, `category`, `momentum`, `sort`, `layout`, `saved` encode filters. `saved=1` opens the collection. |
| Source filter | `all`, `kr`, `music`, `global`, `spotlight`, or scoped `chart:<id>`, `region:<code>`, `spotlight:<id>`. Filtering happens before deduplication. |
| Other exploration fields | `momentum=all\|rising\|new`; `sort=rank\|velocity\|views\|recent\|saved`; `layout=grid\|table`. Inputs are validated/normalized by `normalizeExplore`; defaults are omitted from generated URLs. |
| Comparison selections | Repeated `pick=<videoId>` or `pick=<videoId>:<chartId>`. The pair identifies a selection, so one song on different charts remains distinct. Invalid IDs are dropped; duplicates are removed and selections are capped at four. |
| Comparison window/metric | `hours=24\|168\|720`, `metric=views\|gain\|rank`. Defaults are 168 hours and views, omitted by `buildHash`. Picks, window and metric remain in the URL across views. |

```text
#/?v=video01&c=songs
#/explore?source=kr&layout=table
#/explore?saved=1
#/compare?pick=video01&pick=video01%3Asongs&hours=24&metric=gain
```

`navigate` creates browser-history entries. Its functional form and synchronously updated route reference preserve consecutive comparison actions. `replace` changes the current entry for search typing and data-driven corrections. Back/forward, reload and shared links restore the encoded state without a router library; the fragment is not sent to the backend.

Pagination and mobile-filter expansion are local UI state. Exploration pages contain 24 results, reset when filter/sort conditions change, and clamp when results shrink; changing card/table layout preserves the page. Standalone analysis-panel controls also retain their existing local state. These are not additional URL fields.

### 4. Requests and failure handling

`useHomeFeed(online)` returns `{ home, refreshing, refreshError, reload }`; `reload()` resolves to `ok`, `error` or `stale`. Simultaneous callers share an in-flight request. After initial loading, polling runs every 60 seconds only while the document is visible and online. Hidden/offline states stop the timer; visible return and reconnection refresh the feed, superseding old work when appropriate. Cleanup aborts pending work and advances the generation guard.

An initial failure produces an error state. A later failure retains the last successful `HomeData` and exposes `refreshError` with a retry action. Manual refresh keeps the feed visible, gives toast feedback and remounts analysis panels through `panelKey`; those panels do not acquire the home polling loop.

JSON helpers accept optional `{ signal, timeoutMs }`. Their default deadline is 20 seconds for GET and 120 seconds for POST, including response-body reading. They preserve external cancellation reasons, reject malformed successful JSON, expose the backend's Korean `error` message when available, and clean up timers/listeners. Callers owning request lifetimes pass signals and guard late state updates.

Comparison requests are independent:

```text
GET /api/videos/{videoId}/history?hours={hours}
GET /api/charts/{chartId}/videos/{videoId}/history?hours={hours}
```

Changing period or removing a selection invalidates obsolete requests. Retrying one selection leaves other successful histories intact. `BriefPanel` is a streaming exception to the JSON-helper path: it reads `/api/brief/stream` directly with its own AbortController, generation guard and frame-batched text updates. JSON deadlines should not be assumed to apply to that stream.

### 5. Provenance, missing data and persistence

- **Rank provenance:** topic/vibe rows retain KR overall rank semantics. Category, region and channel ranks belong to their rows. `rankKind='kr'` identifies KR overall rank and `'chart'` a music-chart rank; a null kind must not be promoted to KR overall rank. Source-based sorting uses canonical scope before numeric rank, not display-label order. Ordinary video histories represent Korea's overall trending chart even when discovered in another row.
- **Scoped metadata:** comparison combines canonical explorer entries, saved-library entries and each music chart's own search index. Details use the requested `chartId`. An absent scope may restore title/channel/thumbnail but must not borrow another chart's current metrics. Comparison falls back to the video ID and an unavailable/archived-metadata notice when metadata cannot be resolved.
- **Null versus zero:** missing/uncomputable values remain null; observed zero remains zero. Archived cards use `available=false` and `rank=0` internally, but placeholder counts are not displayed/exported as measured current statistics.
- **Comparison math:** sort/deduplicate observations before calculating within the selected window. Gain uses the first observed view count in that window; one view observation yields unknown gain. Preserve downward corrections and negative gain. Missing hours break lines. Summaries show the last observations in the window, not a current live rank or fixed-period growth rate.
- **Collection:** `yt-bookmarks` stores up to 50 videos with music/chart origin and optional `categoryId`; legacy records use category-name lookup for filtering. Archived music remains available under music and matching-chart collection filters. At the limit the UI refuses another save rather than silently evicting an item. Same-tab and storage-event subscriptions update consumers. Storage failures use session memory and report `persisted=false`.
- **Offline/archive:** when the app shell is available, saved metadata/details can work without a successful `/api/home`. Previously loaded data may remain visible. Fresh feeds and histories still need the network; bookmarks do not synthesize time-series data.
- **Other personalization:** `yt-theme` stores the theme; `yt-seen` keeps two visit generations and a 30-minute same-visit interval so refresh does not erase the baseline. Storage access is guarded. Sharing a collection URL does not transfer its saved list.
- **CSV:** exploration exports every filtered result, not only the page. Comparison exports successfully loaded series with source/IDs, UTC timestamps, all metrics, baseline/window information and missing buckets. Shared serialization uses UTF-8 BOM, CSV quoting/CRLF and formula-input protection for untrusted strings; missing cells are blank and numeric corrections remain numeric.

### 6. Loading, presentation and PWA boundaries

Subpanels, modals and the selected-trend chart remain `React.lazy` imports inside `Suspense` and `ErrorBoundary`. Recharts/react-markdown stay out of the initial home bundle; `react-is` remains explicit. Below-fold rows use IntersectionObserver and skeletons; eager rows paint immediately. Error boundaries isolate rendering failures, with reload-oriented handling for failed deployment chunks.

The shell uses route links with `aria-current`, skip-to-main, desktop navigation and mobile bottom navigation. Themes remain CSS-variable sets with self-hosted NanumSquare, reduced-motion handling and safe-area spacing. Series colors come from `chartColors.ts`; chart chrome follows theme variables. Generated markdown uses `react-markdown`/`remark-gfm` without `rehype-raw`. [ui.md](ui.md) details controls and focus behavior.

The PWA worker remains conservative: same-origin `/assets/` and `/icons/` are cache-first; document navigation is network-first with an already cached shell as the offline fallback. `/api/*` is never cached. Unopened lazy chunks are not guaranteed offline. Installation, worker updates and deployed cache behavior require separate PWA checks.

### 7. Verification and references

Package scripts are authoritative; do not pin test counts or bundle sizes here. After selecting a supported Node runtime, run from the repository root:

```bash
cd frontend
npm run typecheck
npm run test
npm run lint
npm run build

# Install the browser when it is not already available.
npx playwright install chromium
npm run test:e2e
```

Vitest targets `src/**/*.test.ts` for state/data, storage, API and CSV contracts. Playwright uses `e2e/`, builds the production SPA and starts a fresh loopback Vite preview server. Desktop and mobile projects both use Chromium; phone emulation is not an iOS Safari device test. Deterministic API/thumbnail fixtures need no AWS/YouTube credentials and are not bundled into the application.

Browser cases cover URL restoration, search/filters/layout, saving/archived details, source-specific comparison and partial retry, whole-result CSV, refresh recovery, existing screens, keyboard search, responsive layouts and theme action contrast. Service workers are blocked: these tests do **not** validate live AWS, YouTube/Bedrock responses, installed PWA behavior or cache upgrades. Results and failure screenshots/traces are Git-ignored. Preview defaults to port 4317; override it with `E2E_PORT`.

- [Frontend guidance](../../frontend/CLAUDE.md), [development commands](../../frontend/README.md), [Playwright config](../../frontend/playwright.config.ts), [browser cases](../../frontend/e2e/workspace.spec.ts)
- [UI](ui.md), [API](api.md), [infrastructure](infrastructure.md)
- [ADR-003: hash state and local personalization](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [ADR-004: source-aware discovery and comparison](../decisions/ADR-004-source-aware-discovery-and-comparison.md)

<a id="korean"></a>
## 한국어

### 1. 범위와 실행 환경

React 19, Vite, TypeScript로 홈·영상 탐색·비교 분석·시계열 추이·점유율/리포트의 다섯 화면을 구성한다. 관심 보관함은 탐색의 `savedOnly` 모드이며 별도 라우트가 아니다. 기존 백엔드 API를 사용하고 서버 계정이나 북마크 동기화는 도입하지 않는다.

Node.js 허용 버전은 [package.json](../../frontend/package.json)을 따른다. 저장소 [.nvmrc](../../.nvmrc)는 Node.js 22를 선택한다. 모듈 규칙은 [frontend/CLAUDE.md](../../frontend/CLAUDE.md), 화면 표현과 상호작용은 [ui.md](ui.md)에 정리한다.

### 2. 모듈 책임

아래 경로는 `frontend/` 기준이며 함께 나열한 컴포넌트 파일은 `src/components/`에 있다.

| 모듈 | 책임 |
|---|---|
| `src/App.tsx` | 라우트에서 선택을 파생하고 화면·피드·저장 구독을 조립한다. 이동·저장·공유·비교 동작과 출처별 메타데이터 색인, 보관 영상 상세 복원을 맡는다. |
| `src/router.ts` | 해시 파싱·검증·생성과 `useRoute`의 이동/교체를 제공한다. 함수형 이동도 지원한다. |
| `src/explorer.ts` | 필터 정규화, 출처 선택 후 영상 중복 제거, 정규 출처 범위·숫자 순위 정렬, 저장 정보 복원, 출처별 상세와 CSV 행을 만든다. |
| `src/comparison.ts` | 비교 식별자·상한, 이력 URL·메타데이터, 관측 정규화·요약, 결측 시간과 CSV 행을 만든다. |
| `src/useComparison.ts` | 선택별 `Loadable<HistoryPoint[]>`, 취소·세대 가드, 개별 재시도와 공통 기간 창을 관리한다. |
| `src/api.ts`, `src/useHomeFeed.ts` | JSON 요청·오류·제한 시간과 홈 조회를 맡는다. 표시 중·온라인 폴링, 요청 병합·취소, 갱신 실패 시 성공 데이터 보존을 처리한다. |
| `src/search.ts` | 제목·채널·분야·태그와 한글 초성·겹자음을 검색한다. `rankKind`로 한국 전체·음악 차트·행 내부 순위를 구분한다. |
| `src/bookmarks.ts`, `src/lastVisit.ts` | 저장 실패 폴백·구독을 포함한 로컬 북마크, 2세대 방문 기준과 신규 영상 계산을 맡는다. |
| `src/csv.ts`, `src/share.ts` | 공용 CSV 직렬화/다운로드, Web Share·클립보드 폴백과 앱 링크를 제공한다. |
| `src/components/ExplorerPanel.tsx`, `ExplorerCard.tsx`, `ComparePanel.tsx`, `ComparisonTray.tsx` | 탐색·보관함 조건, 카드/표·페이지, 비교 차트·요약·내보내기와 화면 간 선택 바를 제공한다. |
| `src/styles.css`, `src/explorer.css`, `src/comparison.css` | 공통 셸·테마와 독립 로드되는 탐색·비교 스타일을 정의한다. |

기존 영상·음악·분야 차트와 브리핑 스트림은 전용 패널을 유지한다. 구성은 [ui.md](ui.md)를 따른다.

### 3. URL과 상태 계약

`Route`는 `view`, `focus`, `video`, `music`, `chart`, `explore`, `compare`, `compareHours`, `compareMetric`을 가진다.

| 범위 | URL 표현과 의미 |
|---|---|
| 홈·주제 | `#/` 또는 `#/topic/<rowKey>`. `v=<videoId>`가 히어로를, `c=<chartId>`가 음악 차트 출처를 지정한다. 차트가 없으면 `m=1`로 음악 유래를 보존한다. 홈에서만 적용하며 `c`는 유효한 `v`가 있어야 하고 music을 암시한다. |
| 기존 분석 | `#/series`, `#/trends`. |
| 탐색 | `#/explore`와 `q`, `source`, `category`, `momentum`, `sort`, `layout`, `saved`다. `saved=1`이 보관함이다. |
| 출처 필터 | `all`, `kr`, `music`, `global`, `spotlight` 또는 `chart:<id>`, `region:<code>`, `spotlight:<id>`다. 출처를 먼저 고른 뒤 중복을 제거한다. |
| 나머지 탐색 조건 | `momentum=all\|rising\|new`, `sort=rank\|velocity\|views\|recent\|saved`, `layout=grid\|table`이다. 입력은 `normalizeExplore`로 검증·정규화하며 기본값은 URL에서 생략한다. |
| 비교 선택 | `pick=<videoId>` 또는 `pick=<videoId>:<chartId>`를 반복한다. 같은 영상도 차트가 다르면 별개다. 잘못된 ID는 버리고 중복 제거 후 최대 4개로 제한한다. |
| 비교 기간·지표 | `hours=24\|168\|720`, `metric=views\|gain\|rank`다. 기본 168시간·조회수는 `buildHash`가 생략한다. 다른 화면으로 이동해도 선택·기간·지표는 URL에 남는다. |

```text
#/?v=video01&c=songs
#/explore?source=kr&layout=table
#/explore?saved=1
#/compare?pick=video01&pick=video01%3Asongs&hours=24&metric=gain
```

`navigate`는 히스토리를 남긴다. 함수형 업데이트와 동기 갱신되는 라우트 참조가 연속 비교 동작의 선택 손실을 막는다. 검색어 입력과 데이터 정정은 `replace`로 현재 항목을 바꾼다. 뒤로가기·새로고침·공유 링크는 인코딩된 상태를 복원하며 해시는 백엔드로 전송되지 않는다.

페이지 번호와 모바일 필터 펼침은 로컬 UI 상태다. 탐색은 한 페이지에 24개를 표시하며 조건/정렬이 바뀌면 첫 페이지로 돌아가고 결과가 줄면 페이지를 제한한다. 카드/표 전환은 페이지를 유지한다. 기존 분석 패널의 개별 컨트롤도 로컬 상태를 유지한다. 이들을 추가 URL 필드로 설명하지 않는다.

### 4. 요청과 실패 처리

`useHomeFeed(online)`은 `{ home, refreshing, refreshError, reload }`를 반환하고 `reload()` 결과는 `ok`, `error`, `stale`이다. 동시 호출은 진행 중인 요청을 공유한다. 초기 조회 이후 문서가 표시 중이고 온라인일 때만 60초 주기로 폴링한다. 숨김/오프라인에서는 타이머를 멈추며 탭 복귀·재접속 시 필요에 따라 이전 작업을 무효화하고 갱신한다. 정리 시 진행 중 요청을 취소하고 세대를 올린다.

첫 조회 실패는 오류 상태가 된다. 이후 갱신 실패는 마지막 성공 `HomeData`를 보존하고 `refreshError`와 재시도를 제공한다. 수동 새로고침도 피드를 유지하며 토스트로 결과를 알리고 `panelKey`로 분석 패널을 다시 마운트한다. 분석 패널이 홈 폴링에 함께 참여하는 것은 아니다.

JSON 헬퍼는 선택적 `{ signal, timeoutMs }`를 받는다. 기본 제한 시간은 GET 20초, POST 120초이며 본문 읽기까지 포함한다. 외부 취소 사유를 유지하고, 성공 응답의 잘못된 JSON은 오류로 처리하며, 백엔드의 한국어 `error`가 있으면 전달한다. 타이머·리스너도 정리한다. 요청 수명을 소유한 호출부는 signal과 늦은 상태 갱신을 막는 가드를 사용한다.

비교 이력은 선택별로 독립 조회한다.

```text
GET /api/videos/{videoId}/history?hours={hours}
GET /api/charts/{chartId}/videos/{videoId}/history?hours={hours}
```

기간 변경이나 선택 제거는 오래된 요청을 무효화한다. 한 선택을 재시도해도 다른 성공 이력은 유지한다. `BriefPanel`은 JSON 헬퍼 경로의 스트리밍 예외다. `/api/brief/stream`을 직접 읽으며 자체 AbortController·세대 가드·프레임 단위 텍스트 배칭을 사용한다. JSON 제한 시간이 이 스트림에도 적용된다고 설명하지 않는다.

### 5. 출처·결측·로컬 저장

- **순위 출처:** topic/vibe 행은 한국 전체 순위 의미를 유지하고 분야·국가·채널은 해당 행 기준이다. `rankKind='kr'`은 한국 전체, `'chart'`는 음악 차트이며 null을 한국 전체로 승격하지 않는다. 출처별 정렬은 표시 라벨이 아닌 정규 출처 범위를 먼저 보고 숫자 순위를 비교한다. 일반 영상의 장기 이력은 발견한 행과 관계없이 한국 전체 급상승 기준이다.
- **출처별 메타데이터:** 비교는 기본 탐색 항목, 보관함 항목과 음악 차트별 검색 색인을 조합한다. 상세는 요청한 `chartId`를 따른다. 그 출처가 사라지면 제목·채널·썸네일은 복원할 수 있지만 다른 차트의 현재 수치를 빌리지 않는다. 비교 메타데이터가 없으면 영상 ID와 현재 목록/보관 이력 안내를 표시한다.
- **null과 0:** 미관측·계산 불가는 null, 실측 0은 0이다. 보관 카드는 내부적으로 `available=false`, `rank=0`을 쓰지만 자리표시용 수치를 현재 실측값으로 표시하거나 내보내지 않는다.
- **비교 계산:** 관측을 정렬·중복 제거하고 선택 창 안에서 계산한다. 증가량은 그 창의 첫 조회수 관측 기준이며 관측이 한 번이면 null이다. 하향 정정의 음수도 보존하고 결측 시간은 선을 끊는다. 요약은 창 안의 마지막 관측값이며 현재 실시간 순위나 고정 기간 증가율이 아니다.
- **보관함:** `yt-bookmarks`는 music/chart 출처와 선택적 `categoryId`를 함께 저장하고 최대 50개를 지원한다. 구형 기록은 카테고리 이름으로 조회해 필터링한다. 보관된 음악은 음악 전체·해당 차트 필터에서도 유지한다. UI는 한도에서 기존 항목을 조용히 지우지 않고 추가를 거절한다. 같은 탭과 storage 이벤트를 구독하며 저장 실패는 세션 메모리와 `persisted=false`로 알린다.
- **오프라인·보관 상태:** 앱 셸을 사용할 수 있으면 `/api/home` 실패 시에도 저장 정보와 상세를 열 수 있다. 이미 받은 데이터도 남을 수 있다. 최신 피드·이력은 네트워크가 필요하며 북마크로 시계열을 만들어내지 않는다.
- **기타 개인화:** `yt-theme`는 테마, `yt-seen`은 2세대 방문 집합과 30분 동일 방문 기준을 저장한다. 단순 새로고침으로 기준이 사라지는 것을 막는다. 저장소 접근은 예외를 처리하며 보관함 URL 공유는 저장 목록 자체를 전달하지 않는다.
- **CSV:** 탐색은 현재 페이지가 아닌 전체 필터 결과를 내보낸다. 비교는 성공 이력의 출처/ID, UTC 시각, 모든 지표, 기준 관측/조회 창과 결측 버킷을 내보낸다. 공용 직렬화는 UTF-8 BOM, 인용/CRLF와 외부 문자열의 수식 입력 방어를 적용한다. 결측은 빈 셀, 음수 정정값은 숫자로 유지한다.

### 6. 로딩·표현·PWA 경계

서브 패널·모달·선택 추이는 `React.lazy`, `Suspense`, `ErrorBoundary`를 유지한다. Recharts/react-markdown은 홈 초기 번들에 들어가지 않으며 `react-is`는 명시적 의존성이다. 화면 아래 행은 IntersectionObserver와 스켈레톤으로 지연 렌더하고 eager 행은 즉시 그린다. 렌더 오류는 경계 안에 격리하며 배포 청크 실패는 새로고침 중심으로 처리한다.

셸은 `aria-current` 라우트 링크, 본문 건너뛰기, 데스크톱 메뉴와 모바일 하단 내비게이션을 사용한다. 테마는 자체 호스팅 나눔스퀘어·reduced-motion·safe-area 여백을 포함한 CSS 변수 세트다. 선 색은 `chartColors.ts`, 차트 주변 표현은 테마 변수를 사용한다. 생성 본문은 `react-markdown`/`remark-gfm`으로 읽고 `rehype-raw`는 허용하지 않는다. 컨트롤과 포커스는 [ui.md](ui.md)를 따른다.

워커는 같은 출처의 `/assets/`, `/icons/`를 cache-first로 처리하고 문서 이동은 network-first 후 오프라인일 때 이미 저장된 셸로 폴백한다. `/api/*`는 캐시하지 않는다. 아직 열지 않은 지연 청크까지 오프라인에서 사용할 수 있다고 보장하지 않는다. 설치·워커 갱신·배포 캐시는 별도 PWA 검증 대상이다.

### 7. 검증과 상호 참조

실행 명령은 package scripts를 기준으로 삼고 테스트 개수나 번들 크기는 고정하지 않는다. 지원 Node 런타임을 선택한 뒤 저장소 루트에서 실행한다.

```bash
cd frontend
npm run typecheck
npm run test
npm run lint
npm run build

# 브라우저가 설치되어 있지 않으면 먼저 실행한다.
npx playwright install chromium
npm run test:e2e
```

Vitest는 `src/**/*.test.ts`의 상태·데이터·저장·API·CSV 계약을 검증한다. Playwright는 `e2e/`를 사용하며 프로덕션 SPA 빌드 후 새 로컬 Vite preview 서버를 띄운다. 데스크톱/모바일 모두 Chromium이며 휴대전화 에뮬레이션은 실제 iOS Safari 기기 검증이 아니다. 결정적 API/썸네일 fixtures를 사용하므로 AWS/YouTube 인증 정보가 필요 없고 테스트 데이터는 앱에 포함되지 않는다.

브라우저 사례는 URL 복원, 검색·필터·표 보기, 저장·보관 상세, 출처별 비교·부분 재시도, 전체 결과 CSV, 갱신 복구, 기존 화면, 키보드 검색, 반응형 배치와 테마별 주요 버튼 대비를 포함한다. 서비스 워커는 차단한다. **라이브 AWS, 실제 YouTube/Bedrock 응답, 설치형 PWA, 캐시 업그레이드 검증을 대신하지 않는다.** 결과와 실패 스크린샷/trace는 Git에서 제외한다. 기본 preview 포트는 4317이며 `E2E_PORT`로 바꿀 수 있다.

- [프론트 지침](../../frontend/CLAUDE.md), [개발 명령](../../frontend/README.md), [Playwright 설정](../../frontend/playwright.config.ts), [브라우저 사례](../../frontend/e2e/workspace.spec.ts)
- [UI](ui.md), [API](api.md), [인프라](infrastructure.md)
- [ADR-003: 해시 상태·로컬 개인화](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [ADR-004: 출처 보존 탐색·비교](../decisions/ADR-004-source-aware-discovery-and-comparison.md)

Last updated: 2026-09-13

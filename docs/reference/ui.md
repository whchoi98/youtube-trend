# UI / UI 구현 상세

[English](#english) · [한국어](#korean)

<a id="english"></a>
## English

### 1. Screens and navigation

The workspace connects discovery, saving and comparison while preserving the feed and existing analysis panels.

| View | Route | Main content |
|---|---|---|
| Home / 홈 | `#/`, `#/topic/<rowKey>` | Hero, selected trend, insight/category chips, exploration shortcuts, topic sidebar and video rows. |
| Explore / 영상 탐색 | `#/explore` | Search and combined filters, source-aware sorting, card/table layouts and pagination. |
| Compare / 비교 분석 | `#/compare` | Up to four scoped histories, metric/period controls, chart, summary and CSV. The page heading is `영상 비교`. |
| Time series / 시계열 추이 | `#/series` | Ordinary-video and YouTube Music selectors and history charts. |
| Category trends/reports / 점유율 · 리포트 | `#/trends` | Category-share and entry/exit charts plus streamed AI briefings. |

The collection is Explore at `#/explore?saved=1`, headed `관심 보관함`. Header bookmark controls and home discovery shortcuts open it.

`App.tsx` renders a labelled navigation landmark with hash links and `aria-current="page"`. Desktop links have icons and full labels. At widths up to 760px the same navigation becomes a fixed bottom bar with `홈 / 탐색 / 비교 / 시계열 / 리포트`. Header controls remain in compact form. Safe-area padding and the positions of the comparison tray, toasts and back-to-top button account for the bottom bar.

The skip link focuses `main-content` without replacing the hash. View changes clear irrelevant hero/topic selection while retaining comparison picks. Encoded filters and selection follow [frontend.md](frontend.md#english); page number and mobile-filter expansion are local UI state.

### 2. Exploration and collection

`ExplorerPanel.tsx` provides an `h1`, sharing and whole-result CSV actions, followed by:

- Search labelled `영상 탐색 검색`, supporting loaded titles/channels/topics and Korean initial-consonant queries.
- `관심 영상`, source, category and rank-movement filters. Source options include KR overall, music, overseas and channel groups, with specific charts/regions supplied by the feed.
- Removable active-filter chips and reset. Reset retains the current collection/layout mode.
- Source-aware rank, hourly increase, views, upload-time or saved-time sorting. `카드 보기` and `표 보기` expose `aria-pressed`.
- A live result count and 24-result pages with `이전`/`다음`. Pagination focuses and scrolls to the results region. Filter/sort changes reset the page; layout changes retain it.

On mobile, `상세 필터` uses `aria-expanded`/`aria-controls` to reveal source/category/movement controls. Search and collection access remain visible. Tables scroll inside their own containers.

Cards and table rows use the same save/compare actions. At four selected comparisons, another add action is disabled while selected entries can still be removed. CSV exports every matching result, even when only one page is displayed. Empty search results offer all-video exploration; an empty collection explains how to save a video.

Ranks are read with their source labels. Source filtering occurs before video deduplication; topic/vibe rows retain KR overall semantics, while music-chart, category, region and channel ranks retain their own scope. Source sorting uses canonical scope followed by numeric rank rather than label order. Null/unavailable statistics use `—`; measured zero remains a value.

Archived cards retain saved metadata, show `현재 목록 밖 · 저장 정보`, and suppress invented current metrics. Archived music remains in the collection under music/matching-chart filters. Optional bookmark `categoryId` supports category filtering, with name lookup for legacy records. Opening an archived music detail retains chart identity instead of borrowing a KR/other-chart rank. With the app shell available, inspecting saved metadata does not require a successful home request; fresh history still needs the network. Storage rejection is reported as session-only behavior, and the save limit does not silently evict older items.

### 3. Comparison workflow

`ComparisonTray.tsx` keeps selected identities visible outside the comparison screen. It offers individual removal, a desktop clear action and entry to analysis; on mobile it sits above the bottom navigation. Selection uses `{videoId, chartId}`, including separate selections for the same song on different charts.

`ComparePanel.tsx` has an `h1` and imports `comparison.css` directly. Direct `#/compare` entry does not depend on loading exploration styles first.

| Control | Behavior |
|---|---|
| `24시간`, `일주일`, `한 달` | Select 24/168/720 hours; the default is one week. The horizontal domain remains the selected period, not the extent of the available points. |
| `조회수`, `첫 관측 대비 증가`, `순위` | Select views, gain since the first view observation, or rank. Controls expose pressed state. Rank 1 is at the top. |
| Video legend | Distinct fixed colors, line patterns, A–D markers, titles and explicit `이력 출처` labels identify series. Missing metadata uses the video ID and an archived/unavailable notice. |
| `제거`, `다시 시도`, `다시 조회` | Remove one scoped selection, retry its failed request or reload an empty history. Other successful series remain usable. |
| `영상 추가` / `다른 영상 찾기` | Return to exploration. Empty comparison offers `영상 탐색하기`; bulk retry appears when applicable. |
| `비교 링크 공유`, `시계열 CSV` | Share encoded selection/settings; export loaded histories. CSV is disabled while requests remain pending or no observations exist, and its note identifies the loaded selection count. |

A missing hourly observation breaks the line. Gain is relative to the first observed view count inside the selected window, not a fixed-period growth rate; one view observation is insufficient. Zero and negative corrections remain visible. The legend exposes loading/error/empty states per selection, so a partial error does not replace the entire chart.

The summary is a captioned, horizontally scrollable table with row/column headers. It shows observation counts, last observed views/rank, first-observation gain and observed time range in KST. Unknown cells have accessible labels. Source labels remain visible because ranks from separate charts are not interchangeable. The chart supports keyboard exploration and the table supplies a text summary.

Comparison CSV includes source/IDs, UTC timestamps, all metrics and blank missing values. Exploration and comparison use the shared BOM/quoting/formula-protection implementation; neither screen implements its own serializer.

### 4. Preserved home and analysis behavior

Component names below are under `frontend/src/components/`.

| Area | Baseline behavior |
|---|---|
| `Hero.tsx` | Defaults to the overall leading video; selection supplies the appropriate source or archived label. Watch/music links, save/share/compare, quiz and clear actions remain. Optional description/AI comment are omitted when unavailable; image fallback and reduced-motion behavior remain. |
| `Row.tsx`, `Sidebar.tsx` | Horizontal strips and source-specific TOP 20 focus views; below-fold rows defer rendering with IntersectionObserver/skeletons. The sidebar derives topics from feed rows and becomes a horizontal chip bar at smaller widths. Reusing big-number styling does not change rank provenance. |
| `PreviewCard.tsx` | Delayed, precision-pointer preview in a body portal. It is visual-only and closes on blur/leave, scroll, resize, Escape or loss of its card. |
| `InsightChips.tsx`, `CategoryBar.tsx`, `Sparkline.tsx`, `ChannelStrip.tsx` | Rule-based insights, category navigation, top-video rank sparklines and channel statistics. Null subscriber counts indicate private/unavailable information. |
| `SearchModal.tsx`, `QuizModal.tsx` | Loaded-data search with Korean consonant matching, source labels, live result count and keyboard selection; three-question recommendation flow through `/api/quiz`. |

Chart inventory:

| Component | Data and presentation |
|---|---|
| `HistoryCharts.tsx` | Shared rank/views pair with reversed rank axis and linear/log views toggle. `windowHours` fixes the time domain and adds coverage information; existing long-gap handling is retained. |
| `SelectedTrend.tsx`, `VideoSeriesPanel.tsx`, `ChartSeriesPanel.tsx` | Selected-content trend under the hero uses 168 hours; ordinary-video and music chart/song panels offer 24/168/720 hours. History endpoints retain their scope. Empty history is an ordinary data state. Archived details suppress the live selected-trend panel. |
| `TrendsPanel.tsx` | Category-share stacked area chart and entry/exit bars with 48/168/720-hour periods. Categories outside the eight are grouped as `기타` in a neutral color, as in the home distribution bar. `stepHours > 1` is labelled as sampling; null first-bucket entry/exit values are not fabricated zeros. |
| `ComparePanel.tsx` | Multiple scoped series on one fixed window, with explicit missing-hour breaks and the summary described above. |

Display timestamps use `format.ts` KST conversions independently of the browser's timezone; time-series CSV labels its timestamps as UTC.

`BriefPanel.tsx` keeps `오늘의 브리핑`, `어제와 비교` and `추이 리포트`. The UI's report mode maps to the stream API's `mode=trend`. It processes `step`, `delta`, `done` and `error` events, batches markdown updates per animation frame, retains partial output with a failure notice (also when the stream closes without `done` or `error`), and shows a locked state for a 503 response. Generation guards and aborts protect replacement/unmount. Only generated body text uses `react-markdown` with `remark-gfm`; status/errors remain plain text and `rehype-raw` is prohibited.

### 5. Feedback, keyboard and focus

Home first-load and lazy-panel fallbacks use skeletons. Refresh preserves the last successful feed and reports failure inline with retry; offline status and toasts remain separate signals. Per-area error boundaries prevent a chart/markdown failure from taking down the shell; failed lazy deployment chunks require reload-oriented recovery.

`Modal.tsx` moves focus into the dialog, traps Tab/Shift+Tab, closes on Escape/backdrop and restores prior focus. Search uses a combobox/listbox with Up/Down/Enter and active-descendant tracking. Result counts and toast/status regions are announced without replacing keyboard focus. Visible focus styling and scrollable tables remain available on small screens.

Shortcuts come from `useShortcuts.ts`: `1` home, `2` time series, `3` category trends/reports, `4` exploration, `5` comparison; `/` or Cmd/Ctrl+K search, `r` refresh, `t` themes and `?` help. Plain shortcuts are ignored while typing or composing text; Cmd/Ctrl+K remains the search command. Opening a modal disables global handlers so the dialog owns its keyboard interaction.

### 6. Themes, loading and PWA

`styles.css` defines ten theme token sets; `themes.ts` swatches and `index.html` bootstrap IDs stay synchronized. The default is `neon-hunter`, with `cotton-candy` as the light theme. Theme-specific foreground exceptions such as `--on-cta` are declared after defaults so primary-action text keeps its intended contrast. Self-hosted NanumSquare, aligned/tabular numeric styling and shared icons retain the product's visual language.

Line colors use `chartColors.ts`; grids, axes and tooltips follow theme variables. Comparison also supplies patterns and text labels. CSS animation and JavaScript scrolling respect reduced motion. Thumbnail/optional-metadata failures degrade locally.

Exploration, comparison, existing analysis panels, selected trends and modals retain lazy loading with `Suspense`/`ErrorBoundary`; chart/markdown libraries stay out of the initial home bundle. Each new screen owns its styles for direct hash entry.

PWA safe-area spacing remains in the shell. The conservative worker caches static assets/icons, uses network-first document navigation with cached-shell fallback, and never caches `/api/*`. Saved metadata is not an offline API cache. Actual installation, device behavior and service-worker update/cache lifecycle remain separate validation work.

### 7. Verification and code pointers

Use [frontend.md](frontend.md#english) and [frontend/README.md](../../frontend/README.md) for the authoritative `typecheck`, `test`, `lint`, `build` and `test:e2e` commands. Test totals are intentionally not pinned in these references.

Playwright builds the production bundle and tests it through a fresh loopback preview server with deterministic API/thumbnail mocks. Desktop and phone-emulated Chromium cases cover navigation/filter restoration, collection/archive behavior, comparisons/retries, CSV, refresh recovery, existing-screen availability, keyboard search, compact layouts and primary-action contrast. They do not validate a live AWS deployment or real YouTube/Bedrock streaming. Service workers are blocked, so these cases are not installed-PWA/cache or physical iOS Safari validation.

- [App shell](../../frontend/src/App.tsx), [exploration](../../frontend/src/components/ExplorerPanel.tsx), [comparison](../../frontend/src/components/ComparePanel.tsx), [selection tray](../../frontend/src/components/ComparisonTray.tsx)
- [Shared styles](../../frontend/src/styles.css), [exploration styles](../../frontend/src/explorer.css), [comparison styles](../../frontend/src/comparison.css), [modal focus](../../frontend/src/components/Modal.tsx)
- [Browser config](../../frontend/playwright.config.ts), [browser cases](../../frontend/e2e/workspace.spec.ts), [fixtures](../../frontend/e2e/fixtures.ts)
- [Frontend reference](frontend.md), [API reference](api.md), [ADR-003](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [ADR-004](../decisions/ADR-004-source-aware-discovery-and-comparison.md)

<a id="korean"></a>
## 한국어

### 1. 화면과 내비게이션

기존 피드·분석 패널을 유지하면서 발견·저장·비교를 연결한다.

| 화면 | 라우트 | 주요 내용 |
|---|---|---|
| 홈 | `#/`, `#/topic/<rowKey>` | 히어로·선택 추이, 인사이트·분야 분포, 탐색 바로가기, 주제 사이드바와 영상 행이다. |
| 영상 탐색 | `#/explore` | 검색·복합 필터, 출처별 정렬, 카드/표와 페이지 이동이다. |
| 비교 분석 | `#/compare` | 최대 4개 출처별 이력, 지표·기간, 차트·요약·CSV다. 페이지 제목은 `영상 비교`다. |
| 시계열 추이 | `#/series` | 일반 영상과 YouTube Music 선택기·이력 차트다. |
| 점유율 · 리포트 | `#/trends` | 분야 점유율·진입/이탈 차트와 AI 브리핑 스트림이다. |

관심 보관함은 `#/explore?saved=1`의 탐색 모드이며 제목은 `관심 보관함`이다. 헤더의 저장 버튼과 홈 탐색 바로가기에서 진입한다.

`App.tsx`는 이름이 있는 navigation 영역에 실제 해시 링크와 `aria-current="page"`를 둔다. 데스크톱은 아이콘과 전체 라벨을 쓰며 760px 이하에서는 같은 메뉴가 `홈 / 탐색 / 비교 / 시계열 / 리포트` 하단 고정 바로 바뀐다. 헤더 버튼은 좁은 형태로 유지한다. safe-area 여백과 비교 바·토스트·맨 위로 버튼의 위치는 하단 메뉴를 고려한다.

본문 건너뛰기는 해시를 바꾸지 않고 `main-content`에 포커스를 옮긴다. 화면 전환은 해당하지 않는 히어로/주제 선택을 지우되 비교 선택은 유지한다. URL 조건은 [frontend.md](frontend.md#korean)를 따르며 페이지 번호와 모바일 필터 펼침은 로컬 UI 상태다.

### 2. 탐색과 보관함

`ExplorerPanel.tsx`는 `h1`, 링크 공유와 전체 결과 CSV 동작에 이어 다음 컨트롤을 제공한다.

- `영상 탐색 검색`은 로드된 제목·채널·주제와 한글 초성 검색을 지원한다.
- `관심 영상`, 출처·카테고리·순위 움직임 필터를 제공한다. 한국 전체·음악·해외·채널 그룹과 피드에 있는 개별 차트/국가를 고를 수 있다.
- 적용 중인 필터는 칩으로 해제한다. 초기화는 현재 보관함/보기 모드를 유지한다.
- 순위·출처별, 시간당 증가, 조회수, 업로드, 저장 시각으로 정렬한다. `카드 보기`·`표 보기`는 `aria-pressed`를 제공한다.
- 결과 수를 live 영역으로 알리고 24개 단위로 `이전`·`다음`을 제공한다. 페이지 이동은 결과 영역에 포커스를 옮기고 스크롤한다. 조건/정렬 변경은 첫 페이지로 돌아가며 보기 방식 변경은 페이지를 유지한다.

모바일에서는 `상세 필터`가 `aria-expanded`/`aria-controls`로 출처·카테고리·움직임 컨트롤을 펼친다. 검색과 보관함 접근은 계속 보인다. 표는 자체 컨테이너 안에서 가로 스크롤한다.

카드와 표는 같은 저장·비교 동작을 사용한다. 4개를 고르면 추가 비교는 비활성화되지만 이미 고른 항목은 제거할 수 있다. CSV는 현재 페이지가 아닌 전체 검색 결과를 내보낸다. 검색 결과가 없으면 전체 탐색으로 돌아갈 수 있고, 빈 보관함은 저장 방법을 안내한다.

순위는 출처 라벨과 함께 읽는다. 출처를 먼저 필터링하고 영상을 유일화한다. topic/vibe는 한국 전체 순위 의미를 유지하며 음악 차트·분야·국가·채널은 각 출처 기준이다. 출처별 정렬은 라벨 순서가 아닌 정규 출처 범위와 숫자 순위 순서다. null이나 미제공 통계는 `—`, 실측 0은 값으로 표시한다.

보관 카드는 저장 정보를 유지하고 `현재 목록 밖 · 저장 정보`를 표시하며 현재 수치를 만들어내지 않는다. 보관된 음악은 음악 전체·해당 차트 필터에도 남는다. 북마크의 선택적 `categoryId`로 카테고리를 필터링하며 구형 기록은 이름 조회를 사용한다. 음악 상세도 차트 식별자를 유지하고 한국/다른 차트 순위를 빌리지 않는다. 앱 셸을 사용할 수 있으면 홈 조회 성공 없이 저장 정보를 볼 수 있지만 최신 이력은 네트워크가 필요하다. 저장소 거절은 세션 한정 동작으로 알리며 저장 한도에서 기존 항목을 조용히 지우지 않는다.

### 3. 비교 흐름

`ComparisonTray.tsx`는 비교 화면 밖에서 선택을 유지해 보여준다. 개별 제거·데스크톱 비우기·분석 진입을 제공하며 모바일에서는 하단 내비게이션 위에 놓인다. 식별자는 `{videoId, chartId}`이고 같은 곡도 차트가 다르면 별개 선택이다.

`ComparePanel.tsx`는 `h1`과 직접 import하는 `comparison.css`를 사용한다. `#/compare`로 바로 들어와도 탐색 CSS가 먼저 로드될 필요가 없다.

| 컨트롤 | 동작 |
|---|---|
| `24시간`, `일주일`, `한 달` | 24/168/720시간을 선택하며 기본은 일주일이다. 가로축은 관측점 범위가 아닌 선택 기간으로 고정한다. |
| `조회수`, `첫 관측 대비 증가`, `순위` | 조회수, 첫 조회수 관측 대비 증가, 순위를 고른다. 눌림 상태를 제공하며 순위 1위가 위쪽이다. |
| 영상 범례 | 고정 색상·선 패턴·A–D 표식, 제목과 `이력 출처` 라벨로 구분한다. 메타데이터가 없으면 영상 ID와 보관/미확인 안내를 쓴다. |
| `제거`, `다시 시도`, `다시 조회` | 선택한 출처만 제거하거나 실패/빈 이력을 다시 읽는다. 다른 성공 이력은 유지한다. |
| `영상 추가` / `다른 영상 찾기` | 탐색으로 돌아간다. 빈 비교에는 `영상 탐색하기`를 표시하고 필요하면 실패 이력 일괄 재시도를 제공한다. |
| `비교 링크 공유`, `시계열 CSV` | 선택과 조건을 공유하거나 로드된 이력을 내보낸다. 요청 중이거나 관측이 없으면 CSV를 비활성화하고 로드된 선택 수를 안내한다. |

관측되지 않은 시간은 선을 끊는다. 증가량은 선택 창 안의 첫 조회수 관측 기준이며 고정 기간 성장률이 아니다. 조회수 관측 한 번으로는 계산하지 않는다. 실측 0과 음수 정정을 보존한다. 영상별 로딩·오류·빈 상태를 범례에 표시하므로 일부 실패가 전체 차트를 대체하지 않는다.

요약은 caption과 행/열 머리글이 있는 가로 스크롤 표다. 관측 수, 마지막 조회수/순위, 첫 관측 대비 증가와 KST 관측 범위를 표시한다. 알 수 없는 셀은 접근성 라벨을 가진다. 서로 다른 차트 순위는 같은 기준이 아니므로 출처도 계속 표시한다. 차트는 키보드 탐색을 지원하고 표는 텍스트 요약을 제공한다.

비교 CSV에는 출처/ID, UTC 시각, 모든 지표와 빈 결측값이 포함된다. 탐색과 비교 모두 공용 BOM·인용·수식 방어 구현을 사용하며 화면별 직렬화기를 만들지 않는다.

### 4. 기존 홈과 분석 동작

아래 컴포넌트는 `frontend/src/components/`에 있다.

| 영역 | 유지하는 동작 |
|---|---|
| `Hero.tsx` | 기본은 전체 선두 영상이며 선택 시 해당 출처나 보관 상태를 표시한다. 시청/음악 링크, 저장·공유·비교, 퀴즈와 선택 해제를 유지한다. 소개·AI 코멘트가 없으면 생략하고 이미지 폴백·reduced-motion을 유지한다. |
| `Row.tsx`, `Sidebar.tsx` | 가로 스트립과 출처별 TOP 20 포커스 뷰다. 화면 아래 행은 IntersectionObserver/스켈레톤으로 지연 렌더한다. 사이드바는 피드에서 주제를 파생하고 작은 화면에서 가로 칩 바로 바뀐다. 큰 순위 숫자 스타일을 재사용해도 출처는 바뀌지 않는다. |
| `PreviewCard.tsx` | 정밀 포인터에서 지연 표시하는 body 포털 미리보기다. 시각 전용이며 blur/leave, 스크롤, 크기 변경, Escape와 카드 소실 시 닫힌다. |
| `InsightChips.tsx`, `CategoryBar.tsx`, `Sparkline.tsx`, `ChannelStrip.tsx` | 규칙 기반 인사이트, 분야 이동, 상위 영상 순위 스파크라인과 채널 통계다. null 구독자 수는 비공개/미제공 정보다. |
| `SearchModal.tsx`, `QuizModal.tsx` | 초성·출처·결과 수 안내·키보드 선택을 갖춘 로드 데이터 검색과 `/api/quiz`를 통한 3문항 추천이다. |

차트 구성은 다음과 같다.

| 컴포넌트 | 데이터와 표현 |
|---|---|
| `HistoryCharts.tsx` | 반전 순위 축과 조회수 선형/로그 토글을 갖춘 공용 차트 쌍이다. `windowHours`로 시간축을 고정하고 적재 범위를 안내하며 기존 긴 공백 처리를 유지한다. |
| `SelectedTrend.tsx`, `VideoSeriesPanel.tsx`, `ChartSeriesPanel.tsx` | 히어로 아래 선택 추이는 168시간이며 일반 영상·음악 차트/곡 패널은 24/168/720시간을 제공한다. 이력 API의 출처를 유지하고 빈 이력은 정상 데이터 상태다. 보관 상세는 현재 선택 추이 패널을 숨긴다. |
| `TrendsPanel.tsx` | 분야 점유율 누적 면적 차트와 진입/이탈 막대 차트다. 8분야 밖은 홈 분야 분포처럼 중립색 `기타`로 묶는다. 기간은 48/168/720시간이며 `stepHours > 1`은 샘플 간격을 안내한다. 첫 버킷의 null을 0으로 만들지 않는다. |
| `ComparePanel.tsx` | 여러 출처의 이력을 고정 기간에 표시하며 결측 시간을 끊고 앞 절의 요약을 제공한다. |

화면 시각은 브라우저 시간대와 관계없이 `format.ts`의 KST 변환을 쓰며 시계열 CSV는 UTC 시각임을 명시한다.

`BriefPanel.tsx`는 `오늘의 브리핑`, `어제와 비교`, `추이 리포트`를 유지한다. UI report 모드는 스트림 API의 `mode=trend`에 대응한다. `step`, `delta`, `done`, `error` 이벤트를 처리하고 프레임마다 마크다운 갱신을 모은다. 실패하거나 `done`·`error` 없이 연결이 닫히면 부분 결과와 안내를 유지하며 503 응답은 잠금 상태로 표시한다. 교체·언마운트는 세대 가드와 취소로 보호한다. 생성 본문만 `react-markdown`/`remark-gfm`으로 읽고 상태·오류는 평문이다. `rehype-raw`는 허용하지 않는다.

### 5. 피드백·키보드·포커스

홈 첫 로드와 지연 패널 폴백은 스켈레톤을 쓴다. 갱신 실패는 마지막 성공 피드를 보존하며 인라인 재시도를 제공한다. 오프라인 안내와 토스트는 별도로 유지한다. 영역별 오류 경계가 차트/마크다운 실패를 격리하고, 배포 지연 청크 실패는 새로고침 중심으로 복구한다.

`Modal.tsx`는 대화상자로 포커스를 옮기고 Tab/Shift+Tab을 가둔다. Escape/배경 클릭으로 닫고 이전 포커스를 복원한다. 검색은 combobox/listbox와 위/아래/Enter, active-descendant 추적을 사용한다. 결과 수·토스트·상태는 포커스를 빼앗지 않고 알린다. 작은 화면에서도 포커스 표시와 스크롤 가능한 표를 유지한다.

단축키의 진실은 `useShortcuts.ts`다. `1` 홈, `2` 시계열, `3` 점유율/리포트, `4` 탐색, `5` 비교이며 `/` 또는 Cmd/Ctrl+K는 검색, `r`은 갱신, `t`는 테마, `?`는 도움말이다. 일반 단축키는 입력·조합 중 무시하고 Cmd/Ctrl+K는 검색 명령으로 유지한다. 모달이 열리면 전역 핸들러를 끄고 대화상자가 키보드를 처리한다.

### 6. 테마·지연 로드·PWA

`styles.css`의 테마 토큰 10종을 `themes.ts` 스와치와 `index.html` 부트스트랩 ID에 맞춘다. 기본은 `neon-hunter`, 라이트 테마는 `cotton-candy`다. `--on-cta` 같은 테마별 전경 예외는 기본 토큰 뒤에 선언해 주요 버튼의 의도한 대비를 유지한다. 자체 호스팅 나눔스퀘어, 숫자 자릿수 정렬과 공용 아이콘을 사용한다.

선 색은 `chartColors.ts`, 그리드·축·툴팁은 테마 변수를 쓴다. 비교는 패턴과 텍스트 라벨도 제공한다. CSS 애니메이션과 JavaScript 스크롤은 reduced-motion을 따른다. 썸네일·선택 메타데이터 실패는 해당 영역에서 처리한다.

탐색·비교·기존 분석·선택 추이·모달은 `Suspense`/`ErrorBoundary`와 지연 로드를 유지한다. 차트/마크다운 라이브러리를 홈 초기 번들에 넣지 않는다. 새 화면은 직접 해시 진입에도 동작하도록 자기 스타일을 로드한다.

셸의 PWA safe-area 여백을 유지한다. 워커는 정적 자산/아이콘을 캐시하고 문서를 network-first 후 저장된 셸로 폴백하며 `/api/*`는 캐시하지 않는다. 저장 메타데이터는 오프라인 API 캐시가 아니다. 실제 설치·기기 동작·서비스 워커 갱신과 캐시 수명은 별도 검증 대상이다.

### 7. 검증과 코드 포인터

`typecheck`, `test`, `lint`, `build`, `test:e2e` 실행 기준은 [frontend.md](frontend.md#korean)와 [frontend/README.md](../../frontend/README.md)를 따른다. 변하는 테스트 개수는 문서에 고정하지 않는다.

Playwright는 프로덕션 번들을 빌드하고 새 로컬 preview 서버에서 결정적 API/썸네일 모의 응답으로 검증한다. 데스크톱·휴대전화 에뮬레이션 Chromium 사례는 이동/필터 복원, 보관함·보관 상태, 비교/재시도, CSV, 갱신 복구, 기존 화면 접근, 키보드 검색, 좁은 배치와 주요 버튼 대비를 다룬다. 라이브 AWS 배포나 실제 YouTube/Bedrock 스트리밍을 검증하지 않는다. 서비스 워커를 차단하므로 설치형 PWA/캐시나 실제 iOS Safari 검증도 아니다.

- [앱 셸](../../frontend/src/App.tsx), [탐색](../../frontend/src/components/ExplorerPanel.tsx), [비교](../../frontend/src/components/ComparePanel.tsx), [선택 바](../../frontend/src/components/ComparisonTray.tsx)
- [공통 스타일](../../frontend/src/styles.css), [탐색 스타일](../../frontend/src/explorer.css), [비교 스타일](../../frontend/src/comparison.css), [모달 포커스](../../frontend/src/components/Modal.tsx)
- [브라우저 설정](../../frontend/playwright.config.ts), [브라우저 사례](../../frontend/e2e/workspace.spec.ts), [fixtures](../../frontend/e2e/fixtures.ts)
- [프론트 레퍼런스](frontend.md), [API 레퍼런스](api.md), [ADR-003](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [ADR-004](../decisions/ADR-004-source-aware-discovery-and-comparison.md)

Last updated: 2026-09-13

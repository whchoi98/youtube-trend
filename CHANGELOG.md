# Changelog

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#korean"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Searchable video explorer with source/category/movement filters, card/table layouts, pagination, direct bookmark management and full-result CSV export.
- Up to four scoped video comparisons, three periods and metrics, partial-error recovery, observation summaries and time-series CSV.
- Shareable explorer/comparison URL state, persistent comparison tray, mobile bottom navigation, collapsible filters and desktop/mobile Playwright regression tests.
- CloudWatch alarm that emails `ALARM_EMAIL` when no hourly collection succeeds for 75 minutes and again on recovery, with a [runbook](docs/runbooks/collection-alarm.md).

### Changed
- Extract home request lifecycle into a visibility-aware hook with cancellation, request coalescing, deadlines and retained-data refresh errors.
- Add a Node.js 22 runtime selection, explicit typecheck command and actual frontend usage documentation.
- Move briefings, reports and tagging to Claude Sonnet 5.6 (`global.anthropic.claude-sonnet-5-6`) at low thinking effort, double the token budgets because thinking tokens count toward them, and treat a refused or empty answer as an upstream error instead of caching it.
- Upgrade FastAPI to 0.168 and Starlette to 1.11.

### Fixed
- Keep archived music selections from borrowing ranks from another chart, and keep saved metadata/details usable when collection requests fail.
- Correct theme override precedence so primary-action text keeps readable contrast in all ten themes.
- Patch the vulnerable transitive nanoid dependency.
- Preserve KR overall rankings for topic/vibe rows and sort a ranking scope numerically across source rows.
- Keep archived music in matching source filters and retain bookmark category IDs, with legacy-name recovery.
- Divide `viewsPerHour` by the time between the two snapshots instead of the time since the request, so the value no longer shrinks until the next collection.
- Read category trends past the DynamoDB 1MB query limit; 72- and 96-hour requests were silently missing the most recent hours.
- Mark a briefing as partial when its stream closes before completion.
- Return a finished briefing or report even when its cache write fails, instead of ending the stream early or answering 500.
- Group categories outside the eight as "기타" in the category trend chart; they were shown as a raw ID in the color of another category.

### Documentation and deployment
- Synchronize README, architecture, onboarding, API/security references and internal verification commands with the deployed workspace; correct repository links and document browser-test boundaries.
- Exclude nested local dependencies and Playwright results/reports from Docker build contexts.
- Deploy the workspace to the existing `YoutubeTrendsStack` on 2026-09-13, advancing the task definition from revision 18 to 19. Deployment gates, six smoke checks and live desktop/mobile exploration/comparison/CSV checks passed. See the [deployment record](docs/verification/2026-09-13-production-deployment.md).

## [1.0.0] - 2026-09-07

First stable release. Everything below shipped after 0.1.0 (2026-08-04) and is live at https://d2y73ug3aaah05.cloudfront.net: the Netflix-style trend monitor home with hero, strips, sidebar topics, YouTube Music charts, country rankings and channel spotlights; AI tagging, quiz and streamed LLM briefings; period-pinned time series; PWA install; and the premium shell (hash-URL state, search, bookmarks, resilience fixes) verified by adversarial review.

### Added
- Add Trend Radar single-page home: hero for the current #1 video (maxres backdrop, chart tenure), horizontally scrolling strips (Top-10 with big rank numerals, accelerating-now, per-category), computed insight chips, and 60-second auto refresh
- Add `GET /api/home` server-side composition endpoint (hero, insights, rows, tag join) and `POST /api/quiz` deterministic taste-quiz recommendations
- Add batch AI tagging pipeline (one Bedrock call per collection bucket, idempotent, silently skipped without a token) powering topic/age rows and tag chips
- Add ten selectable UI themes as CSS variable sets with a theme picker modal and localStorage persistence (legacy light/dark values migrated)
- Add video detail modal preserving per-video rank/views history charts; tiles show NEW/rank-delta badges and views-per-hour velocity

- Add video time-series panel with a top selector, restoring the old Trends-tab drill-down flow
- Add Netflix-style content selection: clicking any tile swaps the hero into a billboard (title, category chip, short description, YouTube link) with the video's trend charts right below
- Add per-tile rank chips (top-left) and an unchanged "-" state to the top-right delta badges; collect a 200-character description per video for the hero synopsis
- Add Netflix-style hover preview popover on tiles (portal-based, 350ms delay, precise-pointer only): thumbnail, meta, short description, per-video AI briefing line, and tag chips; the hero billboard shows the AI line too
- Add country rankings (US/JP/GB/IN Top-20), the official YouTube Music "Top 100 Songs South Korea" weekly chart (playlist order = chart rank), and an AWS Korea channel popular-videos row; category collection deepened from Top-10 to Top-20
- Expand YouTube Music to five official charts (weekly songs, daily/weekly music videos, weekly Shorts songs, live performances) with a dedicated sidebar group; move the AWS row to the very bottom
- Add a "trending channels" ranking: contributors to the Top-30 aggregated by summed views and joined with channel statistics (subscribers - null when hidden - and total views) via one channels.list unit per hour
- Add a Netflix-style left sidebar listing every topic (overall, surging, YT Music, AWS, AI topics/ages, categories, countries); selecting one shows its TOP 20 in the big-rank-numeral style
- Rename the "accelerating now" row to a clearer label with an explanatory hint (hourly view growth)
- Add token streaming for AI briefings: `GET /api/brief/stream` relays Bedrock converse-stream deltas over SSE end-to-end (Bearer-only AWS eventstream parser, no boto3), with a live pipeline trace (DynamoDB reads, cache check, prompt build, Bedrock call, cache store) rendered in the panel; truncated streams are never cached

- Add a YouTube Music time-series panel on the trends screen: pick a chart and a song to see hourly rank/views derived from chart snapshots (`GET /api/charts/{chartId}/videos/{videoId}/history`, hours capped at 72)
- Add "first entry today" and "rank climbers" rows plus AI-mood rows (healing / dopamine) in place of the removed age-group rows; sidebar font weight increased

- Add Anthropic and OpenAI channel popular-video rows alongside AWS (channel spotlights generalized in app/spotlights.py, per-channel failure isolation)
- Route YouTube Music content to music.youtube.com: selecting a chart tile switches the hero CTA to "Listen on YouTube Music", and the chart time-series panel gains a listen link (regular videos keep youtube.com)

- Add a 24h / 1-week / 1-month period toggle to both time-series panels; chart series now read per-song points written at collection time (CVID# items), raising the chart history window from 72h to 720h with far cheaper queries
- Embed the NanumSquare webfont (self-hosted woff2, weights 400/700/800, font-display swap) for better Korean readability

- Add PWA support for iPhone/iPad home-screen install: web app manifest, generated app icons (180/192/512 incl. maskable), apple-touch meta tags, safe-area insets for the notch, and a conservative service worker (hashed assets cache-first, navigations network-first, API never cached); sw.js and the manifest are served with no-cache so updates roll out immediately; the manifest declares two app shortcuts (`/#/series`, `/#/trends`) for launcher long-press menus
- Add week/month ranges to the category-share panel: `GET /api/trends/categories` now accepts hours up to 720 — ranges beyond 96h are read as step-sampled GetItems (`step = ceil(hours/96)`, newest bucket anchored, constant read cost) with the sample interval reported as `stepHours` and shown as a caption

- Add hash-URL state for the whole SPA: `#/`, `#/series`, `#/trends`, `#/topic/<rowKey>` and `?v=<videoId>[&m=1][&c=<chartId>]` (hero selection; `c` marks a song picked from a YouTube Music chart so its chart time series is shown) — back/forward, reload and shared links now restore the screen, topic and selection without a router library or any server-side change (ADR-003)
- Add a global search modal (`/`, `⌘K`/`Ctrl+K`) that searches every card on the home screen client-side by title, channel, category and tag — including Korean initial-consonant (초성) queries — with keyboard navigation; picking a result opens it in the hero
- Add bookmarks ("내 관심 영상", localStorage, max 50) with a hero toggle and a home row that flags videos that have since left the chart, plus a "since your last visit" row and toast listing newly charted videos (two-generation visit memory so a refresh does not erase it)
- Add share from the hero (Web Share API with clipboard fallback) producing a deep link into the app; add a toast system (aria-live), an offline banner with automatic re-poll on reconnect, per-area error boundaries, a back-to-top button and keyboard shortcuts with a help modal (`?`)
- Add a Top30 category-distribution bar under the insight chips (`GET /api/home` now returns `categoryShares`; a segment opens that category's TOP 20) and 6-hour rank sparklines on the TOP 10 tiles (`rankHistory` on the first 10 top10 cards)
- Add skeleton loading (hero, chips, sidebar, rows, lazy panels), a hero fade/slow-zoom transition (disabled under reduced motion), upload-age chips ("N시간 전") on tiles, popover and hero, and a next-collection countdown / stale-data warning in the top bar
- Add vitest unit tests for the pure frontend modules (router, search, format, last-visit, bookmarks); the frontend gate — and `scripts/deploy.sh` — is now `tsc && npm run test && npm run build`
- Harden the new shell: per-area error boundaries now actually hold their fallback (a `resetKey` boundary used to clear the error before the retry render and blank the whole app), chunk-load failures after a redeploy offer a reload instead of a dead retry, modal chunk failures close the modal with a toast, one failing sparkline query no longer turns `/api/home` into a 500 (that card just omits `rankHistory`), bookmark toggles report when the browser blocks storage (session-only memory fallback), the search modal keeps Tab focus inside, accepts IME-composed compound consonants (ㄳ → ㄱㅅ), shows "N개 중 20개" for capped results, letter shortcuts work with Caps Lock or a Korean layout, the category bar shares the exact palette slots of the share chart, and its labels sit on a dark badge for contrast

### Changed
- Code-split the SPA: sub-view panels, modals and the selected-content chart are `React.lazy()` chunks, so recharts and react-markdown no longer load with the home screen; rows below the fold render lazily via IntersectionObserver
- Manual refresh keeps the current screen (spinner on the button) and reports the outcome with a toast instead of blanking the page; the logo now links back to home; a song selected from a YouTube Music chart row shows its chart time series (rank 1–20) in the "선택한 콘텐츠 추이" panel instead of an empty video series
- Declare `react-is` explicitly in frontend dependencies (recharts peer dependency)
- Wrap the top menu in a rounded segmented-control box (active tab filled with the accent color) for readability
- Expand the taste quiz from 3×2-choice (8 types) to 4/3/3 choices — new answers 지식/감동, 출퇴근길, 같이 보기 — with 36 unique result types composed from time/mood/style word parts; tagging vibe vocabulary gains 지식/감동 so future tags can match the new moods
- Rename the hero back button from "1위 화면으로" to "홈 화면으로"
- Refine the UI toward a more premium look: emoji removed from row titles, insights, sidebar, and buttons in favor of gradient accent bars on headings, sidebar section headers, and a small "AI" text chip
- Replace the three-tab layout with a Netflix-style home, then reintroduce a top menu in the classic tab style: home / video time-series / share·report screens (charts and LLM briefing live on their own screens)
- Rename the top logo/title to YOUTUBE TREND MONITOR; the video detail modal is superseded by hero selection

### Fixed
- Fix the period toggle on the video/music time-series looking unresponsive: points only accrue while a video is on the trending list or chart, and the auto-fitted X axis rendered the same chart for every range — the X axis now pins to the selected window (24h/week/month) and a caption states the actual coverage span

## [0.1.0] - 2026-08-04

### Added
- Add hourly YouTube KR trending collection (overall Top-30 plus Top-10 for 8 categories) into DynamoDB with TTL cleanup
- Add read APIs for trending lists, fixed categories, per-video history, and per-category share/entered-exited time series
- Add React SPA with three tabs: overall Top-30 with rank delta badges, category filter view, and trend charts
- Add LLM briefing (`now`/`daily`) and 48-hour trend report endpoints backed by Bedrock Claude with hourly response cache
- Add AWS CDK stack `YoutubeTrendsStack` (CloudFront, ALB, ECS Fargate ARM64, DynamoDB, Secrets Manager) with existing/new VPC modes
- Add one-command deploy pipeline `scripts/deploy.sh` (secret push, test gates, CDK deploy) with post-deploy smoke test `scripts/smoke.sh`

### Fixed
- Fix SPA fallback to serve files only from the static directory, blocking path traversal
- Fix SPA `index.html` to be served with no-cache headers so redeployed frontends are picked up immediately
- Fix race between overlapping API responses with sequence-token guards so late responses cannot overwrite newer UI state

### Security
- Keep secret values out of process argv and command output during deployment
- Restrict ALB ingress to the CloudFront origin-facing managed prefix list and verify a fixed `X-Origin-Verify` header as a second layer

[Unreleased]: https://github.com/whchoi98/youtube-trend/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/whchoi98/youtube-trend/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/whchoi98/youtube-trend/releases/tag/v0.1.0

---

<a id="korean"></a>

# 한국어

이 프로젝트의 모든 주요 변경 사항은 이 파일에 기록됩니다.
이 문서는 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)를 기반으로 하며,
[Semantic Versioning](https://semver.org/spec/v2.0.0.html)을 따릅니다.

## [Unreleased]

### 추가
- 출처·카테고리·순위 움직임 필터, 카드/표 보기, 페이지 이동, 관심 영상 직접 관리와 전체 결과 CSV 내보내기를 갖춘 영상 탐색 화면을 추가했습니다.
- 최대 4편의 출처별 영상 비교, 3가지 기간·지표, 부분 오류 복구, 관측 요약표와 시계열 CSV를 추가했습니다.
- 탐색·비교 조건을 복원하는 URL, 비교 목록, 모바일 하단 내비게이션, 접을 수 있는 필터와 데스크톱·모바일 Playwright 회귀 테스트를 추가했습니다.
- 정각 수집이 75분 동안 성공하지 못하면 `ALARM_EMAIL`로 알리고 복구되면 다시 알리는 CloudWatch 경보와 [런북](docs/runbooks/collection-alarm.md)을 추가했습니다.

### 변경
- 홈 요청 수명과 폴링을 전용 훅으로 분리했습니다. 요청 병합·취소·제한 시간을 적용하고 갱신 실패 시 기존 데이터를 유지합니다.
- Node.js 22 선택 파일, 명시적 타입 검사 명령과 실제 프론트엔드 사용 안내를 추가했습니다.
- 브리핑, 리포트, 태깅 모델을 Claude Sonnet 5.6(`global.anthropic.claude-sonnet-5-6`, 추론 강도 low)으로 바꿨습니다. 추론 토큰이 상한에 포함되므로 토큰 예산을 두 배로 올렸고, 거절되거나 빈 응답은 캐시하지 않고 상류 오류로 처리합니다.
- FastAPI를 0.168로, Starlette를 1.11로 올렸습니다.

### 수정
- 차트 밖 음악 영상에 다른 차트의 순위가 섞이지 않도록 수정했으며 수집 서버 연결 실패 시에도 저장한 상세를 열 수 있도록 보강했습니다.
- 테마 토큰 적용 순서를 바로잡아 10개 테마의 주요 버튼 글자 대비를 검증했습니다.
- 취약한 간접 의존성 nanoid를 패치했습니다.
- 주제·무드 행의 한국 전체 순위를 보존하고, 같은 출처의 순위가 여러 행에 나뉘어 있어도 숫자 순으로 정렬하도록 수정했습니다.
- 보관된 음악을 일치하는 출처 필터에 유지하고, 북마크 카테고리 ID와 구형 이름 기반 복원을 보강했습니다.
- 시간당 조회수(`viewsPerHour`)를 요청 시각이 아니라 두 스냅샷의 수집 시각 차이로 나눕니다. 다음 수집 전까지 값이 계속 작아지던 이슈를 해결했습니다.
- 카테고리 추이를 DynamoDB Query 1MB 한도 이후까지 이어 읽습니다. 72시간과 96시간 조회에서 최신 구간이 오류 없이 빠지던 이슈를 해결했습니다.
- 브리핑 스트림이 완료 전에 닫히면 부분 결과로 표시합니다.
- 캐시 저장에 실패해도 생성을 마친 브리핑과 리포트를 그대로 반환합니다. 이전에는 스트림이 일찍 끝나거나 500으로 응답했습니다.
- 점유율 추이 차트에서 8분야 밖의 카테고리를 "기타"로 묶습니다. 이전에는 번호로 표시되고 다른 분야와 색이 같았습니다.

### 문서와 배포
- README, 아키텍처, 온보딩, API·보안 레퍼런스와 내부 검증 명령을 배포된 워크스페이스에 맞췄습니다. 저장소 링크와 브라우저 검증 범위도 정리했습니다.
- Docker 빌드 컨텍스트에서 중첩된 로컬 의존성과 Playwright 결과·리포트를 제외했습니다.
- 2026-09-13 기존 `YoutubeTrendsStack`에 배포해 태스크 정의를 18에서 19로 갱신했습니다. 배포 게이트, 스모크 6개와 실제 데스크톱·모바일 탐색·비교·CSV 검증이 통과했습니다. [배포 기록](docs/verification/2026-09-13-production-deployment.md)을 참고해 주세요.

## [1.0.0] - 2026-09-07

첫 안정 릴리스입니다. 아래 항목은 0.1.0(2026-08-04) 이후 추가되어 https://d2y73ug3aaah05.cloudfront.net 에 배포된 내용입니다: 히어로·스트립·사이드바 주제·YouTube Music 차트·국가별 랭킹·채널 스포트라이트를 갖춘 넷플릭스형 트렌드 모니터 홈, AI 태깅·취향 퀴즈·스트리밍 LLM 브리핑, 기간 고정 시계열, PWA 설치, 그리고 적대적 리뷰로 검증한 상용 수준 셸(해시 URL 상태·검색·관심 영상·복원력 보강)입니다.

### Added
- Trend Radar 단일 페이지 홈 추가: 현재 1위 영상 히어로(maxres 배경, 차트인 시간), 가로 스크롤 스트립(큰 순위 숫자 Top-10, 지금 가속 중, 분야별), 계산형 인사이트 칩, 60초 자동 새로고침
- 서버 조합 엔드포인트 `GET /api/home`(히어로·인사이트·행 구성·태그 조인)과 결정적 취향 퀴즈 추천 `POST /api/quiz` 추가
- 배치 AI 태깅 파이프라인 추가(수집 버킷당 Bedrock 1콜, 멱등, 토큰 부재 시 조용히 생략) — 주제/연령 행과 태그 칩 제공
- CSS 변수 세트 기반 UI 테마 10종과 테마 선택 모달, localStorage 유지 추가(기존 light/dark 값 마이그레이션)
- 영상 상세 모달 추가(영상별 순위/조회수 히스토리 차트 보존), 타일에 NEW/순위 델타 배지와 시간당 조회 속도 표시

- 상단 셀렉터로 영상을 골라 추이를 보는 영상 시계열 패널 추가(구 추이 분석 탭 방식 복원)
- 넷플릭스식 콘텐츠 선택 추가: 타일 클릭 시 히어로가 해당 콘텐츠의 빌보드(제목·카테고리 칩·간단한 소개·YouTube 링크)로 전환되고 바로 아래에 추이 차트 표시
- 타일 좌측 상단 순위 칩과 우측 상단 델타 배지의 유지("-") 상태 추가, 히어로 소개문용 영상 설명(200자) 수집 추가
- 타일에 넷플릭스식 hover 미리보기 팝오버 추가(포털 기반, 350ms 지연, 정밀 포인터 전용): 썸네일·메타·간단한 소개·영상별 AI 브리핑 한 줄·태그 칩, 히어로 빌보드에도 AI 분석 표시
- 국가별 랭킹(미·일·영·인 Top-20), YouTube Music 공식 주간 차트 "Top 100 Songs South Korea"(재생목록 순서 = 차트 순위), AWS Korea 채널 인기 영상 행 추가, 분야별 수집을 Top-10에서 Top-20으로 확대
- YouTube Music을 공식 차트 5종(주간 인기곡, 일간/주간 뮤직비디오, 주간 Shorts 인기곡, 라이브 퍼포먼스)으로 확장하고 사이드바 전용 그룹 신설, AWS 행은 맨 하단으로 이동
- "지금 뜨는 채널" 랭킹 추가: Top-30 기여 채널을 합산 조회수로 집계하고 채널 통계(구독자 — 비공개는 null — 및 총조회수)를 시간당 channels.list 1유닛으로 결합
- 넷플릭스식 좌측 사이드바 추가(전체·급증·YT Music·AWS·AI 주제/연령·분야·국가) — 주제 선택 시 큰 순위 숫자 스타일의 TOP 20 뷰 표시
- "지금 가속 중" 행을 더 읽기 쉬운 이름("조회수 급증 중")과 설명 힌트(시간당 증가 기준)로 변경
- AI 브리핑 토큰 스트리밍 추가: `GET /api/brief/stream`이 Bedrock converse-stream 델타를 SSE로 전 구간 중계(Bearer 전용 AWS eventstream 파서, boto3 미사용), 파이프라인 트레이스(DynamoDB 조회·캐시 확인·프롬프트 구성·Bedrock 호출·캐시 저장)를 패널에 실시간 표시, 절단된 스트림은 캐시하지 않음

- 추이 화면에 YouTube Music 시계열 패널 추가: 차트·곡을 골라 차트 스냅샷에서 파생한 시간별 순위/조회수 확인(`GET /api/charts/{chartId}/videos/{videoId}/history`, hours 상한 72)
- 연령대 행을 제거하고 "오늘 첫 진입"·"순위 역주행" 행과 AI 무드 행(힐링/도파민)으로 대체, 사이드바 폰트 굵기 강화

- AWS 외 Anthropic·OpenAI 채널 인기 영상 행 추가(채널 스포트라이트를 app/spotlights.py로 일반화, 채널별 실패 격리)
- YouTube Music 콘텐츠는 music.youtube.com으로 연결: 차트 타일 선택 시 히어로 버튼이 "YouTube Music에서 듣기"로 전환, 차트 시계열 패널에 듣기 링크 추가(일반 영상은 youtube.com 유지)

- 두 시계열 패널에 24시간/일주일/한 달 기간 토글 추가, 차트 시계열은 수집 시 적재하는 곡별 포인트(CVID#)를 읽도록 전환해 조회 창을 72시간→720시간으로 확장(쿼리 비용도 대폭 절감)
- 나눔스퀘어 웹폰트 임베딩(자체 호스팅 woff2, 400/700/800, font-display swap)으로 한글 가독성 개선

- 아이폰/아이패드 홈 화면 설치용 PWA 지원 추가: 웹 앱 매니페스트, 생성한 앱 아이콘(180/192/512, maskable 포함), apple-touch 메타, 노치 안전 영역(safe-area), 보수적 서비스 워커(해시 자산 cache-first, 내비게이션 network-first, API 미캐시). sw.js·매니페스트는 no-cache로 서빙해 업데이트 즉시 반영. 매니페스트에 런처 길게 누르기 메뉴용 앱 바로가기 2종(`/#/series`, `/#/trends`) 선언
- 점유율 패널에 일주일/한 달 기간을 추가했습니다: `GET /api/trends/categories`가 hours 720까지 허용하며, 96시간 초과 범위는 step 간격 GetItem 샘플 조회(`step = ceil(hours/96)`, 최신 버킷 앵커, 읽기량 상수)로 제공하고 샘플 간격을 `stepHours`로 반환해 화면에 표기합니다

- SPA 전체에 해시 URL 상태를 추가했습니다: `#/`, `#/series`, `#/trends`, `#/topic/<rowKey>`, 히어로 선택 `?v=<videoId>[&m=1][&c=<chartId>]`(`c`는 YouTube Music 차트에서 고른 곡 표시 — 차트 시계열을 보여줍니다) — 라우터 라이브러리나 서버 변경 없이 뒤로가기·새로고침·링크 공유가 화면·주제·선택을 복원합니다(ADR-003)
- 전역 검색 모달(`/`, `⌘K`/`Ctrl+K`)을 추가했습니다: 홈의 모든 카드를 제목·채널·분야·태그로 클라이언트에서 검색하며 한글 초성 검색과 키보드 이동을 지원하고, 결과를 고르면 히어로에 표시됩니다
- 관심 영상("내 관심 영상", localStorage, 최대 50개)을 추가했습니다: 히어로의 토글 버튼과 홈 상단 행(차트 밖으로 나간 영상은 표시로 구분), 그리고 "지난 방문 이후 새로 뜬 영상" 행과 토스트(2세대 방문 기억으로 새로고침에도 유지)
- 히어로 공유(Web Share API, 미지원 시 클립보드 복사)가 앱 딥링크를 만듭니다. 토스트 시스템(aria-live), 오프라인 배너와 재연결 자동 갱신, 영역별 오류 경계, 맨 위로 버튼, 단축키와 도움말 모달(`?`)을 추가했습니다
- 인사이트 칩 아래에 Top30 분야 분포 바(`GET /api/home`이 `categoryShares` 반환, 세그먼트 클릭 시 그 분야 TOP 20)와 TOP 10 타일의 6시간 순위 스파크라인(top10 상위 10개 카드의 `rankHistory`)을 추가했습니다
- 스켈레톤 로딩(히어로·칩·사이드바·행·지연 패널), 히어로 전환 연출(페이드 + 느린 줌, reduced-motion에서는 비활성), 타일·팝오버·히어로의 업로드 경과 칩("N시간 전"), 톱바의 다음 수집 카운트다운·수집 지연 경고를 추가했습니다
- 프론트 순수 모듈(router, search, format, lastVisit, bookmarks)에 vitest 단위 테스트를 추가했습니다. 프론트 게이트와 `scripts/deploy.sh`는 `tsc && npm run test && npm run build`입니다
- 새 셸을 보강했습니다: 영역별 오류 경계가 폴백을 실제로 유지하고(`resetKey` 경계가 재시도 렌더 전에 오류를 지워 앱 전체가 비던 문제), 재배포 뒤 청크 로드 실패에는 무의미한 재시도 대신 새로고침을 안내하고, 모달 청크 실패는 모달만 닫고 토스트로 알리며, 스파크라인 조회 한 건의 실패가 `/api/home`을 500으로 만들지 않고(그 카드만 `rankHistory` 생략), 관심 영상 토글은 브라우저가 저장을 막으면 그 사실을 알리고(세션 메모리 폴백), 검색 모달은 Tab 포커스를 안에 가두고 IME 겹자음(ㄳ → ㄱㅅ) 초성 질의를 받으며 상한에 잘린 결과를 "N개 중 20개"로 표기하고, 글자 단축키가 Caps Lock·한글 자판에서도 동작하며, 분야 분포 바가 점유율 차트와 같은 팔레트 슬롯을 쓰고 라벨을 어두운 배지 위에 올려 대비를 확보했습니다

### Changed
- SPA를 코드 분할했습니다: 서브 화면 패널·모달·선택 콘텐츠 차트가 `React.lazy()` 청크가 되어 recharts·react-markdown이 홈 첫 로드에 실리지 않고, 화면 아래 행은 IntersectionObserver로 지연 렌더됩니다
- 수동 새로고침이 화면을 지우지 않고(버튼 스피너) 결과를 토스트로 알립니다. 로고는 홈으로 가는 링크가 됐고, YouTube Music 차트 행에서 고른 곡은 "선택한 콘텐츠 추이"에 빈 영상 시계열 대신 차트 시계열(순위 1~20)을 보여줍니다
- `react-is`를 프론트 의존성에 명시했습니다(recharts peer dependency)
- 상단 메뉴를 라운드 세그먼트 박스로 감싸고 활성 탭을 액센트 색으로 채워 가독성을 높였습니다
- 취향 퀴즈를 3문항 2지선다(8유형)에서 문항별 4/3/3 선택지로 확장했습니다 — 새 답변 지식/감동, 출퇴근길, 같이 보기 — 시간/무드/스타일 어휘 합성으로 36개 유형명이 전부 유일합니다. 태깅 vibe 어휘에도 지식/감동을 추가해 이후 태그가 새 무드와 매칭됩니다
- 히어로의 돌아가기 버튼 문구를 "1위 화면으로"에서 "홈 화면으로"로 바꿨습니다
- UI 고급화: 행 제목·인사이트·사이드바·버튼의 이모지를 제거하고 제목 그라디언트 액센트 바, 사이드바 섹션 헤더, "AI" 텍스트 칩으로 대체
- 3탭 레이아웃을 넷플릭스형 홈으로 교체한 뒤, 기존 탭 스타일의 상단 메뉴를 재도입: 홈 / 시계열 추이 / 점유율·리포트 화면 분리(차트·LLM 브리핑은 각자 화면에서 표시)
- 상단 로고/타이틀을 YOUTUBE TREND MONITOR로 변경, 영상 상세 모달은 히어로 선택 방식으로 대체

### Fixed
- 영상/뮤직 시계열의 기간 토글이 무반응처럼 보이던 문제를 고쳤습니다: 시계열 포인트는 급상승 목록·차트에 오른 동안에만 적재되는데 X축이 데이터 범위에 자동 맞춤되어 기간을 바꿔도 차트가 같아 보였습니다 — 이제 X축을 선택 기간(24시간/일주일/한 달)에 고정하고 실제 적재 구간과 사유를 안내문으로 표기합니다

## [0.1.0] - 2026-08-04

### Added
- YouTube KR 인기 급상승 시간별 수집(전체 Top-30 + 8개 카테고리별 Top-10, DynamoDB 저장·TTL 자동 정리) 추가
- 조회 API(트렌딩 목록, 고정 카테고리, 영상별 히스토리, 카테고리별 점유율·진입/이탈 시계열) 추가
- React SPA 3탭(순위 델타 배지를 포함한 전체 Top-30, 카테고리 필터 뷰, 트렌드 차트) 추가
- Bedrock Claude 기반 LLM 브리핑(`now`/`daily`)·48시간 트렌드 리포트 엔드포인트와 시간 단위 응답 캐시 추가
- AWS CDK 스택 `YoutubeTrendsStack`(CloudFront, ALB, ECS Fargate ARM64, DynamoDB, Secrets Manager)과 existing/new VPC 모드 추가
- 원커맨드 배포 파이프라인 `scripts/deploy.sh`(시크릿 push, 테스트 게이트, CDK 배포)와 배포 후 스모크 테스트 `scripts/smoke.sh` 추가

### Fixed
- SPA 폴백이 정적 디렉토리 안의 파일만 서빙하도록 제한해 path traversal 봉쇄
- SPA `index.html`을 no-cache 헤더로 서빙해 재배포된 프론트엔드가 즉시 반영되도록 수정
- 겹치는 API 응답 간 레이스를 시퀀스 토큰 가드로 차단해 늦게 도착한 응답이 최신 UI 상태를 덮어쓰지 못하도록 수정

### Security
- 배포 과정에서 시크릿 값이 프로세스 argv와 명령 출력에 노출되지 않도록 처리
- ALB 인바운드를 CloudFront origin-facing 관리형 prefix list로 제한하고 2차 방어로 고정 `X-Origin-Verify` 헤더 검증 적용

[Unreleased]: https://github.com/whchoi98/youtube-trend/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/whchoi98/youtube-trend/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/whchoi98/youtube-trend/releases/tag/v0.1.0

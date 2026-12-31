# Architecture

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## System Overview

YouTube Trends is a single-container full-stack service. One ECS Fargate (ARM64) task runs FastAPI, serving the built React SPA and `/api` endpoints. The SPA has five views: home, explore, compare, series, and trends/reports. An in-process APScheduler collects hourly rankings into one DynamoDB table and then runs optional AI tagging. Exploration, local collections and comparison reuse the existing home and history APIs.

CloudFront fronts an internet-facing ALB, restricted by a managed prefix list and `X-Origin-Verify`. `GET /api/home` composes the feed; `POST /api/quiz` provides deterministic recommendations without an LLM call. On-demand briefings and reports use Bedrock Converse REST (`global.anthropic.claude-sonnet-5-6`, Seoul endpoint, Bearer auth) and an hourly DynamoDB cache. `GET /api/brief/stream` relays ConverseStream output over SSE.

The primary flows are: hourly collection (scheduler → YouTube Data API v3 → DynamoDB, conditional write, then the AI tagging step → Bedrock Converse → DynamoDB) and read (browser → CloudFront → ALB → FastAPI → DynamoDB — the home screen through the `/api/home` composition endpoint — plus Bedrock for LLM endpoints).

## Components

### Presentation Layer

- **CloudFront Distribution (`Dist`)** -- Serves the whole site over HTTPS. Default behavior uses `CACHING_OPTIMIZED` for hashed static assets; the `/api/*` behavior uses `CACHING_DISABLED` with `ALL_VIEWER_EXCEPT_HOST_HEADER` and allows all methods.
- **React SPA (`frontend/`)** -- React 19 + Vite + TypeScript. Hash routes select home (`#/`), exploration (`#/explore`), comparison (`#/compare`), video/music time series (`#/series`), and category trends/AI reports (`#/trends`). Home retains the hero, topic sidebar, insight chips, rank sparklines and personalized rows. Exploration adds Korean initial-consonant search, combined filters, source-aware sorting, card/table layouts and 24-result pages. Navigation uses desktop links and a mobile bottom bar.
- **Browser state** -- `src/router.ts` retains topic/hero links (`#/topic/<rowKey>`, `v`, `m`, `c`) and encodes exploration filters plus comparison picks, period and metric. Comparison selects at most four `{videoId, chartId}` pairs across views, with 24/168/720-hour windows and views/gain/rank metrics. The collection opens at `#/explore?saved=1`; up to 50 saved videos, theme and visit baseline use the existing `yt-bookmarks`, `yt-theme` and `yt-seen` localStorage keys. Storage failures fall back to session memory with feedback. Archived items restore metadata without inventing current metrics; sharing a collection link does not transfer its saved list.
- **Request lifecycle** -- `src/api.ts` supports AbortSignal and deadlines of 20 seconds for GET and 120 seconds for POST, including body reading. After initial loading, `useHomeFeed` polls `/api/home` every 60 seconds only while the tab is visible and online, refreshing on return/reconnection. It coalesces requests, cancels obsolete work, guards late responses and keeps successful data on refresh failure. `useComparison` isolates each history request and retry. The briefing SSE reader has its own cancellation/generation guard; JSON deadlines do not apply to it.
- **CSV** -- Exploration exports all filtered results; comparison exports loaded histories with source IDs, UTC timestamps and missing buckets. `src/csv.ts` provides UTF-8 BOM, quoting, formula-input protection and blank cells for missing values.
- **Delivery and PWA** -- Subviews, modals and selected-trend charts use `React.lazy`, `Suspense` and error boundaries; recharts/react-markdown stay out of the initial home bundle. Below-fold rows render lazily. The shell retains search, toasts, offline feedback and 10 CSS-variable themes. Docker builds the SPA and FastAPI serves `/srv/static`, returning `index.html`, `sw.js` and `manifest.webmanifest` with `Cache-Control: no-cache`. The service worker caches assets/icons, uses network-first document navigation and never caches `/api/*`. Unopened lazy chunks are not guaranteed offline. Details: [frontend](reference/frontend.md), [UI](reference/ui.md).

### Query Layer
- **ALB (`Alb`)** -- Internet-facing; default listener action is a fixed `403`. A priority-1 rule forwards only requests carrying the correct `X-Origin-Verify` header to the target group (container port 8000, health check `/healthz`).
- **FastAPI app (`backend/app/`)** -- Routers `trending`, `videos`, `trends`, `brief`, `home`, `charts` (the `home` router serves the `GET /api/home` composition endpoint — including `categoryShares`, the Top30 category distribution in definition order, and a 6-hour `rankHistory` on the first 10 top10 cards — and the deterministic `POST /api/quiz`). `GET /api/brief/stream` streams LLM briefings over SSE: it calls Bedrock converse-stream (AWS eventstream binary frames parsed directly — no boto3), relays every token to the browser as `step`/`delta`/`done`/`error` events, and stores only fully completed streams in the hourly cache. `GET /api/trends/categories` accepts `hours` 2–720: up to 96h it Queries every hour bucket; beyond that it switches to `snapshots_sampled` — `GetItem` downsampling at `step = ceil(hours/96)` hour intervals, probing back one hour at a time when the anchor bucket is missing — and reports the interval as `stepHours` in the response. Every error follows the contract `{"error": <Korean message>}` with a 4xx/5xx status (FastAPI's default 422 detail array is overridden to 400). A catch-all route serves the SPA and returns `404` for unregistered `/api/*` paths.

### Processing Layer
- **APScheduler collector (`backend/app/collector/`)** -- `BackgroundScheduler` cron at minute 0 (UTC) runs `collect_all`: overall Top 30 first (cycle aborts if it fails), then 8 category Top 20s with per-category fallback — an unsupported/failed category is derived from the overall list and marked `degraded` — followed by Top 20 country charts (US/JP/GB/IN, a failed country is skipped alone), five official YouTube Music charts (`app/charts.py` `MUSIC_CHARTS`, scope `chart-{suffix}` — playlist order is the chart rank, each chart fails in isolation; each chart snapshot write is followed by a per-song point batch (`CVID#`, `put_chart_points`) for long-range history), the channel spotlights (`app/spotlights.py` `SPOTLIGHTS` — aws/anthropic/openai, scope `spot-{suffix}`, uploads-playlist path ranked by views, per-channel isolation), and the trending-channel ranking (`chan-top` — `channels_stats` over the overall list's channel ids, ranked by summed trending views). Snapshots are written with `attribute_not_exists(pk)` so concurrent tasks cannot double-write. Each hourly cycle then runs the AI tagging step (`backend/app/tagging.py`, `ensure_tags`): one Bedrock Converse call per hour bucket assigns topic/age/vibe tags to the overall snapshot — idempotent (no-op when tags already exist), skipped entirely when no Bedrock token is set, and retried next cycle on failure (nothing is stored). The same tagging also runs once right after startup.
- **Bedrock LLM (`backend/app/llm/`)** -- Direct Converse REST call to `global.anthropic.claude-sonnet-5-6` on the `ap-northeast-2` endpoint with `Authorization: Bearer` (no SigV4/boto3). A missing token raises `LlmDisabled` → `503`; upstream failures map to `502` with the upstream status attached.

### Storage Layer
- **DynamoDB (`TrendTable`)** -- Single table, `pk`/`sk` string keys, `PAY_PER_REQUEST`. Key families: `SNAP#ALL` / `SNAP#CAT#{id}` (scope snapshots), `SNAP#RGN#{code}` (country charts), `SNAP#CHART#{suffix}` (YouTube Music charts), `SNAP#SPOT#{name}` (channel spotlights), `SNAP#CHAN#{name}` (trending-channel ranking), `VID#{videoId}` (per-video time series), `CVID#{chart}#{videoId}` (per-song chart time-series points), `REPORT#{kind}#{scope}` (LLM cache), `TAGS#ALL` (hourly AI tags). Sort key `TS#YYYY-MM-DDTHH` (UTC hour bucket). TTL attribute `expireAt`: 30 days for snapshots and video/chart points, 2 days for reports and tags.
- **Secrets Manager (`youtube-trends/app`)** -- `scripts/deploy.sh` pushes `YT_API_KEY` and `AWS_BEARER_TOKEN_BEDROCK` before `cdk deploy`; the stack references the secret by name, and ECS injects these API keys at container start. These API key values are not embedded in the template or image.

### Security Layer
- **ALB security group (`AlbSg`)** -- Inbound port 80 allowed only from the CloudFront origin-facing managed prefix list `pl-22a6434b` (ap-northeast-2).
- **`X-Origin-Verify` header** -- CloudFront attaches a fixed custom header; the ALB forwards only on an exact match and otherwise returns `403`. This blocks other customers' CloudFront distributions, which share the same prefix list. The `ORIGIN_VERIFY_TOKEN` value (or generated fallback) is embedded as a CloudFront custom-header and ALB listener literal in generated CloudFormation templates.
- **Non-root container** -- The runtime image creates user `app` and drops root before starting uvicorn.

## Full Architecture Diagram

```mermaid
flowchart TB
  User([Browser])
  YT([YouTube Data API v3])

  subgraph presentation[Presentation Layer]
    CF[CloudFront Dist<br/>static: cached / api: no cache]
    SPA[React SPA build<br/>index.html no-cache]
  end

  subgraph security[Security Layer]
    SG[AlbSg: CloudFront prefix list pl-22a6434b only]
    HDR[Listener rule: X-Origin-Verify match, else 403]
  end

  subgraph query[Query Layer]
    ALB[ALB :80]
    API[FastAPI on ECS Fargate ARM64 :8000<br/>non-root user app]
  end

  subgraph processing[Processing Layer]
    SCHED[APScheduler cron minute=0<br/>collect_all + AI tagging]
    LLM[Bedrock Converse / ConverseStream<br/>claude-sonnet-5-6, Bearer auth]
  end

  subgraph storage[Storage Layer]
    DDB[(DynamoDB TrendTable<br/>pk/sk, TTL expireAt)]
    SM[(Secrets Manager<br/>youtube-trends/app)]
  end

  User -->|HTTPS| CF
  CF -->|HTTP + X-Origin-Verify| SG --> ALB
  HDR --- ALB
  ALB --> API
  API --> SPA
  API -->|read| DDB
  API -->|on demand Converse + ConverseStream SSE relay, hourly cache| LLM
  SCHED -->|hourly fetch| YT
  SCHED -->|conditional write| DDB
  SCHED -->|tags: 1 Converse call per bucket| LLM
  SM -.->|inject at task start| API
```

## Data Flow Summary

```mermaid
flowchart LR
  subgraph collect[Collection path - hourly]
    SCHED[APScheduler] --> YT([YouTube API v3]) --> COLL[collect_all] --> DDB[(DynamoDB)]
    COLL --> TAG[ensure_tags AI tagging<br/>1 Bedrock Converse call per bucket] --> DDB
  end
  subgraph read[Read path - on request]
    Browser([Browser]) --> CF[CloudFront] --> ALB[ALB] --> API[FastAPI] --> DDB
    API -->|brief / report, cache miss| BR[Bedrock Converse / ConverseStream]
    API -->|SSE stream: step / delta / done| Browser
  end
```

## Infrastructure

### Deployment Region
- `ap-northeast-2` (Seoul). VPC has two modes: `existing` (lookup by `Name` tag, default `cc-on-bedrock-vpc`) and `new` (2 AZ + 1 NAT + DynamoDB gateway endpoint).

### CDK Constructs (`infra/stacks/service.py`, stack `YoutubeTrendsStack`)

| Construct | Resources | Description |
|-----------|-----------|-------------|
| `TrendTable` | DynamoDB table | `pk`/`sk`, `PAY_PER_REQUEST`, TTL `expireAt`, `RemovalPolicy.DESTROY` (capstone-scale cleanup) |
| `Cluster` / `Task` / `Service` | ECS Fargate | ARM64, 512 CPU / 1024 MiB, desired 1, deployment circuit breaker with rollback, image built from `backend/Dockerfile` with repo root as build context |
| `Alb` + `Http` listener | ALB, listener, target group | Default fixed `403`; priority-1 rule on `X-Origin-Verify` → port 8000, health check `/healthz`, deregistration delay 30s |
| `AlbSg` | Security group | Inbound 80 from CloudFront origin-facing prefix list only |
| `Dist` | CloudFront distribution | Default behavior cached; `/api/*` caching disabled, all methods, custom header `X-Origin-Verify` to origin |
| `AppSecret` | Secrets Manager reference | `from_secret_name_v2` — YouTube/Bedrock API keys pushed by `scripts/deploy.sh` and referenced without embedding their values |
| `CollectSuccessFilter` / `CollectionStalledAlarm` / `AlarmTopic` | Logs metric filter, CloudWatch alarm, SNS topic | `infra/stacks/monitoring.py` — emails `ALARM_EMAIL` when no hourly collection succeeds for 75 minutes, and on recovery ([runbook](runbooks/collection-alarm.md)) |

### Deployed Resources

- SiteUrl: `https://d2y73ug3aaah05.cloudfront.net` (first deployed 2026-08-04; exploration/comparison upgrade deployed 2026-09-13). The [deployment record](verification/2026-09-13-production-deployment.md) records an ECS image update with the existing AWS topology and site address retained.
- Stack outputs: `SiteUrl`, `AlbDns`, `TableName`, `ServiceName`

## Key Design Decisions

- **DynamoDB, not S3, for time series** -- Baseline lookups fall back through hour offsets (1→2→3→4h, 24→25→26h) as individual computed-key `GetItem`s; a key-value store answers these in single-digit ms without scans or Athena, and the `expireAt` TTL expires 30-day-old data with zero operational work.
- **`hours` cap 96 → 720 via downsampled reads (2026-08-18, [ADR-002](decisions/ADR-002-downsampled-range-reads.md))** -- Instead of paginating every hour bucket past 96h, `snapshots_sampled` point-reads buckets at `step = ceil(hours/96)` intervals, keeping read volume constant regardless of range. The accepted trade-off: `entered`/`exited` become deltas between adjacent sampled buckets — step-interval changes, not per-hour changes.
- **In-container scheduler + conditional write** -- APScheduler inside the API container avoids a separate Lambda/EventBridge deployment surface. Rolling deploys (100%/200%) briefly run two tasks; `attribute_not_exists(pk)` makes duplicate collection a silently-skipped no-op instead of corrupted double-writes.
- **Bearer auth for Bedrock** -- `backend/app/llm/bedrock.py` calls Converse/ConverseStream REST with `Authorization: Bearer`, without SigV4/boto3. `infra/stacks/service.py` grants no Bedrock permission to the ECS task role. This application does not grant account-level Bedrock access.
- **Hourly LLM cache** -- Source data changes only once per hour, so briefs/reports are cached per hour bucket in DynamoDB (TTL 2 days). A cache hit reuses the completed result for that (kind, scope, hour). The code does not serialize concurrent cache misses, so this is not a strict global invocation cap.
- **`index.html` no-cache** -- Hashed assets are immutable and safely cached by CloudFront, but a stale `index.html` after redeploy would reference deleted hashed assets and break the site; forcing revalidation on `index.html` alone keeps caching benefits without that failure mode.
- **`/healthz` touches no dependencies** -- The ALB health check verifies process liveness only, so a DynamoDB outage degrades responses instead of triggering a task-replacement storm.
- **Hash URL state + localStorage personalization (2026-09-07, [ADR-003](decisions/ADR-003-hash-url-state-and-local-personalization.md))** -- Screen, topic and hero selection live in `location.hash`, so deep links and back/forward work with no router dependency and no change to the server-side SPA fallback or CloudFront caching (the fragment is never sent to the origin). Bookmarks and the last-visit baseline stay in the browser's localStorage — no accounts, no sync, no new table — matching the unauthenticated, read-only service model; the accepted trade-off is per-device state.
- **Source-aware discovery/comparison (2026-09-13, [ADR-004](decisions/ADR-004-source-aware-discovery-and-comparison.md))** -- Filter by source before deduplicating videos. Ordinary-video history represents KR overall trending; music history belongs to the selected `chartId`. A song on two charts is two comparison selections. Missing hours remain null, observed zero and negative corrections are preserved, and gain uses the first view observation in the selected window; one observation leaves gain unknown. Existing history APIs, hash state and local bookmarks support the workflow without new backend endpoints, storage keys or collection paths. Regional current ranks do not imply regional history, and saved metadata does not create observations.

## Operations

- Frontend runtime: Node.js 22.12+ on the 22 line, the 24 line, or 26+ (`^22.12.0 || ^24.0.0 || >=26.0.0`); root `.nvmrc` and Docker select 22. In `frontend/`, run `npm run typecheck`, `npm run test`, `npm run lint`, `npm run build` and `npm run test:e2e`. Setup: [onboarding](onboarding.md).
- CDK synthesis: in `infra/`, run `npx aws-cdk@2 synth --quiet` to avoid printing the template's origin-verification header. Generated `cdk.out` still contains the value; keep it Git-ignored and protect access to the artifacts.
- Playwright builds the production bundle and runs desktop/mobile Chromium against deterministic mock APIs on a fresh preview server (port 4317, overridable with `E2E_PORT`). It needs no API credentials and blocks service workers; installed-PWA/cache behavior and physical iOS Safari require separate checks.
- Evidence: [2026-09-13 development verification](verification/2026-09-13-workspace-upgrade.md) and [production deployment/live verification](verification/2026-09-13-production-deployment.md). Test totals and execution outcomes belong in these dated records.
- Deployment: `./scripts/deploy.sh` (secret push → tests → frontend gate → `npx aws-cdk@2 deploy` → smoke). See runbooks in [docs/runbooks/](runbooks/).
- The deployment script runs pytest, `npx tsc --noEmit`, Vitest and the frontend build; lint and Playwright are separate checks.
- Smoke test: `./scripts/smoke.sh <SiteUrl>`
- Incident response and other procedures: see [docs/runbooks/](runbooks/) (create from [docs/runbooks/.template.md](runbooks/.template.md)).
- Architectural decisions: record in [docs/decisions/](decisions/) using [docs/decisions/.template.md](decisions/.template.md).

---

<a id="한국어"></a>

# 한국어

## 시스템 개요

YouTube Trends는 단일 컨테이너 풀스택 서비스다. ECS Fargate(ARM64) 태스크 하나에서 FastAPI가 빌드된 React SPA와 `/api`를 서빙한다. SPA는 홈·영상 탐색·비교 분석·시계열 추이·점유율/리포트의 다섯 화면이다. 프로세스 내 APScheduler가 시간별 랭킹을 단일 DynamoDB 테이블에 저장한 뒤 선택적 AI 태깅을 실행한다. 탐색·관심 보관함·비교는 기존 홈·이력 API를 재사용한다.

CloudFront가 인터넷 페이싱 ALB 앞에 서며, 관리형 prefix list와 `X-Origin-Verify`로 접근을 제한한다. `GET /api/home`은 피드를 조합하고 `POST /api/quiz`는 LLM 호출 없이 결정적 추천을 제공한다. 요청 시 생성하는 브리핑·리포트는 Bedrock Converse REST(`global.anthropic.claude-sonnet-5-6`, 서울 엔드포인트, Bearer 인증)를 호출하고 DynamoDB에 시간별로 캐시한다. `GET /api/brief/stream`은 ConverseStream 출력을 SSE로 전달한다.

주 흐름은 두 가지다. 시간별 수집(스케줄러 → YouTube Data API v3 → DynamoDB 조건부 쓰기, 이어서 AI 태깅 단계 → Bedrock Converse → DynamoDB)과 조회(브라우저 → CloudFront → ALB → FastAPI → DynamoDB — 홈 화면은 `/api/home` 조합 엔드포인트를 거친다 — LLM 엔드포인트는 추가로 Bedrock 호출)다.

## 구성 요소

### Presentation 레이어

- **CloudFront Distribution(`Dist`)** -- 사이트 전체를 HTTPS로 서빙한다. 기본 동작은 해시 자산용 `CACHING_OPTIMIZED`, `/api/*` 동작은 `CACHING_DISABLED` + `ALL_VIEWER_EXCEPT_HOST_HEADER`이며 모든 메서드를 허용한다.
- **React SPA(`frontend/`)** -- React 19 + Vite + TypeScript다. 해시 라우트는 홈(`#/`), 탐색(`#/explore`), 비교(`#/compare`), 영상/음악 시계열(`#/series`), 점유율/AI 리포트(`#/trends`)다. 홈은 히어로·주제 사이드바·인사이트·순위 스파크라인·개인화 행을 유지한다. 탐색은 초성 검색·복합 필터·출처별 정렬·카드/표·24개 단위 페이지를 제공한다. 데스크톱 링크와 모바일 하단 메뉴로 이동한다.
- **브라우저 상태** -- `src/router.ts`는 기존 주제/히어로 링크(`#/topic/<rowKey>`, `v`, `m`, `c`)를 유지하고 탐색 조건과 비교 선택·기간·지표를 해시에 담는다. 비교는 최대 4개 `{videoId, chartId}` 쌍을 화면 간 유지하며 24/168/720시간과 조회수/첫 관측 대비 증가/순위를 제공한다. 보관함은 `#/explore?saved=1`로 열고 최대 50개 저장 영상·테마·방문 기준은 기존 localStorage 키 `yt-bookmarks`, `yt-theme`, `yt-seen`을 사용한다. 저장 실패는 안내와 함께 세션 메모리로 폴백한다. 목록 밖 영상은 현재 수치를 만들지 않고 저장 정보만 복원하며, 보관함 링크 공유는 저장 목록을 전송하지 않는다.
- **요청 수명** -- `src/api.ts`는 AbortSignal과 GET 20초/POST 120초 제한 시간을 지원하며 본문 읽기까지 제한한다. `useHomeFeed`는 초기 조회 후 표시 중인 온라인 탭에서만 `/api/home`을 60초 간격으로 폴링하고 탭 복귀·재연결 때 갱신한다. 동시 요청 병합·이전 작업 취소·늦은 응답 차단을 적용하고 갱신 실패 시 성공 데이터를 유지한다. `useComparison`은 이력별 요청과 재시도를 격리한다. 브리핑 SSE는 자체 취소·세대 가드를 쓰며 JSON 제한 시간의 적용 대상이 아니다.
- **CSV** -- 탐색은 필터 결과 전체를, 비교는 출처 ID·UTC 시각·결측 버킷을 포함한 로드된 이력을 내보낸다. `src/csv.ts`가 UTF-8 BOM·인용·수식 입력 방어·결측값 빈 셀 처리를 제공한다.
- **전달·PWA** -- 서브 화면·모달·선택 추이는 `React.lazy`, `Suspense`, 오류 경계를 사용하고 recharts/react-markdown을 홈 초기 번들에서 분리한다. 화면 아래 행은 지연 렌더한다. 검색·토스트·오프라인 안내·CSS 변수 테마 10종을 유지한다. Docker가 빌드한 SPA를 FastAPI가 `/srv/static`에서 서빙하며 `index.html`, `sw.js`, `manifest.webmanifest`에 `Cache-Control: no-cache`를 반환한다. 서비스 워커는 자산/아이콘을 캐시하고 문서는 network-first로 처리하며 `/api/*`는 캐시하지 않는다. 열지 않은 지연 청크의 오프라인 사용은 보장하지 않는다. 상세는 [프론트](reference/frontend.md)와 [UI](reference/ui.md)를 따른다.

### Query 레이어
- **ALB(`Alb`)** -- 인터넷 페이싱이며 리스너 기본 동작은 고정 `403`이다. priority 1 규칙이 올바른 `X-Origin-Verify` 헤더를 가진 요청만 타깃 그룹(컨테이너 포트 8000, 헬스체크 `/healthz`)으로 전달한다.
- **FastAPI 앱(`backend/app/`)** -- `trending`, `videos`, `trends`, `brief`, `home`, `charts` 라우터로 구성된다(`home` 라우터가 조합 엔드포인트 `GET /api/home` — 정의 순서의 Top30 분야 분포 `categoryShares`와 top10 상위 10개 카드의 6시간 `rankHistory` 포함 — 과 결정적 `POST /api/quiz`를 서빙한다). `GET /api/brief/stream`은 LLM 브리핑을 SSE로 스트리밍한다: Bedrock converse-stream(AWS eventstream 바이너리 프레임 직접 파싱 — boto3 미사용)을 호출해 토큰을 `step`/`delta`/`done`/`error` 이벤트로 브라우저까지 끝까지 릴레이하고, 완결된 스트림만 시간 캐시에 저장한다. `GET /api/trends/categories`는 `hours` 2~720을 받는다: 96h까지는 전 버킷 Query, 초과 시 `snapshots_sampled`로 전환한다 — `step = ceil(hours/96)` 시간 간격 `GetItem` 다운샘플이며, 앵커 버킷 결손 시 1시간씩 후퇴 탐색하고, 간격을 응답의 `stepHours`로 알린다. 모든 오류는 `{"error": 한국어 메시지}` + 4xx/5xx 계약을 따른다(FastAPI 기본 422 detail 배열은 400으로 대체). catch-all 라우트가 SPA를 서빙하고 미등록 `/api/*` 경로에는 `404`를 반환한다.

### Processing 레이어
- **APScheduler 수집기(`backend/app/collector/`)** -- `BackgroundScheduler`가 UTC 매시 정각에 `collect_all`을 실행한다. 전체 Top 30을 먼저 수집하고(실패 시 사이클 전체 중단), 8개 카테고리 Top 20은 카테고리 단위로 폴백한다 — 미지원/실패 카테고리는 전체 목록에서 파생하고 `degraded`로 표시한다. 이어서 국가별 Top 20(미/일/영/인 — 실패한 국가만 건너뜀), YouTube Music 공식 차트 5종(`app/charts.py` `MUSIC_CHARTS`, 스코프 `chart-{suffix}` — 재생목록 순서가 곧 차트 순위, 차트별 실패 격리. 차트 스냅샷 저장 직후 곡별 포인트(`CVID#`, `put_chart_points`)를 batch 적재해 장기 추이를 지원한다), 채널 스포트라이트(`app/spotlights.py` `SPOTLIGHTS` — aws/anthropic/openai, 스코프 `spot-{suffix}`, uploads 재생목록 경로의 조회수 랭킹, 채널별 격리), 급상승 채널 랭킹(`chan-top` — 전체 목록의 채널 id로 `channels_stats` 후 합산 급상승 조회수 정렬)을 수집한다. 스냅샷은 `attribute_not_exists(pk)` 조건부 쓰기라 동시 태스크가 이중 기록할 수 없다. 매시 수집 사이클 뒤에는 AI 태깅 단계(`backend/app/tagging.py`, `ensure_tags`)가 이어진다 — 시간 버킷당 Bedrock Converse 1콜로 전체 스냅샷에 주제/연령/무드 태그를 부여하며, 멱등이고(태그가 이미 있으면 no-op) Bedrock 토큰 미설정 시 전체를 건너뛰며 실패 시 저장 없이 다음 사이클에 재시도한다. 기동 직후에도 같은 태깅이 1회 실행된다.
- **Bedrock LLM(`backend/app/llm/`)** -- `ap-northeast-2` 엔드포인트의 `global.anthropic.claude-sonnet-5-6`에 `Authorization: Bearer`로 Converse REST를 직접 호출한다(SigV4/boto3 미사용). 토큰 미설정은 `LlmDisabled` → `503`, 상류 실패는 상류 상태 코드를 담아 `502`로 매핑된다.

### Storage 레이어
- **시간별 LLM 캐시** -- 완료된 브리핑·리포트를 (kind, scope, 시간 버킷) 기준으로 DynamoDB에 캐시한다(TTL 2일). 캐시 적중은 결과를 재사용하지만 동시 캐시 미스를 직렬화하지 않으므로 전역 호출 횟수의 엄격한 상한은 아니다.
- **Secrets Manager(`youtube-trends/app`)** -- `scripts/deploy.sh`가 `cdk deploy` 전에 `YT_API_KEY`와 `AWS_BEARER_TOKEN_BEDROCK`을 push하고, 스택은 시크릿을 이름으로 참조하며 ECS가 컨테이너 기동 시 이 API 키를 주입한다. 이 API 키 값은 템플릿과 이미지에 포함하지 않는다.

### Security 레이어
- **ALB 보안 그룹(`AlbSg`)** -- 인바운드 80 포트를 CloudFront origin-facing 관리형 prefix list `pl-22a6434b`(ap-northeast-2)에만 허용한다.
- **`X-Origin-Verify` 헤더** -- CloudFront가 고정 커스텀 헤더를 부착하고, ALB는 정확히 일치할 때만 전달하며 그 외에는 `403`을 반환한다. 같은 prefix list를 공유하는 타 고객의 CloudFront 배포를 차단하는 2중 방어다. `ORIGIN_VERIFY_TOKEN` 값 또는 미설정 시 생성한 값은 CloudFront 커스텀 헤더와 ALB 리스너의 리터럴로 생성된 CloudFormation 템플릿에 포함된다.
- **비루트 컨테이너** -- 런타임 이미지가 `app` 사용자를 생성하고 root 권한을 내려놓은 뒤 uvicorn을 시작한다.

## 전체 아키텍처 다이어그램

```mermaid
flowchart TB
  User([Browser])
  YT([YouTube Data API v3])

  subgraph presentation[Presentation Layer]
    CF[CloudFront Dist<br/>static: cached / api: no cache]
    SPA[React SPA build<br/>index.html no-cache]
  end

  subgraph security[Security Layer]
    SG[AlbSg: CloudFront prefix list pl-22a6434b only]
    HDR[Listener rule: X-Origin-Verify match, else 403]
  end

  subgraph query[Query Layer]
    ALB[ALB :80]
    API[FastAPI on ECS Fargate ARM64 :8000<br/>non-root user app]
  end

  subgraph processing[Processing Layer]
    SCHED[APScheduler cron minute=0<br/>collect_all + AI tagging]
    LLM[Bedrock Converse / ConverseStream<br/>claude-sonnet-5-6, Bearer auth]
  end

  subgraph storage[Storage Layer]
    DDB[(DynamoDB TrendTable<br/>pk/sk, TTL expireAt)]
    SM[(Secrets Manager<br/>youtube-trends/app)]
  end

  User -->|HTTPS| CF
  CF -->|HTTP + X-Origin-Verify| SG --> ALB
  HDR --- ALB
  ALB --> API
  API --> SPA
  API -->|read| DDB
  API -->|on demand Converse + ConverseStream SSE relay, hourly cache| LLM
  SCHED -->|hourly fetch| YT
  SCHED -->|conditional write| DDB
  SCHED -->|tags: 1 Converse call per bucket| LLM
  SM -.->|inject at task start| API
```

## 데이터 흐름 요약

```mermaid
flowchart LR
  subgraph collect[Collection path - hourly]
    SCHED[APScheduler] --> YT([YouTube API v3]) --> COLL[collect_all] --> DDB[(DynamoDB)]
    COLL --> TAG[ensure_tags AI tagging<br/>1 Bedrock Converse call per bucket] --> DDB
  end
  subgraph read[Read path - on request]
    Browser([Browser]) --> CF[CloudFront] --> ALB[ALB] --> API[FastAPI] --> DDB
    API -->|brief / report, cache miss| BR[Bedrock Converse / ConverseStream]
    API -->|SSE stream: step / delta / done| Browser
  end
```

## 인프라

### 배포 리전
- `ap-northeast-2`(서울). VPC는 2모드다: `existing`(`Name` 태그 조회, 기본 `cc-on-bedrock-vpc`)과 `new`(2 AZ + NAT 1 + DynamoDB 게이트웨이 엔드포인트).

### CDK Construct (`infra/stacks/service.py`, 스택 `YoutubeTrendsStack`)

| Construct | 리소스 | 설명 |
|-----------|--------|------|
| `TrendTable` | DynamoDB 테이블 | `pk`/`sk`, `PAY_PER_REQUEST`, TTL `expireAt`, `RemovalPolicy.DESTROY`(캡스톤 규모 — 정리 편의 우선) |
| `Cluster` / `Task` / `Service` | ECS Fargate | ARM64, 512 CPU / 1024 MiB, desired 1, 배포 서킷 브레이커 + 롤백, 이미지는 저장소 루트를 컨텍스트로 `backend/Dockerfile`에서 빌드 |
| `Alb` + `Http` 리스너 | ALB, 리스너, 타깃 그룹 | 기본 고정 `403`; priority 1 규칙이 `X-Origin-Verify` 일치 시 8000 포트로 전달, 헬스체크 `/healthz`, 등록 해제 지연 30초 |
| `AlbSg` | 보안 그룹 | 인바운드 80을 CloudFront origin-facing prefix list에만 허용 |
| `Dist` | CloudFront 배포 | 기본 동작 캐시; `/api/*`는 캐시 비활성 + 전체 메서드 허용, 오리진에 `X-Origin-Verify` 커스텀 헤더 부착 |
| `AppSecret` | Secrets Manager 참조 | `from_secret_name_v2` — YouTube/Bedrock API 키는 `scripts/deploy.sh`가 push하며 값을 삽입하지 않고 참조 |
| `CollectSuccessFilter` / `CollectionStalledAlarm` / `AlarmTopic` | Logs 지표 필터, CloudWatch 경보, SNS 토픽 | `infra/stacks/monitoring.py` — 정각 수집이 75분 동안 성공하지 못하면 `ALARM_EMAIL`로 알리고 복구되면 다시 알린다([런북](runbooks/collection-alarm.md)) |

### 배포된 리소스

- SiteUrl: `https://d2y73ug3aaah05.cloudfront.net` (2026-08-04 최초 배포, 2026-09-13 탐색·비교 업그레이드 배포). [배포 기록](verification/2026-09-13-production-deployment.md)에 따르면 기존 AWS 구성과 사이트 주소를 유지하고 ECS 이미지를 갱신했다.
- 스택 출력: `SiteUrl`, `AlbDns`, `TableName`, `ServiceName`

## 핵심 설계 결정

- **시계열 저장소로 S3가 아닌 DynamoDB 채택** -- 기준 스냅샷 조회는 시간 오프셋(1→2→3→4h, 24→25→26h)을 계산된 키로 개별 `GetItem` 폴백한다. 키-값 저장소는 스캔이나 Athena 없이 한 자릿수 ms로 응답하고, `expireAt` TTL이 30일 지난 데이터를 운영 작업 없이 자동 만료시킨다.
- **`hours` 캡 96 → 720 다운샘플 전환(2026-08-18, [ADR-002](decisions/ADR-002-downsampled-range-reads.md))** -- 96h 초과 범위를 전 버킷 페이지네이션으로 읽는 대신 `snapshots_sampled`가 `step = ceil(hours/96)` 간격 버킷만 점조회해, 읽기량이 기간과 무관하게 상수로 유지된다. 수용한 트레이드오프: `entered`/`exited`가 인접 샘플 버킷 간 변화량이 된다 — 시간당 변화가 아니라 step 간격 변화다.
- **컨테이너 내 스케줄러 + 조건부 쓰기** -- API 컨테이너 내부의 APScheduler는 별도 Lambda/EventBridge 배포 표면을 없앤다. 롤링 배포(100%/200%) 중 태스크가 잠시 2개가 되는데, `attribute_not_exists(pk)` 조건부 쓰기가 중복 수집을 손상된 이중 기록이 아니라 조용히 건너뛰는 no-op으로 만든다.
- **Bedrock Bearer 인증** -- `backend/app/llm/bedrock.py`는 SigV4/boto3 없이 `Authorization: Bearer`로 Converse/ConverseStream REST를 호출한다. `infra/stacks/service.py`는 ECS 태스크 롤에 Bedrock 권한을 부여하지 않는다. 이 앱은 계정 수준의 Bedrock 사용 권한을 부여하지 않는다.
- **시간별 LLM 캐시** -- 완료된 브리핑·리포트를 (kind, scope, 시간 버킷) 기준으로 DynamoDB에 캐시한다(TTL 2일). 캐시 적중은 결과를 재사용하지만 동시 캐시 미스를 직렬화하지 않으므로 전역 호출 횟수의 엄격한 상한은 아니다.
- **`index.html` no-cache** -- 해시 자산은 불변이라 CloudFront 캐시가 안전하지만, 재배포 후 낡은 `index.html`이 남으면 사라진 해시 자산을 참조해 사이트가 깨진다. `index.html`만 재검증을 강제해 캐시 이점을 유지하면서 이 실패 모드를 제거한다.
- **`/healthz`는 외부 의존에 접근하지 않음** -- ALB 헬스체크는 프로세스 생존만 확인하므로, DynamoDB 장애 시 응답이 열화될 뿐 태스크 교체 폭풍이 일어나지 않는다.
- **해시 URL 상태 + localStorage 개인화(2026-09-07, [ADR-003](decisions/ADR-003-hash-url-state-and-local-personalization.md))** -- 화면·주제·히어로 선택이 `location.hash`에 있어 라우터 의존성 없이, 서버 측 SPA 폴백이나 CloudFront 캐시 변경 없이 딥링크와 뒤로/앞으로가 동작한다(프래그먼트는 오리진으로 전송되지 않는다). 관심 영상과 지난 방문 기준은 브라우저 localStorage에 남는다 — 계정·동기화·새 테이블이 없어 무인증 읽기 전용 서비스 모델과 맞는다. 수용한 트레이드오프는 기기 단위 상태다.
- **출처를 보존하는 탐색·비교(2026-09-13, [ADR-004](decisions/ADR-004-source-aware-discovery-and-comparison.md))** -- 출처를 먼저 고른 뒤 영상을 유일화한다. 일반 영상 이력은 한국 전체 급상승, 음악 이력은 선택한 `chartId` 기준이다. 같은 곡도 차트가 다르면 별개 비교 선택이다. 미관측 시간은 null이며 실측 0과 음수 정정을 보존한다. 증가량은 조회 창의 첫 조회수 관측 기준이고 관측 한 번으로는 계산하지 않는다. 기존 이력 API·해시 상태·로컬 북마크를 재사용하며 새 백엔드 엔드포인트·저장 키·수집 경로를 추가하지 않는다. 국가별 현재 순위가 국가별 이력을 뜻하지 않으며 저장 정보로 관측값을 만들지 않는다.

## 운영

- 프론트 실행 환경은 Node.js 22 계열의 22.12 이상, 24 계열 또는 26 이상이다(`^22.12.0 || ^24.0.0 || >=26.0.0`). 루트 `.nvmrc`와 Docker는 22를 선택한다. `frontend/`에서 `npm run typecheck`, `npm run test`, `npm run lint`, `npm run build`, `npm run test:e2e`를 실행한다. 준비 절차는 [온보딩](onboarding.md)을 따른다.
- CDK 합성은 `infra/`에서 `npx aws-cdk@2 synth --quiet`로 실행해 템플릿의 오리진 검증 헤더가 출력되지 않게 한다. 생성된 `cdk.out`에는 값이 남으므로 Git 제외를 유지하고 산출물 접근을 보호한다.
- Playwright는 프로덕션 번들을 빌드하고 새 preview 서버에서 결정적 모의 API로 데스크톱/모바일 Chromium을 검증한다. 기본 포트 4317은 `E2E_PORT`로 바꾼다. API 자격 증명은 필요 없고 서비스 워커는 차단한다. 설치형 PWA·캐시 동작과 실제 iOS Safari는 별도 검증 대상이다.
- 근거는 [2026-09-13 개발 검증](verification/2026-09-13-workspace-upgrade.md)과 [프로덕션 배포·라이브 검증](verification/2026-09-13-production-deployment.md)이다. 테스트 개수와 실행 결과는 날짜별 기록에서 관리한다.
- 배포: `./scripts/deploy.sh` (시크릿 push → 테스트 → 프론트 게이트 → `npx aws-cdk@2 deploy` → 스모크). 런북은 [docs/runbooks/](runbooks/) 참고.
- 배포 스크립트는 pytest·`npx tsc --noEmit`·Vitest·프론트 빌드를 실행하며 린트와 Playwright는 별도로 실행한다.
- 스모크 테스트: `./scripts/smoke.sh <SiteUrl>`
- 장애 대응 등 운영 절차: [docs/runbooks/](runbooks/)에서 관리한다([docs/runbooks/.template.md](runbooks/.template.md)로 작성).
- 아키텍처 결정 기록: [docs/decisions/](decisions/)에 [docs/decisions/.template.md](decisions/.template.md)로 기록한다.

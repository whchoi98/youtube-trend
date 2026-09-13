# Infrastructure / 인프라 구현 상세

[![English](https://img.shields.io/badge/Language-English-blue)](#english)
[![한국어](https://img.shields.io/badge/Language-한국어-red)](#korean)

<a id="english"></a>
## English

### 1. Overview
Container runtime and deployment pipeline. A multi-stage Docker build bundles the Vite-built SPA and the FastAPI backend into a single ARM64 image, which runs on ECS Fargate; `scripts/deploy.sh` drives the full path from secret push through CDK deploy to post-deploy smoke checks.

### 2. Components
| Component | Path | Purpose |
|---|---|---|
| Multi-stage Dockerfile | `backend/Dockerfile` | Stage 1 `node:22-slim` builds the frontend; stage 2 `python:3.12-slim` runs uvicorn as non-root user `app` with `STATIC_DIR=/srv/static`. Build context is the repository root |
| Deploy script | `scripts/deploy.sh` | Checks `.env` (exists, not git-tracked), pushes secrets to Secrets Manager, runs test gates (pytest, TypeScript, Vitest and build), then `npx aws-cdk@2 deploy` and smoke |
| Smoke script | `scripts/smoke.sh` | Post-deploy status-code checks against `<SiteUrl>`: healthz, SPA index, API contract (400/404), brief status recorded as INFO only |
| App factory and SPA serving | `backend/app/main.py` | `create_app` factory, `/healthz` (no external dependency), static mount plus SPA catch-all with path-traversal guard and `no-cache` on `index.html`, `sw.js`, and `manifest.webmanifest` |
| Hourly collector scheduling | `backend/app/main.py` | Lifespan starts an APScheduler cron job (`minute=0`, `hourly-collect`); SIGTERM shuts it down with `wait=False` so drain is never blocked |

The 2026-09-13 rollout updated the existing stack to task revision 19 with only the application image changed. The new asset, ECS/ALB health and live browser flows were verified. `.dockerignore` excludes nested node_modules, Playwright artifacts and `.env` from the build context.

### 3. Key Decisions
- Single container serves both SPA and API — no separate S3 static hosting, so one deploy unit and one origin.
- ARM64 native build: the build host is aarch64 and CDK passes `platform=None`, avoiding emulation.
- `/healthz` checks process liveness only; DynamoDB outages must not trigger ECS task replacement storms.
- `index.html` is served with `Cache-Control: no-cache` — CloudFront's 24h TTL would otherwise pin a stale index referencing deleted hashed assets after redeploy. `sw.js` and `manifest.webmanifest` get the same header for the same reason (`backend/app/main.py`): a service worker pinned by the 24h cache would delay PWA updates by up to a day.
- Container runs as non-root user `app`; uvicorn is started via `--factory` with `dev_app` reading `Settings.from_env()`.

### 4. Code Pointers
- `backend/Dockerfile` — two-stage build; frontend `dist/` is copied to `/srv/static`
- `scripts/deploy.sh` — end-to-end deploy pipeline including verification gates
- `scripts/smoke.sh` — endpoint contract checks (`check` helper, connection failure handled as 000)
- `backend/app/main.py` — `create_app`, lifespan scheduler, SPA catch-all

### 5. Cross-references
- Related modules: `backend/`, `frontend/`, `scripts/`
- Related ADRs: [home composition](../decisions/ADR-001-trend-radar-single-page-redesign.md), [workspace](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- Related runbook: [production deployment](../runbooks/deploy-production.md); latest [deployment evidence](../verification/2026-09-13-production-deployment.md)
- Related layers: [iac.md](iac.md), [security.md](security.md), [api.md](api.md)

<a id="korean"></a>
## 한국어

### 1. 개요
컨테이너 런타임과 배포 파이프라인 계층이다. Docker 멀티스테이지 빌드로 Vite 빌드 산출물(SPA)과 FastAPI 백엔드를 단일 ARM64 이미지로 묶어 ECS Fargate에서 구동하며, `scripts/deploy.sh`가 시크릿 push부터 CDK 배포·스모크 검증까지 전 과정을 주도한다.

### 2. 구성요소
| 구성요소 | 경로 | 목적 |
|---|---|---|
| 멀티스테이지 Dockerfile | `backend/Dockerfile` | 스테이지 1 `node:22-slim`에서 프론트 빌드, 스테이지 2 `python:3.12-slim`에서 non-root 사용자 `app`으로 uvicorn 실행(`STATIC_DIR=/srv/static`). 빌드 컨텍스트는 저장소 루트다 |
| 배포 스크립트 | `scripts/deploy.sh` | `.env` 검사(존재·비추적) → Secrets Manager push → 검증 게이트(pytest, TypeScript, Vitest, 빌드) → `npx aws-cdk@2 deploy` → 스모크 순으로 실행한다 |
| 스모크 스크립트 | `scripts/smoke.sh` | 배포 후 `<SiteUrl>` 대상 상태 코드 검증. healthz, SPA index, API 계약(400/404)을 확인하고 brief는 INFO로만 기록한다 |
| 앱 팩토리·SPA 서빙 | `backend/app/main.py` | `create_app` 팩토리, 외부 의존 없는 `/healthz`, 정적 마운트와 SPA catch-all(경로 traversal 가드, `index.html`·`sw.js`·`manifest.webmanifest` no-cache) |
| 시간별 수집 스케줄링 | `backend/app/main.py` | lifespan에서 APScheduler cron(`minute=0`, `hourly-collect`) 기동. SIGTERM 시 `wait=False`로 종료해 drain을 막지 않는다 |

2026-09-13 기존 스택을 태스크 정의 19로 갱신했으며 템플릿 변경은 앱 이미지뿐이었다. 새 자산·ECS/ALB 상태와 실제 브라우저 동작을 검증했다. `.dockerignore`는 중첩 node_modules, Playwright 산출물과 `.env`를 빌드 컨텍스트에서 제외한다.

### 3. 주요 결정
- 단일 컨테이너가 SPA와 API를 함께 서빙한다 — 별도 S3 정적 호스팅 없이 배포 단위와 오리진을 하나로 유지한다.
- ARM64 네이티브 빌드: 빌드 호스트가 aarch64이므로 CDK가 `platform=None`으로 에뮬레이션 없이 빌드한다.
- `/healthz`는 프로세스 생존만 확인한다 — DynamoDB 장애가 ECS 태스크 교체 폭풍으로 번지지 않게 한다.
- `index.html`은 `Cache-Control: no-cache`로 서빙한다 — CloudFront 24h TTL이 낡은 index를 붙잡으면 재배포 후 사라진 해시 자산 참조로 사이트가 깨진다. `sw.js`·`manifest.webmanifest`도 같은 근거로 같은 헤더를 받는다(`backend/app/main.py`) — 서비스 워커가 24h 캐시에 붙잡히면 PWA 업데이트가 최대 하루 지연된다.
- 컨테이너는 non-root 사용자 `app`으로 실행하고, uvicorn은 `--factory`로 `dev_app`(`Settings.from_env()`)을 기동한다.

### 4. 코드 포인터
- `backend/Dockerfile` — 2스테이지 빌드, 프론트 `dist/`를 `/srv/static`으로 복사
- `scripts/deploy.sh` — 검증 게이트 포함 end-to-end 배포 파이프라인
- `scripts/smoke.sh` — 엔드포인트 계약 검사(`check` 헬퍼, 연결 실패는 000 처리)
- `backend/app/main.py` — `create_app`, lifespan 스케줄러, SPA catch-all

### 5. 상호 참조
- 관련 모듈: `backend/`, `frontend/`, `scripts/`
- 관련 ADR: [홈 조합](../decisions/ADR-001-trend-radar-single-page-redesign.md), [워크스페이스](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- 관련 런북: [프로덕션 배포](../runbooks/deploy-production.md), 최신 [배포 검증](../verification/2026-09-13-production-deployment.md)
- 관련 레이어: [iac.md](iac.md), [security.md](security.md), [api.md](api.md)

Last updated: 2026-09-13

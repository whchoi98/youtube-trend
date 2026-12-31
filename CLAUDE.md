# Project Context

## Overview

YouTube Trends — YouTube KR 급상승 동영상을 수집·분석하는 서비스다. 넷플릭스형 홈(히어로 빌보드·가로 스트립 행·인사이트 칩·테마 10종·좌측 사이드바 주제 TOP 20 뷰), 전체 Top30/분야별 Top20(8개 카테고리), 조회수 급증 행, 국가별 랭킹(미·일·영·인 Top20), YouTube Music 공식 차트 5종, 지금 뜨는 채널 랭킹(구독자·총조회 결합), 채널 스포트라이트(AWS·Anthropic·OpenAI, 맨 하단), 오늘 첫 진입·순위 역주행 행, AI 태깅 기반 주제·무드 행, 취향 퀴즈 추천, 추이 분석(영상·YouTube Music 차트 시계열, 카테고리 점유율), LLM 브리핑/추이 리포트(SSE 스트리밍 + 마크다운 렌더)를 제공한다. 화면·주제·선택 영상은 해시 URL(`#/series`, `#/topic/<rowKey>`, `?v=<videoId>[&m=1][&c=<chartId>]`)에 실려 뒤로가기·새로고침·링크 공유가 동작하고, 전역 검색(초성 지원)·관심 영상(북마크)·지난 방문 이후 새로 뜬 영상 행·공유(Web Share/클립보드)·토스트·오프라인 배너·오류 경계·스켈레톤 로딩·분야 분포 바·TOP 10 순위 스파크라인을 갖추며, 서브 화면·모달은 코드 분할로 지연 로드한다. 아이폰/아이패드 홈 화면 설치형 PWA(매니페스트 + 보수적 서비스 워커)를 지원한다.

라이브: https://d2y73ug3aaah05.cloudfront.net (2026-08-04 최초 배포, 2026-12-31 최근 재배포 — [배포 기록](docs/verification/2026-12-31-collection-alarm-deployment.md))

2026-09-13 워크스페이스 업그레이드: 영상 탐색(`#/explore`)의 초성·복합 필터/정렬·카드/표·페이지·CSV, 관심 보관함(`saved=1`), 최대 4편 비교(`#/compare`, 조회수/첫 관측 대비 증가/순위), 출처·기간을 보존하는 공유 링크와 모바일 하단 메뉴를 추가했다. 홈 API 갱신은 표시 중인 온라인 탭에서 실행하고, 실패 시 기존 데이터와 저장 정보를 유지한다. 상세는 `frontend/CLAUDE.md`와 ADR-004를 따른다.

## Tech Stack

- Backend: Python 3.12 + FastAPI (`backend/` — pytest 154개, venv는 `backend/.venv`)
- Frontend: React 19 + Vite + TypeScript (`frontend/` — recharts, react-markdown + remark-gfm, PWA, Vitest 단위 테스트 + Playwright 브라우저 회귀 테스트)
- IaC: AWS CDK Python (`infra/` — 스택 `YoutubeTrendsStack`, VPC existing/new 2모드)
- Container: Docker 멀티스테이지 (`backend/Dockerfile`, 빌드 컨텍스트 = 저장소 루트)
- Data: DynamoDB 단일 테이블 (pk/sk, TTL 30일)
- LLM: Bedrock `global.anthropic.claude-sonnet-5-6` (서울 엔드포인트, Bearer 인증 — SigV4/IAM 금지)
- Runtime: ECS Fargate ARM64 + ALB (prefix SG `pl-22a6434b` + `X-Origin-Verify` 헤더) + CloudFront

## Project Structure

```text
backend/            - FastAPI 앱 + 테스트
  app/api/          - 라우터 (trending, trends, videos, brief, home, charts, deps)
  app/collector/    - YouTube API 수집 (youtube.py, run.py)
  app/llm/          - Bedrock 호출·프롬프트 (bedrock.py, prompts.py)
  app/store/        - DynamoDB 접근 (table.py, keys.py — 키 규칙 단일 정의)
  app/derive.py     - 파생 지표 계산
  app/aggregate.py  - 카테고리 집계
  app/home.py       - 홈 행 구성·인사이트·퀴즈 추천 (순수 로직)
  app/regions.py    - 국가별 랭킹 대상(미·일·영·인)과 행 제목
  app/charts.py     - YouTube Music 공식 차트 5종 정의(재생목록 id·제목)
  app/spotlights.py - 채널 스포트라이트 3종 정의(AWS·Anthropic·OpenAI 핸들·제목)
  app/tagging.py    - 수집 후 AI 태깅 파이프라인 (버킷당 Bedrock 1콜, 멱등)
  tests/            - pytest 154개 (moto 기반)
frontend/           - React SPA (로고 YOUTUBE TREND MONITOR — 상단 메뉴 5화면:
                      홈 / 탐색 / 비교 / 시계열 / 점유율·리포트, 해시 URL 상태)
  src/components/   - ExplorerPanel/ExplorerCard(탐색·보관함), ComparePanel/ComparisonTray(비교),
                      Hero(선택 빌보드·관심/공유/비교), Row(타일/순위 칩/배지/스파크라인/지연 렌더),
                      Sidebar(주제 TOP 20), PreviewCard(hover 팝오버), SearchModal, ShortcutsModal,
                      QuizModal, ThemeModal, SelectedTrend, VideoSeriesPanel, ChartSeriesPanel,
                      HistoryCharts, PeriodToggle, ChannelStrip, TrendsPanel, BriefPanel,
                      InsightChips, CategoryBar, Sparkline, Skeleton, ToastProvider,
                      ErrorBoundary, BackToTop, Icons, Modal
  src/explorer.ts   - 탐색 필터·출처 보존·보관 정보 복원·CSV 행
  src/comparison.ts - 출처별 비교 선택·관측 병합·요약·CSV 행
  src/trends.ts     - 점유율 시계열 행 변환 (8분야 밖은 기타로 묶음)
  src/useHomeFeed.ts / useComparison.ts - 취소·오류 격리·요청 수명
  src/csv.ts        - CSV 직렬화·수식 방어·다운로드
  e2e/              - Playwright 데스크톱·모바일 회귀 테스트
  src/router.ts     - 해시 URL 상태 (parseHash/buildHash/useRoute)
  src/search.ts     - 전역 검색 색인·점수 (초성 검색)
  src/bookmarks.ts  - 관심 영상 localStorage 저장소 (yt-bookmarks)
  src/lastVisit.ts  - 지난 방문 기준 집합 (yt-seen, 2세대)
  src/share.ts      - Web Share → 클립보드 폴백
  src/useShortcuts.ts / useOnline.ts / toastContext.ts - 단축키·온라인 상태·토스트 컨텍스트
  src/*.test.ts     - Vitest (라우트·탐색·비교·검색·저장·JSON API·CSV)
  src/api.ts        - JSON API 클라이언트(제한 시간·취소·오류 계약)
  src/themes.ts     - 테마 10종 정의 (CSS 변수 세트는 styles.css와 동기)
  public/           - PWA 자산 (manifest.webmanifest, sw.js, icons/)
infra/              - CDK Python (app.py, stacks/network.py, stacks/service.py, stacks/monitoring.py, tests/)
scripts/            - deploy.sh, smoke.sh, setup.sh, install-hooks.sh
tests/              - 저장소 구조·훅 셸 테스트 (run-all.sh)
docs/               - architecture.md, api-reference.md, onboarding.md,
                      reference/ 구현 레퍼런스, decisions/ ADR, runbooks/
```

## Key Commands

- 백엔드 테스트: `cd backend && .venv/bin/pytest tests/ -q` (154개)
- 프론트 게이트: `cd frontend && npm run typecheck && npm run test && npm run lint && npm run build` (단위 테스트: Vitest, 브라우저 회귀: Playwright, 린트: `npm run lint` — oxlint)
- 브라우저 회귀: `cd frontend && npm run test:e2e` (Chromium 설치 필요, 테스트 API 사용)
- Node.js: 루트 `.nvmrc`의 22 계열(최소 22.12), 또는 24/26 이상 지원
- 배포: `./scripts/deploy.sh`
- 스모크: `./scripts/smoke.sh <SiteUrl>`
- 인프라 테스트: `cd infra && .venv/bin/pytest -q` (수집 중단 경보)
- CDK synth: `cd infra && npx aws-cdk@2 synth --quiet` (시스템 cdk는 버전 비호환 — 반드시 `npx aws-cdk@2` 사용)

## API Surface

- `GET /api/home` — 홈 조합: 히어로(1위+차트인 시간)·인사이트 칩·분야 분포(`categoryShares` — 8분야 정의 순서 + 기타)·채널 랭킹(channels)·행 구성(top10/accel/new/climb/chart×5/topic/vibe/category/region/spotlight)·태그 병합. top10 행 상위 10개 카드에 `rankHistory`(최근 6h 순위 시계열, 기록 없으면 빈 배열, 조회 실패 카드는 키 생략). 프로세스 내 30초 캐시(프론트 60초 폴링과 정합)
- `GET /api/charts/{chartId}/videos/{videoId}/history?hours` — YouTube Music 차트 곡 시계열 (hours 2~720 — 수집 시 적재하는 곡별 소형 포인트 조회)
- `POST /api/quiz {mood, time, style}` — 취향 퀴즈(4×3×3 선택지, 36유형 합성명) → 유형명 + 맞춤 추천 카드 (결정적, LLM 미호출)
- `GET /api/trending?scope=all|{catId}` — 전체 Top30 / 카테고리 최대 Top20
- `GET /api/categories` — 카테고리 목록
- `GET /api/videos/{id}/history?hours` — 개별 영상 시계열
- `GET /api/trends/categories?hours` — 카테고리 점유율 추이 (hours 2~720 — 96 초과는 다운샘플, `stepHours` 반환)
- `GET /api/brief/stream?scope&mode=now|daily|trend` — SSE 스트리밍 브리핑/리포트 (step 파이프라인 트레이스 + delta 토큰 + done/error)
- `POST /api/brief {scope, mode}` — LLM 브리핑
- `POST /api/trends/report {scope}` — LLM 추이 리포트
- `GET /healthz` — 헬스체크

## Conventions

- 오류 계약: 모든 오류 응답은 `{"error": "<한국어 메시지>"}` 본문 + 4xx/5xx 상태 코드다. 예외 없음.
- 파생 필드 null vs 0 계약: 계산 불가(예: 비교할 이전 스냅샷 없음)는 `null`, 실측 0은 `0`이다. 둘을 절대 혼용하지 않는다.
- DynamoDB 키 규칙(pk/sk 포맷)은 `backend/app/store/keys.py` 단일 정의다. 다른 파일에서 키 문자열을 직접 조립하지 않는다.
- 시크릿은 `.env` 단일 공급이다: `YT_API_KEY`(필수), `AWS_BEARER_TOKEN_BEDROCK`(선택 — 없으면 LLM 엔드포인트만 503), `ORIGIN_VERIFY_TOKEN`(고정 권장), `VPC_MODE`/`VPC_NAME`/`APP_SECRET_NAME`. `deploy.sh`가 Secrets Manager(`youtube-trends/app`)로 push 하고 스택은 이름 참조만 한다. 시크릿 값은 어떤 파일·로그·출력에도 기록하지 않는다.
- `ALARM_EMAIL`(선택 — 수집 중단 경보 수신 주소)은 시크릿이 아닌 CDK 설정이다. Secrets Manager로 보내지 않으며 합성된 템플릿에 구독 주소로 그대로 들어간다. 현재 운영은 이메일 없이 경보만 사용한다.
- Bedrock 호출은 Bearer 토큰 인증 전용이다. SigV4/IAM 인증 코드를 추가하지 않는다.
- 스냅샷 범위 조회(`/api/trends/categories`)는 96h까지 전 버킷 Query(1MB를 넘으면 이어 읽음), 97~720h는 step=ceil(hours/96) 간격 GetItem 다운샘플이다(`store.snapshots_sampled`, 응답에 `stepHours`). 영상·차트 시계열은 곡/영상별 소형 아이템이라 hours 상한 720을 그대로 Query 한다.
- 프론트 화면 상태의 단일 원천은 해시 URL이다(`frontend/src/router.ts`): 화면(view)·탐색 조건(explore)·비교 선택/기간/지표(compare/compareHours/compareMetric)·사이드바 주제(focus)·선택 영상(video/music/chart — `c=<chartId>`는 YouTube Music 차트 곡의 차트 시계열 표시용)은 route에서 파생하고, 사용자 동작은 `navigate`(히스토리 push), 데이터 회전에 따른 정정은 `replace`로 반영한다. 별도 라우터 라이브러리를 추가하지 않는다(ADR-003).
- 클라이언트 개인화는 localStorage 한정이다(`yt-theme`, `yt-bookmarks`, `yt-seen`). 모든 저장소 접근은 try/catch로 감싸 프라이빗 모드·저장 불가 환경에서도 앱이 동작한다. 서버 계정·동기화는 도입하지 않는다.
- 서브 화면 패널·모달·선택 추이 차트는 `React.lazy()` 코드 분할을 유지한다 — recharts·react-markdown이 홈 첫 로드 번들에 들어가면 안 된다. `react-is`는 recharts의 peer dependency라 `frontend/package.json` dependencies에 명시적으로 유지한다.
- 문서 문체: 내부 문서는 한국어 평서형(-다), README/CHANGELOG는 영/한 이중 언어(한국어 절은 경어체), 이모지 금지, 코드 블록에 언어 태그, 날짜는 ISO 8601.

## Version strings

릴리스(`/release`) 때 함께 올려야 하는 버전 문자열 위치다. 현재 1.0.0.

- `backend/app/main.py` — `APP_VERSION` (FastAPI `version=` → `/openapi.json`의 `info.version`; 런타임에 보이는 유일한 버전이라 배포해야 반영된다)
- `frontend/package.json` — `"version"`
- `README.md` — `Version-X.Y.Z` 배지
- `CHANGELOG.md` — 절 제목과 하단 compare/tag 링크(저장소 `whchoi98/youtube-trend`)
- git 태그 `vX.Y.Z`(annotated) + GitHub Release

---

## Auto-Sync Rules

Plan mode 종료 후와 주요 코드 변경 시 아래 규칙을 자동 적용한다.

### Post-Plan Mode Actions

Plan mode(`/plan`) 종료 후, 구현 시작 전에:

1. 아키텍처 결정이 있었다면 -> `docs/architecture.md` 갱신
2. 기술 선택/트레이드오프가 있었다면 -> `docs/decisions/ADR-NNN-title.md` 생성
3. 새 모듈이 추가된다면 -> 해당 모듈 디렉토리에 `CLAUDE.md` 생성
4. 운영 절차가 정의됐다면 -> `docs/runbooks/`에 런북 생성
5. 이 파일에 반영할 변화가 있다면 -> 위 관련 섹션 갱신

### Code Change Sync Rules

- `backend/app/`, `frontend/src/`, `infra/` 하위에 새 최상위 모듈 디렉토리 추가 -> 함께 `CLAUDE.md` 생성
- API 엔드포인트 추가/변경 -> 이 파일의 API Surface 섹션과 `backend/CLAUDE.md` 갱신
- DynamoDB 키/스키마 변경 -> `backend/app/store/keys.py`를 먼저 고치고 `backend/CLAUDE.md` 갱신
- 인프라 변경 -> `infra/CLAUDE.md`와 `docs/architecture.md` Infrastructure 섹션 갱신

### ADR Numbering

`docs/decisions/ADR-*.md`에서 최대 번호를 찾아 +1 한다.
형식: `ADR-NNN-concise-title.md`

---

<!-- AUTO-MANAGED:references -->
## Implementation References

구현 상세는 `docs/reference/`의 레이어별 문서를 따른다.

- [infrastructure](docs/reference/infrastructure.md) — ECS Fargate ARM64 + ALB + CloudFront 실행 계층과 배포 토폴로지를 설명한다.
- [data](docs/reference/data.md) — DynamoDB 단일 테이블 설계(pk/sk, TTL 30일)와 스냅샷/시계열 데이터 모델을 설명한다.
- [api](docs/reference/api.md) — FastAPI 엔드포인트 계약, 파라미터 검증, `{"error"}` 오류 규칙을 설명한다.
- [iac](docs/reference/iac.md) — CDK 구성(stacks/network·service), VPC existing/new 2모드, synth/deploy 절차를 설명한다.
- [frontend](docs/reference/frontend.md) — React SPA 구조, `api.ts` 클라이언트, 세대 토큰 레이스 가드 패턴을 설명한다.
- [ui](docs/reference/ui.md) — 홈·탐색·비교·시계열·리포트의 5화면, 모바일 UI와 차트·마크다운 렌더를 설명한다.
- [security](docs/reference/security.md) — 시크릿 공급 경로(.env -> Secrets Manager), prefix SG + `X-Origin-Verify` 이중 경계를 설명한다.
- [agent-llm](docs/reference/agent-llm.md) — Bedrock Bearer 호출, 프롬프트 설계, 브리핑/추이 리포트 파이프라인을 설명한다.
<!-- /AUTO-MANAGED:references -->

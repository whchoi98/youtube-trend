# 개발자 온보딩

신규 개발자가 로컬 개발 환경을 갖추고 첫 배포까지 도달하기 위한 문서다.

## 빠른 시작

### 1. 사전 요건

- [ ] Python 3.12 — 백엔드 실행/테스트 (Docker 런타임 스테이지와 동일 버전)
- [ ] Node.js 22 계열의 22.12 이상, 24 계열 또는 26 이상 — `frontend/package.json`의 `^22.12.0 || ^24.0.0 || >=26.0.0`을 따른다. 루트 `.nvmrc`와 Docker 빌드 스테이지는 22를 선택한다
- [ ] Docker — `cdk deploy`가 백엔드 컨테이너 이미지를 로컬에서 빌드한다
- [ ] AWS CLI v2 + `ap-northeast-2` 리전 자격 증명 (배포·로컬 DynamoDB 접근에 필요)
- [ ] YouTube Data API v3 키 — https://console.cloud.google.com 에서 발급
- [ ] (선택) Bedrock Bearer 토큰 — 없으면 LLM 기능만 503으로 비활성화된다

### 2. 셋업

원격 저장소 이름은 `youtube-trend`이고 로컬 디렉터리는 `youtube-trends`로 지정한다.

```bash
git clone https://github.com/whchoi98/youtube-trend.git youtube-trends
cd youtube-trends
```

nvm을 사용하면 저장소 루트에서 `nvm install`과 `nvm use`로 `.nvmrc`의 버전을 선택한다. 아래 명령은 저장소 루트에서 실행한다.

```bash
# 백엔드: 개발 의존성 파일이 런타임 의존성도 포함한다
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-dev.txt

# 프론트엔드
(cd frontend && npm ci)

# 인프라: cdk.json이 호출하는 전용 가상환경
python3.12 -m venv infra/.venv
infra/.venv/bin/python -m pip install -r infra/requirements-dev.txt
```

`infra/cdk.json`의 앱 명령은 `.venv/bin/python app.py`다. 시스템 Python에 의존성만 설치해도 이 경로는 생기지 않으므로 `infra/.venv`를 준비한다. `scripts/setup.sh`는 백엔드·프론트 의존성, `.env`, 백엔드 테스트와 훅 설치를 처리하지만 인프라 가상환경은 만들지 않는다.

CDK는 `infra/`에서 `npx aws-cdk@2`로 실행한다. 시스템 `cdk`의 버전 호환 문제를 피하기 위해 같은 명령을 synth와 deploy에 사용한다.

### 3. .env 준비

시크릿은 `.env` 단일 공급이다. 예시 파일을 복사해 작성한다.

```bash
cp .env.example .env
```

| 변수 | 필수 여부 | 설명 |
|------|-----------|------|
| `YT_API_KEY` | 필수 | YouTube Data API v3 키. 비어 있으면 `deploy.sh`가 중단한다 |
| `AWS_BEARER_TOKEN_BEDROCK` | 선택 | 없으면 LLM 엔드포인트만 503 (`{"error": ..., "enabled": false}`) |
| `ORIGIN_VERIFY_TOKEN` | 고정 권장 | 미설정 시 배포마다 재생성되어 CloudFront 전파 동안 403 창이 생긴다 |
| `VPC_MODE` / `VPC_NAME` | 기본값 있음 | `existing`(태그 조회) 또는 `new`(신규 생성) |
| `APP_SECRET_NAME` | 기본값 있음 | Secrets Manager 시크릿 이름 (기본 `youtube-trends/app`) |
| `ALARM_EMAIL` | 선택 | 수집 중단 경보를 받을 이메일. 없으면 경보만 생성된다([런북](runbooks/collection-alarm.md)) |

`.env`는 git에 커밋하지 않는다. `deploy.sh`가 추적 여부를 검사해 추적 중이면 배포를 거부한다. 시크릿 값은 문서·로그·커밋에 기록하지 않는다.

YouTube/Bedrock API 키는 Secrets Manager 참조로 전달한다. `ORIGIN_VERIFY_TOKEN`은 CloudFront 커스텀 헤더와 ALB 리스너의 리터럴로 생성된 CloudFormation 템플릿에 포함된다. `npx aws-cdk@2 synth --quiet`로 템플릿 출력을 억제하고, 값이 남는 `cdk.out`은 Git 제외를 유지하며 산출물 접근을 보호한다.

### 4. 로컬 실행

백엔드는 `dev_app` 팩토리로 실행한다. `TABLE_NAME`이 필수이며 `COLLECT_ENABLED=false`는 수집 스케줄러를 중지한다. LLM 요청의 캐시 쓰기는 계속 가능하다.

```bash
# 배포된 테이블 이름 조회 (스택이 이미 배포된 경우)
aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='TableName'].OutputValue" --output text

# 백엔드 (포트 8000)
cd backend
set -a
source ../.env
set +a
TABLE_NAME=<위에서 조회한 테이블> COLLECT_ENABLED=false \
  .venv/bin/uvicorn app.main:dev_app --factory --reload --port 8000
```

```bash
# 새 터미널의 저장소 루트에서 실행한다
# Vite가 /api 요청을 localhost:8000으로 프록시한다
cd frontend
npm run dev
```

브라우저에서 vite가 안내하는 주소(기본 http://localhost:5173)를 열면 프론트가 로컬 백엔드 API를 사용한다.

### 5. 검증

각 명령은 저장소 루트에서 실행하며 괄호 안의 디렉터리 변경은 해당 명령에만 적용된다.

```bash
# 백엔드 테스트
(cd backend && .venv/bin/pytest tests/ -q)

# 프론트엔드 타입 검사·단위 테스트·린트·빌드
(cd frontend && npm run typecheck && npm run test && npm run lint && npm run build)

# Chromium이 없으면 먼저 설치한다
(cd frontend && npx playwright install chromium)

# 프로덕션 번들로 브라우저 회귀를 실행한다
(cd frontend && npm run test:e2e)

# 수집 중단 경보의 CDK 테스트
(cd infra && .venv/bin/pytest -q)

# CDK synth (헤더 값을 출력하지 않고 템플릿 생성)
(cd infra && npx aws-cdk@2 synth --quiet)
```

Vitest는 `src/**/*.test.ts`, Playwright는 `e2e/`를 실행한다. `test:e2e`는 프로덕션 번들을 빌드하고 새 Vite preview 서버에 모의 API·썸네일 응답을 연결하므로 실행 중인 백엔드나 API 키가 필요 없다. 기본 포트 4317이 사용 중이면 `(cd frontend && E2E_PORT=4327 npm run test:e2e)`처럼 바꾼다.

브라우저 검증은 데스크톱과 모바일 에뮬레이션 Chromium을 사용하고 서비스 워커를 차단한다. 실제 iOS Safari, 설치형 PWA와 캐시 교체는 별도 검증 대상이다. 실행 결과와 테스트 개수는 [2026-09-13 개발 검증 기록](verification/2026-09-13-workspace-upgrade.md), 운영 데이터 검증은 [배포 기록](verification/2026-09-13-production-deployment.md)을 따른다.

## 프로젝트 개요

- `CLAUDE.md` — 프로젝트 컨텍스트와 규칙
- `README.md` — 프로젝트 소개, 설정 변수, VPC 모드, 키 회전 절차 (영/한 이중 언어)
- [docs/architecture.md](architecture.md) — 시스템 설계 (레이어, 다이어그램, 설계 결정)
- [docs/api-reference.md](api-reference.md) — API 엔드포인트 상세
- [docs/reference/](reference/INDEX.md) — 레이어별 구현 레퍼런스 8종 (infrastructure / data / api / iac / frontend / ui / security / agent-llm)
- [docs/decisions/](decisions/) — 아키텍처 결정 기록(ADR)
- [docs/runbooks/](runbooks/) — 운영 절차
- [frontend/CLAUDE.md](../frontend/CLAUDE.md), [프론트 구현](reference/frontend.md), [UI](reference/ui.md) — 화면·상태·요청 처리와 브라우저 검증 기준

핵심 구조는 단일 컨테이너다. FastAPI(`backend/app/`)가 SPA 정적 파일과 `/api`를 함께 서빙하고 같은 프로세스의 APScheduler가 매시 정각 YouTube 데이터를 수집한다. DynamoDB 단일 테이블의 스냅샷·영상/차트 포인트 TTL은 30일, 리포트·태그 TTL은 2일이다. LLM은 `backend/app/llm/bedrock.py`에서 SigV4/boto3 없이 Bearer 토큰으로 Converse REST를 호출한다. `infra/stacks/service.py`는 ECS 태스크 롤에 Bedrock 권한을 부여하지 않으며 이 앱은 계정 수준의 Bedrock 사용 권한을 부여하지 않는다.

### 화면과 브라우저 상태

| 화면 | 해시 경로 | 역할 |
|------|-----------|------|
| 홈 | `#/`, `#/topic/<rowKey>` | 히어로·주제별 피드·인사이트·취향 퀴즈다 |
| 영상 탐색 | `#/explore` | 초성 검색·출처/카테고리/순위 움직임 필터·정렬·카드/표·24개 단위 페이지다 |
| 비교 분석 | `#/compare` | 최대 4개 이력의 24/168/720시간 조회수·첫 관측 대비 증가·순위를 비교한다 |
| 시계열 추이 | `#/series` | 기존 영상·YouTube Music 차트 시계열이다 |
| 점유율·리포트 | `#/trends` | 카테고리 점유율과 AI 브리핑 스트림이다 |

관심 보관함은 탐색의 `#/explore?saved=1` 모드다. 기존 `yt-bookmarks`에 최대 50개를 저장하며 테마와 방문 기준은 `yt-theme`, `yt-seen`을 사용한다. 저장소가 막히면 세션 메모리로 폴백하고 유지 여부를 알린다. 앱 셸을 사용할 수 있으면 홈 API 실패 시에도 저장 정보와 상세를 열 수 있지만 최신 이력 조회는 네트워크가 필요하다. 보관함 링크 공유는 다른 기기에 저장 목록을 복사하지 않는다.

탐색 조건과 비교 선택·기간·지표는 해시 URL에 있고, 비교 선택은 다른 화면에서도 유지한다. 비교 식별자는 `{videoId, chartId}`이며 같은 곡도 음악 차트가 다르면 별개다. 일반 영상 이력은 한국 전체 급상승 기준이다. 지역·분야의 현재 순위를 한국 전체 이력이나 다른 음악 차트 순위로 바꾸어 설명하지 않는다. 탐색은 필터 결과 전체를, 비교는 로드된 시계열을 CSV로 내보내며 공용 BOM·인용·수식 방어 처리를 사용한다.

설계 근거는 [ADR-003](decisions/ADR-003-hash-url-state-and-local-personalization.md)과 [ADR-004](decisions/ADR-004-source-aware-discovery-and-comparison.md)에 있다.

## 개발 워크플로

- 브랜치 네이밍: `feat/`, `fix/`, `docs/`, `refactor/`
- 커밋 규약: Conventional Commits
- 머지 전 게이트: 백엔드 pytest와 프론트 `typecheck`·`test`·`lint`·`build`를 실행하고 화면·상태 변경은 `test:e2e`로 검증한다. 실행 명령은 위 검증 절을 따른다

## 배포

```bash
./scripts/deploy.sh
```

`deploy.sh`는 `.env` 존재·비추적 검사 → Secrets Manager(`youtube-trends/app`)에 시크릿 push → 백엔드 pytest와 프론트 `npx tsc --noEmit`·`npm run test`·`npm run build` → `npx aws-cdk@2 deploy YoutubeTrendsStack` → `./scripts/smoke.sh <SiteUrl>` 순서로 실행한다. `npm run lint`와 `npm run test:e2e`는 배포 스크립트에 포함되지 않으므로 앞의 검증 단계에서 실행한다.

2026-09-13 탐색·비교 업그레이드는 기존 스택에 배포됐다. 변경은 ECS 이미지이며 기존 AWS 구성과 사이트 주소를 유지했다. 결과와 운영 브라우저 확인 범위는 [프로덕션 배포 기록](verification/2026-09-13-production-deployment.md)에 있다.

수동 스모크 테스트는 다음과 같다.

```bash
./scripts/smoke.sh https://<distribution-domain>.cloudfront.net
```

## 핵심 개념

- **시간 버킷(hour bucket)** — 모든 시계열 키는 UTC 시 단위(`TS#YYYY-MM-DDTHH`)다. 수집 cron(minute=0)과 버킷 경계가 정렬되어 계산된 키 하나로 특정 시각 스냅샷을 조회한다.
- **기준 스냅샷(baseline)과 파생 필드** — 순위 변동(delta)·시간당 조회수(viewsPerHour)는 1~4시간 전 스냅샷과 비교해 계산한다. 기준이 없으면 파생 필드는 전부 `null`이다(오류가 아닌 정상 상태).
- **degraded 폴백** — 카테고리별 수집이 실패하면 전체 Top 30에서 해당 카테고리를 파생하고 스냅샷에 `degraded=true`로 표시한다.
- **LLM 캐시** — 완료된 결과를 (kind, scope, 시간 버킷) 기준으로 DynamoDB에 캐시한다(TTL 2일). `cached`로 재사용 여부를 구분하며 동시 캐시 미스까지 한 번의 호출로 합치는 것은 아니다.
- **홈 서버측 조합(`/api/home`)** — 히어로·인사이트 칩·채널 랭킹·행 구성(top10/accel/new/climb/chart/topic/vibe/category/region/spotlight)과 태그 병합을 서버가 한 번에 조합한다. 조합 결과는 프로세스 내 30초 캐시로 재사용된다(`app/api/home.py`의 `CACHE_TTL_SECONDS`). 프론트는 초기 조회 후 표시 중인 온라인 탭에서만 60초 폴링하며 탭 복귀·재연결 때 갱신한다. 갱신 실패는 마지막 성공 데이터를 유지한다.
- **요청 취소와 제한 시간** — JSON 요청은 `src/api.ts`를 사용하며 기본 GET 20초/POST 120초 제한 시간과 AbortSignal을 지원한다. 홈 요청은 병합하고 비교 요청은 이력별로 격리한다. 교체·기간 변경·언마운트에서 필요한 요청을 취소하고 세대 가드로 늦은 응답을 차단한다. 브리핑 SSE는 직접 fetch와 자체 취소를 사용하므로 JSON 제한 시간이 적용되지 않는다.
- **비교 관측값** — 결측 시간은 null로 두고 선을 끊는다. 실측 0과 음수 정정을 보존하며 증가량은 조회 창의 첫 조회수 관측 기준이다. 한 번만 관측했으면 증가량은 null이다. 목록 밖 보관 정보로 현재 순위나 관측값을 만들지 않는다.
- **AI 태깅 파이프라인** — 수집 완료 후 버킷당 Bedrock 1콜로 최신 ALL 스냅샷을 일괄 태깅한다(`app/tagging.py`). 같은 버킷에 대해 멱등이며, 토큰 미설정·호출 실패 시 조용히 스킵한다(태그는 부가 정보 — 태그 기반 행만 빠지고 나머지는 정상).
- **시계열 조회 규칙** — 카테고리 점유율(`/api/trends/categories`)은 96h 초과 요청 시 `step=ceil(hours/96)` 간격 GetItem 다운샘플로 응답하고 `stepHours`를 함께 반환한다(ADR-002). 영상·차트 곡 포인트는 목록(급상승/차트)에 올라 있는 동안만 수집 시 적재된다 — 목록에서 빠지면 그 시점부터 시계열이 끊긴 것이 정상이다.

## 트러블슈팅

| 증상 | 원인 / 해결 |
|------|-------------|
| `cdk` 실행 시 버전 오류 | 시스템 cdk 버전 비호환 — 항상 `npx aws-cdk@2 <command>`로 실행한다 |
| CDK에서 `.venv/bin/python`을 찾지 못함 | `infra/.venv` 생성과 해당 환경의 `requirements.txt` 설치를 확인하고 `infra/`에서 실행한다 |
| npm에서 Node 버전 오류 | Node 22.12 이상인 22 계열, 24 계열 또는 26 이상을 선택한다. nvm 사용 시 루트에서 `nvm install`과 `nvm use`를 실행한다 |
| Playwright가 preview 포트를 열지 못함 | 기본 4317 포트를 확인하고 `E2E_PORT`에 비어 있는 포트를 지정한다. 기존 서버는 재사용하지 않는다 |
| `deploy.sh`가 ".env가 git에 추적되고 있습니다"로 중단 | `git rm --cached .env` 후 노출된 키를 회전한다 |
| `POST /api/brief`가 503 | `AWS_BEARER_TOKEN_BEDROCK` 미설정 — LLM 기능만 꺼진 정상 상태 |
| `GET /api/trending`이 `[]` | 첫 수집(매시 정각) 전 — 오류가 아니다. 다음 정각까지 대기 |
| 백엔드 기동 시 `KeyError: 'TABLE_NAME'` | `dev_app`은 `TABLE_NAME` 환경변수가 필수다 — 로컬 실행 절 참조 |
| 배포 직후 사이트 403 | `ORIGIN_VERIFY_TOKEN` 미고정 시 CloudFront 전파(수 분) 동안 발생 — 토큰을 `.env`에 고정한다 |
| 프로덕션 빌드를 로컬로 띄웠는데 자산이 낡아 보임 | 문서 네트워크 응답과 서비스 워커/캐시 상태를 확인한다. 자산/아이콘은 cache-first, 문서는 network-first다. 오프라인이면 저장된 셸이 보일 수 있다. 필요하면 워커 등록 해제와 캐시 삭제 후 다시 연다 |
| 특정 시각의 수집 스냅샷이 통째로 없음 | YouTube API 일일 쿼터 소진(403 quotaExceeded) — 해당 시각 수집은 스킵된다. 자정 PT 쿼터 리셋 후 다음 정각부터 자동 회복되므로 조치가 필요 없다 |

## 참고 자료

- 라이브 사이트: https://d2y73ug3aaah05.cloudfront.net (2026-09-13 재배포에서도 같은 주소를 유지했다)
- 저장소: https://github.com/whchoi98/youtube-trend.git
- [개발 검증 기록](verification/2026-09-13-workspace-upgrade.md), [프로덕션 배포 기록](verification/2026-09-13-production-deployment.md)
- YouTube Data API v3: https://developers.google.com/youtube/v3
- Bedrock Converse API: https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html

# Security / 보안 구현 상세

[![English](https://img.shields.io/badge/Language-English-blue)](#english)
[![한국어](https://img.shields.io/badge/Language-한국어-red)](#korean)

<a id="english"></a>
## English

### 1. Overview
Security spans three areas: secret supply (single `.env` source pushed to Secrets Manager, temporary transfer files are protected and removed), origin protection (CloudFront prefix-list SG plus `X-Origin-Verify` shared header), and input/output hygiene (path-traversal guard, external-string laundering for prompts, upstream error bodies kept out of exceptions).

### 2. Components
| Component | Path | Purpose |
|---|---|---|
| Secret pipeline | `scripts/deploy.sh` | Verifies `.env` exists and is not git-tracked (rotate keys if it was); passes secret JSON via `file://` temp file with `chmod 600` and trap cleanup — never as CLI args visible in `ps`/`/proc/*/cmdline` |
| Origin defense | `infra/stacks/service.py` | ALB SG allows only prefix list `pl-22a6434b` (CloudFront origin-facing); listener defaults to fixed 403 and forwards only when `X-Origin-Verify` matches; secrets injected into ECS from Secrets Manager by name |
| Path traversal guard | `backend/app/main.py` | SPA catch-all resolves `realpath` and refuses to serve any file outside the static base (falls back to SPA index); unregistered `/api/*` stays 404 JSON |
| Prompt input laundering | `backend/app/llm/prompts.py` | `clean_text` collapses whitespace/newlines and caps length — YouTube-sourced titles/channel names cannot forge list structure or amplify tokens |
| Upstream error hygiene (Bedrock) | `backend/app/llm/bedrock.py` | Error bodies (may contain account ID / model ARN) are logged only; exceptions carry the status code alone |
| Upstream error hygiene (YouTube) | `backend/app/collector/youtube.py` | Error bodies (may contain GCP project number / console URL) are logged only; `UpstreamError` carries the status alone |
| Settings surface | `backend/app/config.py` | Frozen dataclass fed exclusively from environment variables (`YT_API_KEY`, `AWS_BEARER_TOKEN_BEDROCK`, `TABLE_NAME`) |

### 3. Key Decisions
- API keys stay in the local `.env`, Secrets Manager and runtime injection; deployment uses a mode-600 temporary transfer file with cleanup. Do not commit or log them. The origin-verification token is a separate CloudFront/ALB template value, so generated templates must remain ignored/protected and `synth --quiet` should be used for validation.
- The `httpx` logger is raised to WARNING (`backend/app/main.py`): at INFO it logs each request's full URL, and the YouTube API key travels in the query string — so key material was leaking into logs until commit 6297da0 blocked it. Same rule as above: secrets never reach any log.
- Bedrock calls use the supplied Bearer token. This stack grants no Bedrock invocation policy to the task role and does not establish the issuing account or its permissions.
- Two-layer origin defense: the prefix list also covers other customers' CloudFront distributions, so the `X-Origin-Verify` shared header is the second, mandatory check.
- The container runs as non-root user `app` (see `backend/Dockerfile`).
- Health check (`/healthz`) touches no external dependency, avoiding auth-error amplification during upstream incidents.

- Browser URL fields validate video/chart IDs and limit comparison selection to four. CSV serialization neutralizes formula-like untrusted text; local saved-state failures are reported. These controls do not add server authentication.

### 4. Code Pointers
- `scripts/deploy.sh` — `.env` checks and `file://` secret transfer
- `infra/stacks/service.py` — SG prefix list, 403 default action, header condition
- `backend/app/main.py` — `realpath`-based traversal guard in the SPA route
- `backend/app/llm/prompts.py` — `clean_text` and line-format laundering
- `backend/app/llm/bedrock.py`, `backend/app/collector/youtube.py` — log-only error bodies
- `backend/app/main.py` — `httpx` logger at WARNING (blocks API-key leakage via full request URLs)

### 5. Cross-references
- Related modules: `scripts/`, `infra/stacks/`, `backend/app/llm/`
- Related ADRs: [local personalization](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [scoped comparison and CSV](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- Related runbooks: [deployment](../runbooks/deploy-production.md), [secret rotation](../runbooks/secret-rotation.md)
- Related layers: [iac.md](iac.md), [infrastructure.md](infrastructure.md), [agent-llm.md](agent-llm.md)

<a id="korean"></a>
## 한국어

### 1. 개요
보안은 세 영역에 걸친다. 시크릿 공급(단일 `.env` → Secrets Manager push, 임시 전달 파일은 권한을 제한하고 제거), 오리진 보호(CloudFront prefix list SG + `X-Origin-Verify` 공유 헤더), 입출력 위생(경로 traversal 가드, 프롬프트 외부 문자열 세탁, 상류 오류 본문의 예외 격리)이다.

### 2. 구성요소
| 구성요소 | 경로 | 목적 |
|---|---|---|
| 시크릿 파이프라인 | `scripts/deploy.sh` | `.env` 존재·git 비추적 검사(추적 시 키 회전 안내). 시크릿 JSON은 `chmod 600` + trap 정리되는 임시 파일의 `file://` 참조로만 전달한다 — CLI 인자는 `ps`/`/proc/*/cmdline`에 노출된다 |
| 오리진 방어 | `infra/stacks/service.py` | ALB SG는 prefix list `pl-22a6434b`(CloudFront origin-facing)만 허용. 리스너 기본 동작은 고정 403, `X-Origin-Verify` 일치 시에만 포워딩. 시크릿은 Secrets Manager 이름 참조로 ECS에 주입 |
| 경로 traversal 가드 | `backend/app/main.py` | SPA catch-all이 `realpath`로 해석해 정적 base 밖 파일은 존재해도 서빙하지 않는다(SPA index로 폴백). 미등록 `/api/*`는 404 JSON 유지 |
| 프롬프트 입력 세탁 | `backend/app/llm/prompts.py` | `clean_text`가 공백·개행을 접고 길이를 상한한다 — YouTube발 제목·채널명이 목록 구조를 위조하거나 토큰을 증폭할 수 없다 |
| 상류 오류 위생(Bedrock) | `backend/app/llm/bedrock.py` | 오류 본문(계정 ID·모델 ARN 포함 가능)은 로그에만 남기고 예외에는 상태 코드만 싣는다 |
| 상류 오류 위생(YouTube) | `backend/app/collector/youtube.py` | 오류 본문(GCP 프로젝트 번호·콘솔 URL 포함 가능)은 로그에만, `UpstreamError`에는 상태 코드만 |
| 설정 표면 | `backend/app/config.py` | 환경 변수만으로 채워지는 frozen dataclass(`YT_API_KEY`, `AWS_BEARER_TOKEN_BEDROCK`, `TABLE_NAME`) |

### 3. 주요 결정
- API 키는 로컬 `.env`, Secrets Manager와 런타임 주입으로 관리하며 커밋·로깅하지 않는다. 배포용 임시 전달 파일은 mode 600과 종료 시 삭제를 적용한다. 별도 원본 검증 토큰은 CloudFront/ALB 템플릿 값에 포함되므로 생성 템플릿을 git에서 제외·보호하고 검증에는 `synth --quiet`를 사용한다.
- `httpx` 로거는 WARNING으로 격상한다(`backend/app/main.py`): INFO는 요청 URL 전체를 남기는데 YouTube API 키가 쿼리스트링에 실려 로그로 유출되고 있었다 — 커밋 6297da0이 차단했다. 위와 같은 규칙이다: 시크릿은 어떤 로그에도 남기지 않는다.
- Bedrock 호출은 전달받은 Bearer 토큰을 사용한다. 이 스택은 태스크 역할에 Bedrock 호출 정책을 부여하지 않으며 발급 계정이나 권한 상태를 판정하지 않는다.
- 오리진 2중 방어: prefix list는 타 고객의 CloudFront도 포함하므로 `X-Origin-Verify` 공유 헤더가 필수적인 2차 검증이다.
- 컨테이너는 non-root 사용자 `app`으로 실행한다(`backend/Dockerfile` 참조).
- 헬스체크(`/healthz`)는 외부 의존에 접근하지 않아 상류 장애 시 인증 오류 증폭을 피한다.

- 브라우저 URL은 영상/차트 ID를 검증하고 비교 선택을 4개로 제한한다. CSV는 외부 문자열의 수식 실행을 방지하며 로컬 저장 실패를 사용자에게 알린다. 이 기능들이 서버 인증을 추가하는 것은 아니다.

### 4. 코드 포인터
- `scripts/deploy.sh` — `.env` 검사와 `file://` 시크릿 전달
- `infra/stacks/service.py` — SG prefix list, 기본 403, 헤더 조건
- `backend/app/main.py` — SPA 라우트의 `realpath` 기반 traversal 가드
- `backend/app/llm/prompts.py` — `clean_text`와 목록 형식 세탁
- `backend/app/llm/bedrock.py`, `backend/app/collector/youtube.py` — 오류 본문 로그 격리
- `backend/app/main.py` — `httpx` 로거 WARNING(요청 URL 전체 로그를 통한 API 키 유출 차단)

### 5. 상호 참조
- 관련 모듈: `scripts/`, `infra/stacks/`, `backend/app/llm/`
- 관련 ADR: [기기 개인화](../decisions/ADR-003-hash-url-state-and-local-personalization.md), [출처별 비교·CSV](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- 관련 런북: [배포](../runbooks/deploy-production.md), [키 회전](../runbooks/secret-rotation.md)
- 관련 레이어: [iac.md](iac.md), [infrastructure.md](infrastructure.md), [agent-llm.md](agent-llm.md)

Last updated: 2026-09-13

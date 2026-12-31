# Infrastructure as Code / IaC 구현 상세

[![English](https://img.shields.io/badge/Language-English-blue)](#english)
[![한국어](https://img.shields.io/badge/Language-한국어-red)](#korean)

<a id="english"></a>
## English

### 1. Overview
CDK Python app provisioning everything as the single stack `YoutubeTrendsStack`: DynamoDB table, ECS Fargate (ARM64) service, ALB with CloudFront-only ingress, and a CloudFront distribution. VPC resolution supports two modes — `existing` (lookup by Name tag) and `new` (self-contained VPC for other users of this repo).

### 2. Components
| Component | Path | Purpose |
|---|---|---|
| CDK entry | `infra/app.py` | Loads repo-root `.env` (`override=True` — file beats shell); reads `VPC_MODE`/`VPC_NAME`/`APP_SECRET_NAME`/`ALARM_EMAIL`; region pinned to `ap-northeast-2` |
| VPC resolution | `infra/stacks/network.py` | `resolve_vpc`: `existing` looks up by Name tag (default `cc-on-bedrock-vpc`, reuses NAT); `new` builds 2AZ + 1 NAT + DynamoDB gateway endpoint |
| Main stack | `infra/stacks/service.py` | `YoutubeTrendsStack`: `TrendTable` (pk/sk, TTL `expireAt`, PAY_PER_REQUEST), Fargate ARM64 task (512/1024) with `from_asset` image, ALB + listener rule, CloudFront distribution, outputs `SiteUrl`/`AlbDns`/`TableName`/`ServiceName` |
| ALB ingress | `infra/stacks/service.py` | SG allows only CloudFront origin-facing prefix list `pl-22a6434b`; default listener action is fixed 403; the target rule requires the `X-Origin-Verify` header |
| CloudFront behaviors | `infra/stacks/service.py` | Default behavior CACHING_OPTIMIZED for static assets; `/api/*` CACHING_DISABLED + ALL_VIEWER_EXCEPT_HOST_HEADER + ALLOW_ALL methods |
| Collection alarm | `infra/stacks/monitoring.py` | `add_collection_alarm`: counts the collector's success log (`CollectSuccess`, default 0) and alarms after 15 consecutive 5-minute periods without one; missing data is breaching. Alarm and recovery go to an SNS topic with an optional email subscription |

### 3. Key Decisions
- Always run CDK as `npx aws-cdk@2` (use `synth --quiet` for validation) — the system-installed cdk is version-incompatible with this app.
- Application API keys are pushed to Secrets Manager by `scripts/deploy.sh` and referenced by name/ARN. The separate `ORIGIN_VERIFY_TOKEN` is embedded in CloudFront/ALB template properties; keep generated assemblies out of git and do not print or publish their values.
- The code grants no Bedrock invocation policy to the ECS task role; it sends the supplied Bearer token to the Converse REST endpoint. Account-level authorization is not provisioned or verified by this application.
- `ORIGIN_VERIFY_TOKEN` from `.env` pins the shared-secret header; without it a new token is generated per synth (updates CloudFront/ALB together and can cause a propagation window).
- `RemovalPolicy.DESTROY` on the table — capstone scale, teardown convenience over retention.
- Deployment circuit breaker with rollback; `min_healthy_percent=100`, `max_healthy_percent=200`.
- The alarm watches for missing success logs instead of error logs, because a stopped task or scheduler writes no errors. Five-minute periods are used because CloudWatch reads three hours of data for a one-hour period, which delays the alert.
- `ALARM_EMAIL` ends up in the template as a subscription endpoint, so keep it in `.env` and out of code and docs.

### 4. Code Pointers
- `infra/app.py` — entry, env-driven stack parameters
- `infra/stacks/network.py` — `resolve_vpc` two-mode logic
- `infra/stacks/service.py` — full stack definition and outputs
- `infra/stacks/monitoring.py` — collection alarm; tests in `infra/tests/test_monitoring.py`
- `scripts/deploy.sh` — the only supported deploy path (`cd infra && npx aws-cdk@2 deploy`)

### 5. Cross-references
- Related modules: `infra/`, `scripts/`
- Related ADR: [source-aware workspace without new infrastructure](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- Related runbooks: [deployment](../runbooks/deploy-production.md), [secret rotation](../runbooks/secret-rotation.md), [collection alarm](../runbooks/collection-alarm.md)
- Related layers: [infrastructure.md](infrastructure.md), [security.md](security.md), [data.md](data.md)

<a id="korean"></a>
## 한국어

### 1. 개요
CDK Python 앱이 단일 스택 `YoutubeTrendsStack`으로 DynamoDB 테이블, ECS Fargate(ARM64) 서비스, CloudFront 전용 인바운드의 ALB, CloudFront 배포를 프로비저닝한다. VPC는 `existing`(Name 태그 조회)과 `new`(이 레포를 쓰는 다른 사용자용 독립 VPC) 2모드를 지원한다.

### 2. 구성요소
| 구성요소 | 경로 | 목적 |
|---|---|---|
| CDK 엔트리 | `infra/app.py` | 저장소 루트 `.env` 로드(`override=True` — 파일이 셸을 이긴다). `VPC_MODE`/`VPC_NAME`/`APP_SECRET_NAME`/`ALARM_EMAIL`을 읽고 리전은 `ap-northeast-2` 고정 |
| VPC 해석 | `infra/stacks/network.py` | `resolve_vpc`: `existing`은 Name 태그 조회(기본 `cc-on-bedrock-vpc`, 기존 NAT 재사용), `new`는 2AZ + NAT 1 + DynamoDB 게이트웨이 엔드포인트 구성 |
| 메인 스택 | `infra/stacks/service.py` | `YoutubeTrendsStack`: `TrendTable`(pk/sk, TTL `expireAt`, PAY_PER_REQUEST), Fargate ARM64 태스크(512/1024)와 `from_asset` 이미지, ALB + 리스너 규칙, CloudFront 배포, 출력 `SiteUrl`/`AlbDns`/`TableName`/`ServiceName` |
| ALB 인바운드 | `infra/stacks/service.py` | SG는 CloudFront origin-facing prefix list `pl-22a6434b`만 허용. 리스너 기본 동작은 고정 403, 타깃 규칙은 `X-Origin-Verify` 헤더를 요구한다 |
| CloudFront 동작 | `infra/stacks/service.py` | 기본 동작은 정적 자산용 CACHING_OPTIMIZED, `/api/*`는 CACHING_DISABLED + ALL_VIEWER_EXCEPT_HOST_HEADER + ALLOW_ALL 메서드 |
| 수집 중단 경보 | `infra/stacks/monitoring.py` | `add_collection_alarm`: 수집 성공 로그를 세는 지표(`CollectSuccess`, 기본값 0)가 5분 구간 15개 연속으로 0이면 경보를 낸다. 데이터 누락은 위반으로 본다. 경보와 복구를 SNS 토픽으로 보내며 이메일 구독은 선택이다 |

### 3. 주요 결정
- CDK는 항상 `npx aws-cdk@2`로 실행한다 — 시스템 설치 cdk는 이 앱과 버전이 비호환이다.
- 앱 API 키는 `scripts/deploy.sh`가 Secrets Manager에 기록하고 이름/ARN으로 참조한다. 별도의 `ORIGIN_VERIFY_TOKEN`은 CloudFront/ALB 템플릿 속성에 들어가므로 생성된 어셈블리를 git에 넣거나 값을 출력·공개하지 않는다.
- 코드는 ECS 태스크 역할에 Bedrock 호출 정책을 부여하지 않고 전달받은 Bearer 토큰으로 Converse REST를 호출한다. 계정별 권한을 이 앱이 생성하거나 검증하지 않는다.
- `.env`의 `ORIGIN_VERIFY_TOKEN`으로 공유 비밀 헤더를 고정한다. 없으면 synth마다 새로 생성된다(CloudFront·ALB 갱신 시 전파 시간이 생길 수 있다).
- 테이블은 `RemovalPolicy.DESTROY`다 — 캡스톤 규모라 보존보다 정리 편의를 우선한다.
- 배포 서킷브레이커 + 롤백, `min_healthy_percent=100`, `max_healthy_percent=200`.
- 경보는 오류 로그 대신 성공 로그의 부재를 본다. 태스크나 스케줄러가 멈추면 오류 로그도 남지 않기 때문이다. 주기를 1시간으로 두면 CloudWatch가 3시간치를 조회해 알림이 늦어지므로 5분 구간을 쓴다.
- `ALARM_EMAIL`은 템플릿에 구독 주소로 들어간다. `.env`에만 두고 코드와 문서에 적지 않는다.

### 4. 코드 포인터
- `infra/app.py` — 엔트리, 환경 변수 기반 스택 파라미터
- `infra/stacks/network.py` — `resolve_vpc` 2모드 로직
- `infra/stacks/service.py` — 스택 전체 정의와 출력
- `infra/stacks/monitoring.py` — 수집 중단 경보, 테스트는 `infra/tests/test_monitoring.py`
- `scripts/deploy.sh` — 유일하게 지원되는 배포 경로(`cd infra && npx aws-cdk@2 deploy`)

### 5. 상호 참조
- 관련 모듈: `infra/`, `scripts/`
- 관련 ADR: [새 인프라 없이 구성한 탐색·비교](../decisions/ADR-004-source-aware-discovery-and-comparison.md)
- 관련 런북: [배포](../runbooks/deploy-production.md), [키 회전](../runbooks/secret-rotation.md), [수집 중단 경보](../runbooks/collection-alarm.md)
- 관련 레이어: [infrastructure.md](infrastructure.md), [security.md](security.md), [data.md](data.md)

Last updated: 2026-12-31

# Infra Module (CDK Python)

## Role

AWS CDK Python으로 전체 인프라를 정의한다. CloudFormation 스택은 `YoutubeTrendsStack` 하나이며 코드가 3모듈로 분리되어 있다.

- `app.py` — CDK 엔트리. 저장소 루트 `.env`에서 비밀 아닌 설정(VPC_MODE 등)만 읽는다.
- `stacks/network.py` — `resolve_vpc`: VPC 2모드 처리. `existing`은 이름 태그로 기존 VPC lookup, `new`는 2AZ + NAT 1 + DynamoDB 게이트웨이 엔드포인트 신규 생성.
- `stacks/service.py` — `YoutubeTrendsStack`: DynamoDB 테이블(pk/sk, TTL `expireAt`), ECS Fargate ARM64, ALB, CloudFront, 시크릿 참조.
- `stacks/monitoring.py` — `add_collection_alarm`: 정각 수집의 성공 로그가 75분 동안 없으면 SNS 이메일(`ALARM_EMAIL`)로 알리는 CloudWatch 경보.
- `tests/` — 경보의 CDK 테스트. 실행은 `cd infra && .venv/bin/pytest -q`(의존성은 `requirements-dev.txt`).

## Rules

- synth/deploy는 반드시 `npx aws-cdk@2`를 쓴다 (`cd infra && npx aws-cdk@2 synth --quiet`). 시스템 설치 cdk는 버전 비호환이다.
- ALB 접근 경계는 이중이다: CloudFront origin-facing prefix list SG(`pl-22a6434b`)로 네트워크 계층을 좁히고, CloudFront가 붙이는 `X-Origin-Verify` 비밀 헤더를 ALB 리스너 규칙에서 검증한다. 어느 한쪽도 제거하지 않는다.
- 앱 API 키는 Secrets Manager 이름/ARN으로 참조하고 `scripts/deploy.sh`가 기록한다. `ORIGIN_VERIFY_TOKEN`은 별도로 CloudFront/ALB 템플릿에 포함된다. `synth --quiet`로 값 출력을 막고 생성된 어셈블리는 git에서 제외·보호한다. 키나 토큰을 코드·로그·커밋에 노출하지 않는다.
- VPC 모드 기본값은 `existing`(`VPC_NAME` lookup)이다. lookup은 계정 컨텍스트가 필요하므로 synth 실패 시 `CDK_DEFAULT_ACCOUNT`/리전(ap-northeast-2) 컨텍스트부터 확인한다.
- 수집 성공 로그 문구(`backend/app/collector/run.py`)를 바꾸면 `stacks/monitoring.py`의 `COLLECT_DONE_TEXT`도 함께 바꾼다. 다르면 경보가 계속 울린다.
- `ALARM_EMAIL`은 `.env`로만 공급하고 코드·문서·커밋에 적지 않는다.

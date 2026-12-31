---
description: 현재 계정과 기존 스택 확인 → 시크릿 값 노출 없는 설정 확인 → deploy.sh → ECS·스모크·새 자산 확인
allowed-tools: Read, Glob, Bash(./scripts/deploy.sh:*), Bash(./scripts/smoke.sh:*), Bash(test:*), Bash(git status:*), Bash(git ls-files:*), Bash(aws sts get-caller-identity:*), Bash(aws cloudformation describe-stacks:*), Bash(aws cloudformation describe-stack-events:*), Bash(aws ecs describe-services:*), Bash(aws ecs describe-tasks:*)
---

# Deploy

사용자가 요청한 배포를 `./scripts/deploy.sh`로 실행한다. 상세 절차는 `docs/runbooks/deploy-production.md`를 따른다. 이미 받은 배포 승인을 같은 작업에서 다시 요구하지 않는다.

## 사전 확인

- 현재 AWS 계정·`ap-northeast-2`·`YoutubeTrendsStack` 상태를 확인한다. 재배포 요청이면 기존 스택·서비스·SiteUrl과 복구 기준을 확인한다.
- `.nvmrc`의 Node.js 22, `backend/.venv`, `infra/.venv`, Docker가 준비돼 있어야 한다.
- `git status`로 현재 작업 트리에서 무엇을 배포하는지 확인한다. Docker 컨텍스트는 저장소 루트이며 `.dockerignore`가 로컬 의존성·테스트 결과·`.env`를 제외한다.
- `.env`가 존재하고 추적되지 않는지 확인한다. 필요한 키는 값 대신 설정 여부만 점검한다.

| 설정 | 처리 |
|---|---|
| `YT_API_KEY` | 필수다. 없으면 해당 문제를 보고한다. |
| `AWS_BEARER_TOKEN_BEDROCK` | 선택이다. 없으면 LLM 503·태깅 생략 상태를 알리고, 사용자가 승인한 범위에서 배포를 진행한다. |
| `ORIGIN_VERIFY_TOKEN` | 고정을 권장한다. 재배포에서는 기존 설정과의 일치 여부를 값 노출 없이 확인한다. |
| `VPC_MODE`, `VPC_NAME`, `APP_SECRET_NAME` | 현재 배포와 프로젝트 설정을 따른다. |
| `ALARM_EMAIL` | 선택이다. 없으면 수집 중단 경보가 이메일로 발송되지 않는다고 알린다. |

생성 CloudFormation 템플릿에는 원본 검증 헤더 값이 포함된다. 원문을 출력하지 말고 속성 변경 경로만 확인하며 `synth --quiet`와 보호된 생성 디렉터리를 사용한다.

## 실행

```bash
./scripts/deploy.sh
```

스크립트는 시크릿 push → 백엔드/프론트 검증 → Docker 빌드·CDK 배포 → 스모크를 실행한다. 실패를 숨기거나 검증 단계를 생략하지 않는다. 실행 세션이 살아 있는 동안 같은 배포를 중복 시작하지 않는다.

## 배포 확인

- CloudFormation `UPDATE_COMPLETE`, ECS 새 배포 `COMPLETED`와 실행 태스크/대상 그룹 상태를 확인한다.
- SiteUrl은 현재 스택 출력값을 사용한다. 일반 코드 재배포에서는 주소가 유지되며 스택/배포가 교체되면 달라질 수 있다.
- 스모크 종료 코드와 브리핑 INFO 상태를 기록한다. 접속 실패 `000`을 정상으로 취급하지 않는다.
- 최신 프론트 자산과 실제 화면을 확인한다. 해시·캐시·전파 문제는 실행 상태와 응답을 확인한 후 대응한다.
- 결과와 검증 범위를 `docs/verification/`에 남긴다. 브라우저 모의 테스트와 실제 사이트 검증을 구분한다.

## 오류 대응

CloudFormation 이벤트와 ECS 태스크 상태에서 실패 원인을 확인한다. 이미지 아키텍처, 시크릿 참조, `/healthz`, VPC 컨텍스트 등을 실제 오류에 따라 조사한다. ALB 직접 접근은 CloudFront 전용 SG/헤더 경계 때문에 실패할 수 있으므로 이 방어를 우회하거나 제거하지 않는다. 롤백 절차는 배포 런북을 따른다.

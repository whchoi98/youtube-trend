---
description: 검증 표면별 실행 — backend pytest, frontend typecheck/Vitest/build, Playwright, 인프라 synth, 저장소 검사, 필요한 라이브 스모크
allowed-tools: Read, Glob, Bash(cd backend && .venv/bin/pytest:*), Bash(cd frontend && npm run typecheck:*), Bash(cd frontend && npm run test:*), Bash(cd frontend && npm run lint:*), Bash(cd frontend && npm run build:*), Bash(cd frontend && npm run test:e2e:*), Bash(cd infra && npx aws-cdk@2 synth:*), Bash(bash tests/run-all.sh:*), Bash(./scripts/smoke.sh:*), Bash(git diff:*), Bash(git status:*)
---

# Test All

변경 범위에 맞는 검증을 실행한다. 아래 명령은 저장소 루트 기준이며 각 단계의 종료 코드와 실패·건너뜀을 기록한다. 이미 통과한 검사는 코드 변경·새 실패·미해결 우려가 있을 때 다시 실행한다. 프론트엔드는 `.nvmrc`의 Node.js 22 환경(최소 22.12)을 사용한다.

## 백엔드

```bash
cd backend && .venv/bin/pytest tests/ -q
```

`backend/.venv`를 사용한다. 실패·수집 오류가 없어야 한다. 의도하지 않은 테스트 수 감소나 skip은 `--collect-only`와 변경분으로 확인한다. 특정 개수를 영구적인 통과 조건으로 고정하지 않는다.

## 프론트엔드

```bash
cd frontend && npm run typecheck && npm run test && npm run lint && npm run build
```

`typecheck`는 프로젝트 참조를 포함한 `tsc -b`, `test`는 `src/**/*.test.ts`의 Vitest다. 실패는 FAIL이며 린트 경고는 별도로 기록한다. 빌드 성공만으로 브라우저 동작을 검증했다고 판정하지 않는다.

## 브라우저

```bash
cd frontend && npm run test:e2e
```

Chromium이 설치돼 있어야 한다. 설치 방법은 `frontend/README.md`를 따른다. Playwright는 프로덕션 번들과 테스트 API를 사용해 데스크톱/모바일을 검증한다. 포트 충돌 시 `E2E_PORT`로 바꾼다. 실행하지 못한 경우 미실행 이유를 남기고 통과로 기록하지 않는다. 실제 AWS·YouTube·Bedrock이나 설치형 PWA 검증으로 해석하지 않는다.

## 인프라와 저장소

인프라 변경이나 배포 준비에 필요한 경우:

```bash
cd infra && .venv/bin/pytest -q
```

```bash
cd infra && npx aws-cdk@2 synth --quiet
```

시스템 `cdk`를 사용하지 않는다. `infra/.venv`와 계정/리전 컨텍스트가 필요하며 existing VPC 조회에는 유효한 AWS 접근 또는 필요한 조회 컨텍스트가 있어야 한다. 생성 템플릿은 원본 검증 헤더 값을 포함하므로 출력·커밋하지 않는다. 종료 코드와 생성 결과를 값 노출 없이 확인한다.

저장소 구조나 훅·설정을 바꿨다면:

```bash
bash tests/run-all.sh
```

## 라이브 스모크

배포 후 또는 실제 운영 검증을 요청받았을 때 실행한다.

```bash
./scripts/smoke.sh <SiteUrl>
```

사이트 주소는 현재 계정의 CloudFormation 출력 또는 해당 배포 기록으로 확인한다. 스크립트는 브리핑 요청도 보내므로 오프라인 단위 테스트와 구분한다. `healthz`만으로는 새 이미지 반영을 입증할 수 없다. 배포 작업에서는 스택/ECS/대상 그룹 상태와 실제 프론트 자산도 확인한다.

## 결과

명령·종료 코드·통과/실패/미실행을 표로 남긴다. 실패는 오류를 재현한 뒤 원인을 조사하며 검사 범위를 축소해 통과시키지 않는다. 최신 검증 근거는 `docs/verification/`에 기록한다. 시크릿 값은 결과나 오류 발췌에 포함하지 않는다.

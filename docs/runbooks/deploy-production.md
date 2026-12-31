# Runbook: Production Deploy

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## Overview
Deploy the full stack (backend container + frontend static build + infrastructure) to production with the single command `./scripts/deploy.sh`, then verify the live site with `./scripts/smoke.sh`.

## When to Use
- Releasing code changes (backend, frontend, or infra) to production.
- Re-pushing changed secret values (see the caution in Notes — a secret-only change needs a forced redeployment).

## Prerequisites
- AWS CLI v2 credentials for `ap-northeast-2` (Secrets Manager, CloudFormation, ECS, ECR permissions).
- Docker running locally — `cdk deploy` builds the backend image on this machine.
- `backend/.venv` installed and `frontend` dependencies installed (`npm ci`) — the script runs the test/build gates with them.
- A filled `.env` at the repository root, not tracked by git. Never print or log secret values.

## Procedure

### 1. Run the pipeline from the repository root

```bash
cd /path/to/youtube-trends
./scripts/deploy.sh
```

The script performs, in order (it aborts on the first failure):

1. **`.env` validation** — aborts if `.env` is missing, tracked by git, or `YT_API_KEY` is empty. Values are never printed.
2. **Secrets Manager push** — writes `YT_API_KEY` and `AWS_BEARER_TOKEN_BEDROCK` to the secret (`youtube-trends/app` by default, `APP_SECRET_NAME` to override). `create-secret` first, falling back to `put-secret-value`. The value is passed via a `chmod 600` temp file (`file://` reference), never as a CLI argument, to avoid argv exposure.
3. **Validation gates** — `backend/.venv/bin/pytest -q` and `frontend` `npx tsc --noEmit && npm run test && npm run build`. Use the Node.js 22 runtime selected by `.nvmrc`.
4. **CDK deploy** — `npx aws-cdk@2 deploy YoutubeTrendsStack --require-approval never`. The system `cdk` binary is version-incompatible with this project; always `npx aws-cdk@2`. The Docker multi-stage image build (build context = repository root) happens inside this step.
5. **Smoke test** — reads the `SiteUrl` output from CloudFormation and runs `./scripts/smoke.sh <SiteUrl>`.

### 2. Read the smoke result

`smoke.sh` checks: `/healthz` 200, SPA index 200, `/api/trending` 200, `/api/categories` 200, `scope=999` 400, `/api/nonexistent` 404 (app-layer, not gateway). `POST /api/brief` status is informational only — 200/503/409 are all normal (`000` means connection failure).

```bash
# Manual re-run if needed
SITE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue" --output text)
./scripts/smoke.sh "$SITE"
```

## Verification
- [ ] `deploy.sh` exited 0 (any gate failure stops the pipeline).
- [ ] All smoke checks report PASS; brief INFO status is 200/503/409, not 000.
- [ ] The site loads at `SiteUrl` in a browser (CloudFront propagation can take a few minutes right after deploy).

## Rollback
CloudFormation rolls back automatically when `cdk deploy` fails mid-deployment — the previous task set keeps serving. To roll back a bad but successfully deployed release, check out the previous good commit and run `./scripts/deploy.sh` again.

## Notes
- **Secret-only change deploys nothing**: if only secret values changed, the CDK template is identical and `cdk deploy` reports "no changes" — running Fargate tasks read the secret only at container startup. Force a redeployment (see [secret-rotation.md](secret-rotation.md)):

  ```bash
  CLUSTER=$(aws ecs list-clusters --region ap-northeast-2 \
    --query "clusterArns[?contains(@,'YoutubeTrendsStack')]" --output text)
  SERVICE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
    --stack-name YoutubeTrendsStack \
    --query "Stacks[0].Outputs[?OutputKey=='ServiceName'].OutputValue" --output text)
  aws ecs update-service --region ap-northeast-2 \
    --cluster "$CLUSTER" --service "$SERVICE" --force-new-deployment
  ```

- **CloudFront propagation** takes a few minutes; if `ORIGIN_VERIFY_TOKEN` is not pinned in `.env`, the site can return 403 during that window.
- **Never echo secrets** — do not add debugging that prints `.env` values or the secret JSON.
- `SiteUrl` is account-bound and changes on redeploy to a fresh account.
- Last verified: 2026-12-31 — [deployment and live verification record](../verification/2026-12-31-collection-alarm-deployment.md).

---

<a id="한국어"></a>

# 한국어

## 개요
`./scripts/deploy.sh` 단일 명령으로 전체 스택(백엔드 컨테이너 + 프론트 정적 빌드 + 인프라)을 프로덕션에 배포하고, `./scripts/smoke.sh`로 라이브 사이트를 검증한다.

## 사용 시점
- 코드 변경(백엔드·프론트·인프라)을 프로덕션에 릴리스할 때.
- 변경된 시크릿 값을 다시 push할 때 (참고 절의 주의 — 시크릿만 바뀐 경우 강제 재배포가 필요하다).

## 사전 요구 사항
- `ap-northeast-2` 리전 AWS CLI v2 자격 증명 (Secrets Manager, CloudFormation, ECS, ECR 권한).
- 로컬에서 Docker 실행 중 — `cdk deploy`가 이 머신에서 백엔드 이미지를 빌드한다.
- `backend/.venv` 설치 완료, `frontend` 의존성 설치 완료(`npm ci`) — 스크립트가 이것으로 테스트/빌드 게이트를 돌린다.
- 저장소 루트에 작성된 `.env` (git 비추적). 시크릿 값은 절대 출력·로깅하지 않는다.

## 절차

### 1. 저장소 루트에서 파이프라인 실행

```bash
cd /path/to/youtube-trends
./scripts/deploy.sh
```

스크립트는 다음을 순서대로 수행한다 (첫 실패에서 중단된다):

1. **`.env` 검증** — `.env` 부재, git 추적 중, `YT_API_KEY` 공백이면 중단한다. 값은 출력하지 않는다.
2. **Secrets Manager push** — `YT_API_KEY`와 `AWS_BEARER_TOKEN_BEDROCK`을 시크릿(기본 `youtube-trends/app`, `APP_SECRET_NAME`으로 변경)에 기록한다. `create-secret` 실패 시 `put-secret-value`로 폴백한다. 값은 CLI 인자가 아니라 `chmod 600` 임시 파일(`file://` 참조)로 전달해 argv 노출을 막는다.
3. **검증 게이트** — `backend/.venv/bin/pytest -q`, `frontend`의 `npx tsc --noEmit && npm run test && npm run build`. `.nvmrc`가 선택하는 Node.js 22 환경을 사용한다.
4. **CDK 배포** — `npx aws-cdk@2 deploy YoutubeTrendsStack --require-approval never`. 시스템 `cdk`는 이 프로젝트와 버전 비호환이므로 반드시 `npx aws-cdk@2`를 쓴다. Docker 멀티스테이지 이미지 빌드(빌드 컨텍스트 = 저장소 루트)는 이 단계 안에서 수행된다.
5. **스모크 테스트** — CloudFormation의 `SiteUrl` Output을 조회해 `./scripts/smoke.sh <SiteUrl>`을 실행한다.

### 2. 스모크 결과 판독

`smoke.sh`는 다음을 검사한다: `/healthz` 200, SPA index 200, `/api/trending` 200, `/api/categories` 200, `scope=999` 400, `/api/nonexistent` 404(게이트웨이가 아닌 앱 계층 판정). `POST /api/brief` 상태는 기록만 한다 — 200/503/409 모두 정상이다(`000`이면 연결 실패).

```bash
# 필요 시 수동 재실행
SITE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue" --output text)
./scripts/smoke.sh "$SITE"
```

## 검증
- [ ] `deploy.sh`가 0으로 종료했다 (게이트 하나라도 실패하면 파이프라인이 멈춘다).
- [ ] 스모크 검사 전부 PASS, brief INFO 상태는 200/503/409(000 아님).
- [ ] 브라우저에서 `SiteUrl` 접속 확인 (배포 직후 CloudFront 전파에 수 분 걸릴 수 있다).

## 롤백
`cdk deploy`가 배포 중 실패하면 CloudFormation이 자동 롤백한다 — 이전 태스크 세트가 계속 서빙된다. 배포는 성공했으나 릴리스가 잘못된 경우, 직전 정상 커밋을 체크아웃해 `./scripts/deploy.sh`를 다시 실행한다.

## 참고
- **시크릿만 바뀌면 아무것도 배포되지 않는다**: 시크릿 값만 변경된 경우 CDK 템플릿이 동일해 `cdk deploy`가 "no changes"로 끝난다 — 실행 중인 Fargate 태스크는 시크릿을 컨테이너 기동 시점에만 읽는다. 강제 재배포한다 ([secret-rotation.md](secret-rotation.md) 참조):

  ```bash
  CLUSTER=$(aws ecs list-clusters --region ap-northeast-2 \
    --query "clusterArns[?contains(@,'YoutubeTrendsStack')]" --output text)
  SERVICE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
    --stack-name YoutubeTrendsStack \
    --query "Stacks[0].Outputs[?OutputKey=='ServiceName'].OutputValue" --output text)
  aws ecs update-service --region ap-northeast-2 \
    --cluster "$CLUSTER" --service "$SERVICE" --force-new-deployment
  ```

- **CloudFront 전파**는 수 분 걸린다. `.env`에 `ORIGIN_VERIFY_TOKEN`을 고정하지 않으면 그 사이 403이 발생할 수 있다.
- **시크릿 값 출력 금지** — `.env` 값이나 시크릿 JSON을 출력하는 디버깅을 추가하지 않는다.
- `SiteUrl`은 계정 종속이며 새 계정에 재배포하면 변경된다.
- 최종 검증일: 2026-12-31 — [배포·라이브 검증 기록](../verification/2026-12-31-collection-alarm-deployment.md).

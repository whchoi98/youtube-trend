# Runbook: Secret Rotation

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## Overview
Rotate `YT_API_KEY` (and, with the same steps, `AWS_BEARER_TOKEN_BEDROCK`) without downtime. The order matters: the new key goes live and is verified **before** the old key is disabled, because running Fargate tasks read the secret **only at container startup** — updating the Secrets Manager value alone changes nothing for running tasks.

## When to Use
- Suspected key exposure (e.g. `.env` was accidentally tracked by git — `deploy.sh` refuses to deploy in that state).
- Periodic key rotation.
- Replacing a key disabled or restricted by the issuer.

## Prerequisites
- AWS CLI v2 credentials for `ap-northeast-2` (Secrets Manager, CloudFormation, ECS).
- Access to the issuer console: Google Cloud Console for `YT_API_KEY`, the Bedrock API key console for `AWS_BEARER_TOKEN_BEDROCK`.
- A deployable checkout (Docker, `backend/.venv`, `frontend` deps) — step 2 runs `./scripts/deploy.sh`.

## Procedure

### 1. Issue a new key — do not disable the old one yet
Create a new key at the issuer (Google Cloud Console: YouTube Data API v3 key). The old key must stay active until verification succeeds, so a failed rotation can roll back.

### 2. Replace the value in `.env` and push
Edit the local `.env` to the new key. `.env` is gitignored — double-check it is not committed. Then:

```bash
./scripts/deploy.sh
```

This updates the Secrets Manager secret (`put-secret-value`). Never print the key value anywhere.

### 3. Force a new deployment (the startup-only pitfall)
Fargate tasks read the secret only at container startup, and a secret-only change leaves the CDK template unchanged, so `cdk deploy` reports "no changes" and does **not** replace tasks. Force it:

```bash
CLUSTER=$(aws ecs list-clusters --region ap-northeast-2 \
  --query "clusterArns[?contains(@,'YoutubeTrendsStack')]" --output text)
SERVICE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='ServiceName'].OutputValue" --output text)
aws ecs update-service --region ap-northeast-2 \
  --cluster "$CLUSTER" --service "$SERVICE" --force-new-deployment
```

Wait until the service settles on a single PRIMARY deployment with the desired running count:

```bash
aws ecs describe-services --region ap-northeast-2 \
  --cluster "$CLUSTER" --services "$SERVICE" \
  --query "services[0].deployments[].{status:status,running:runningCount,desired:desiredCount}"
```

### 4. Confirm the next hourly collection
Collection runs at the top of every hour. After the next top of the hour, confirm the new key actually collects:

```bash
SITE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue" --output text)
curl -s -o /dev/null -w "%{http_code}\n" "$SITE/api/trending"
```

Expect 200 with fresh data (the home hero shows the latest chart-in time). If collection failed with the new key, the collector logs `collect: ... failed status=403` in the task logs and the hour's snapshot is missing.

### 5. Disable the old key at the issuer
Only after the new task is healthy and a collection has succeeded, disable/delete the old key in the Google Cloud Console (or revoke the old Bedrock key).

## Verification
- [ ] Secret push succeeded (`OK: 시크릿 push 완료` from `deploy.sh`).
- [ ] ECS service settled on one PRIMARY deployment; new tasks are healthy.
- [ ] The first top-of-the-hour collection after rotation produced a fresh snapshot (`/api/trending` returns current data).
- [ ] Old key disabled at the issuer — and not before the checks above.

## Rollback
The old key is still active until step 5. Put the old key back into `.env`, run `./scripts/deploy.sh` again, and repeat step 3 (`--force-new-deployment`).

## Notes
- The same procedure rotates `AWS_BEARER_TOKEN_BEDROCK`; verification differs — `POST /api/brief` returning 200 (or 409 while generating) instead of 503 confirms the token works.
- If rotation was triggered by `.env` being tracked in git: `git rm --cached .env` first, then treat the exposed keys as compromised and rotate all of them.
- Last verified: 2026-08-18

---

<a id="한국어"></a>

# 한국어

## 개요
`YT_API_KEY`를 (같은 절차로 `AWS_BEARER_TOKEN_BEDROCK`도) 무중단으로 회전한다. 순서가 중요하다: 실행 중인 Fargate 태스크는 시크릿을 **컨테이너 기동 시점에만** 읽으므로 Secrets Manager 값만 바꿔서는 실행 중 태스크에 아무 변화가 없다. 새 키가 반영·검증된 **뒤에만** 구 키를 비활성화한다.

## 사용 시점
- 키 노출 의심 (예: `.env`가 실수로 git에 추적됨 — 이 상태에서는 `deploy.sh`가 배포를 거부한다).
- 정기 키 회전.
- 발급처에서 비활성화·제한된 키의 교체.

## 사전 요구 사항
- `ap-northeast-2` 리전 AWS CLI v2 자격 증명 (Secrets Manager, CloudFormation, ECS).
- 발급처 콘솔 접근: `YT_API_KEY`는 Google Cloud Console, `AWS_BEARER_TOKEN_BEDROCK`은 Bedrock API 키 콘솔.
- 배포 가능한 체크아웃 (Docker, `backend/.venv`, `frontend` 의존성) — 2단계에서 `./scripts/deploy.sh`를 실행한다.

## 절차

### 1. 새 키 발급 — 구 키는 아직 비활성화하지 않는다
발급처에서 새 키를 만든다 (Google Cloud Console: YouTube Data API v3 키). 검증이 끝날 때까지 구 키를 살려 둬야 회전 실패 시 롤백할 수 있다.

### 2. `.env` 값 교체 후 push
로컬 `.env`의 값을 새 키로 교체한다. `.env`는 gitignore 대상이다 — 커밋 여부를 다시 확인한다. 이후:

```bash
./scripts/deploy.sh
```

Secrets Manager 시크릿 값이 갱신된다(`put-secret-value`). 키 값은 어디에도 출력하지 않는다.

### 3. 강제 재배포 (기동 시점 읽기 함정)
Fargate 태스크는 시크릿을 컨테이너 기동 시점에만 읽고, 시크릿만 바뀐 경우 CDK 템플릿이 동일해 `cdk deploy`가 "no changes"로 끝나 태스크를 교체하지 **않는다**. 강제한다:

```bash
CLUSTER=$(aws ecs list-clusters --region ap-northeast-2 \
  --query "clusterArns[?contains(@,'YoutubeTrendsStack')]" --output text)
SERVICE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='ServiceName'].OutputValue" --output text)
aws ecs update-service --region ap-northeast-2 \
  --cluster "$CLUSTER" --service "$SERVICE" --force-new-deployment
```

서비스가 PRIMARY 배포 하나로 수렴하고 원하는 태스크 수가 실행될 때까지 기다린다:

```bash
aws ecs describe-services --region ap-northeast-2 \
  --cluster "$CLUSTER" --services "$SERVICE" \
  --query "services[0].deployments[].{status:status,running:runningCount,desired:desiredCount}"
```

### 4. 다음 정시 수집 확인
수집은 매시 정각에 돈다. 다음 정각 이후 새 키로 수집이 실제로 성공했는지 확인한다:

```bash
SITE=$(aws cloudformation describe-stacks --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue" --output text)
curl -s -o /dev/null -w "%{http_code}\n" "$SITE/api/trending"
```

200과 함께 최신 데이터가 나와야 한다(홈 히어로에 최신 차트인 시간이 표시된다). 새 키로 수집이 실패하면 태스크 로그에 `collect: ... failed status=403`이 남고 해당 시각 스냅샷이 비게 된다.

### 5. 발급처에서 구 키 비활성화
새 태스크가 정상이고 수집 성공을 확인한 뒤에만 Google Cloud Console에서 구 키를 비활성화/삭제한다 (Bedrock 구 키는 폐기한다).

## 검증
- [ ] 시크릿 push 성공 (`deploy.sh`의 `OK: 시크릿 push 완료`).
- [ ] ECS 서비스가 PRIMARY 배포 하나로 수렴하고 새 태스크가 정상(healthy)이다.
- [ ] 회전 후 첫 정시 수집이 새 스냅샷을 생성했다 (`/api/trending`이 최신 데이터를 반환).
- [ ] 구 키를 발급처에서 비활성화했다 — 위 확인들보다 먼저 하지 않는다.

## 롤백
5단계 전까지 구 키가 살아 있다. `.env`를 구 키로 되돌리고 `./scripts/deploy.sh`를 다시 실행한 뒤 3단계(`--force-new-deployment`)를 반복한다.

## 참고
- `AWS_BEARER_TOKEN_BEDROCK`도 같은 절차로 회전한다. 검증만 다르다 — `POST /api/brief`가 503이 아닌 200(생성 중이면 409)을 반환하면 토큰이 동작하는 것이다.
- `.env`의 git 추적이 회전 계기라면: 먼저 `git rm --cached .env` 후, 노출된 키 전부를 유출로 간주해 회전한다.
- 최종 검증일: 2026-08-18

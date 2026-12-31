# Runbook: Collection Alarm

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## Overview
The CloudWatch alarm `youtube-trends-collection-stalled` emails you when no hourly collection has succeeded for 75 minutes, and again when collection recovers. A missed collection is reported roughly 20 minutes after the hour, or about 10 minutes later if the task itself is down and writes no logs.

The alarm watches for the absence of the success log (`collect done bucket=...`), so it also covers a stopped task or a dead scheduler. It does not report partial failures: when only some categories, regions or charts fail, the collection still counts as a success.

## When to Use
- Setting up or changing the alarm recipient.
- You received the email `ALARM: "youtube-trends-collection-stalled"`.

## Prerequisites
- AWS CLI v2 credentials for `ap-northeast-2` (CloudFormation, CloudWatch, Logs, ECS, SNS).

## Procedure

### 1. Set up the recipient
1. Set `ALARM_EMAIL` in `.env`. The alarm is created without it, but no email is sent and CDK prints a warning.
2. Run `./scripts/deploy.sh`.
3. Open the confirmation email from AWS and click the link. Nothing is delivered until the subscription is confirmed.

Until the first hourly collection after the initial deployment, the alarm can be in `ALARM` because the metric has no history yet.

Send a test notification. The alarm returns to its real state at the next evaluation:

```bash
aws cloudwatch set-alarm-state --region ap-northeast-2 \
  --alarm-name youtube-trends-collection-stalled \
  --state-value ALARM --state-reason "delivery test"
```

Without `ALARM_EMAIL`, check the state yourself. `OK` is normal:

```bash
aws cloudwatch describe-alarms --region ap-northeast-2 \
  --alarm-names youtube-trends-collection-stalled \
  --query 'MetricAlarms[0].[StateValue,StateUpdatedTimestamp,StateReason]' --output text
```

### 2. Find the cause after an alarm

```bash
LOG_GROUP=$(aws cloudformation describe-stack-resources --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "StackResources[?ResourceType=='AWS::Logs::LogGroup'].PhysicalResourceId" --output text)
aws logs filter-log-events --region ap-northeast-2 --log-group-name "$LOG_GROUP" \
  --start-time $(( ($(date +%s) - 10800) * 1000 )) \
  --filter-pattern '?"collect done" ?"collect:" ?ERROR' \
  --query 'events[].message' --output text
```

| What the logs show | Likely cause | Action |
|---|---|---|
| `collect: ALL scope failed status=403` | YouTube API key restriction or exhausted quota | Check the key and quota in Google Cloud Console; replace the key with [secret-rotation.md](secret-rotation.md) |
| `collect: ALL scope failed` with another status | YouTube outage or outbound network failure | Check the NAT path; if it is an outage, wait for the next hour |
| `ERROR` with a stack trace | DynamoDB or application error | Fix the cause and redeploy |
| No logs at all | The task is not running | Check ECS service events and stopped-task reasons |

### 3. Recover
Collection runs only at minute 0. Restarting the task does not collect immediately, and a missed hour cannot be filled in later.

## Verification
- [ ] The next hourly collection logs `collect done bucket=...`.
- [ ] The alarm returns to `OK` and a recovery email arrives.

## Rollback
Clear `ALARM_EMAIL` and redeploy to stop the emails. The alarm and topic remain.

## Notes
- The filter text in `infra/stacks/monitoring.py` must match the log line in `backend/app/collector/run.py`. `infra/tests/test_monitoring.py` checks this.
- The email address is stored in the generated CloudFormation template as a subscription endpoint. Do not commit or publish `cdk.out`.

---

<a id="한국어"></a>

# 한국어

## 개요
CloudWatch 경보 `youtube-trends-collection-stalled`는 정각 수집이 75분 동안 한 번도 성공하지 못하면 이메일을 보내고, 수집이 복구되면 다시 알린다. 빠진 수집은 정각에서 약 20분 뒤에 알린다. 태스크가 멈춰 로그가 전혀 없을 때는 약 10분 더 걸린다.

성공 로그(`collect done bucket=...`)가 없는 상태를 감시하므로 태스크나 스케줄러가 멈춘 경우도 알린다. 부분 실패는 알리지 않는다. 일부 분야, 국가, 차트만 실패하면 수집 성공으로 본다.

## 사용 시점
- 경보를 받을 주소를 설정하거나 바꿀 때.
- `ALARM: "youtube-trends-collection-stalled"` 이메일을 받았을 때.

## 사전 요구 사항
- `ap-northeast-2` 리전 AWS CLI v2 자격 증명 (CloudFormation, CloudWatch, Logs, ECS, SNS 권한).

## 절차

### 1. 받을 주소 설정
1. `.env`에 `ALARM_EMAIL`을 설정한다. 비워 두어도 경보는 생성되지만 이메일은 발송되지 않고 CDK가 경고를 출력한다.
2. `./scripts/deploy.sh`를 실행한다.
3. AWS가 보낸 확인 이메일의 링크를 누른다. 구독을 확인하기 전에는 알림이 오지 않는다.

최초 배포 후 첫 정각 수집까지는 지표 기록이 없어 경보가 `ALARM` 상태일 수 있다.

시험 알림을 보낸다. 경보는 다음 평가 때 실제 상태로 돌아간다.

```bash
aws cloudwatch set-alarm-state --region ap-northeast-2 \
  --alarm-name youtube-trends-collection-stalled \
  --state-value ALARM --state-reason "delivery test"
```

`ALARM_EMAIL`을 쓰지 않으면 상태를 직접 확인한다. `OK`가 정상이다.

```bash
aws cloudwatch describe-alarms --region ap-northeast-2 \
  --alarm-names youtube-trends-collection-stalled \
  --query 'MetricAlarms[0].[StateValue,StateUpdatedTimestamp,StateReason]' --output text
```

### 2. 경보를 받은 뒤 원인 확인

```bash
LOG_GROUP=$(aws cloudformation describe-stack-resources --region ap-northeast-2 \
  --stack-name YoutubeTrendsStack \
  --query "StackResources[?ResourceType=='AWS::Logs::LogGroup'].PhysicalResourceId" --output text)
aws logs filter-log-events --region ap-northeast-2 --log-group-name "$LOG_GROUP" \
  --start-time $(( ($(date +%s) - 10800) * 1000 )) \
  --filter-pattern '?"collect done" ?"collect:" ?ERROR' \
  --query 'events[].message' --output text
```

| 로그 내용 | 유력한 원인 | 조치 |
|---|---|---|
| `collect: ALL scope failed status=403` | YouTube API 키 제한 또는 할당량 소진 | Google Cloud Console에서 키와 할당량을 확인하고, 키를 바꿔야 하면 [secret-rotation.md](secret-rotation.md)를 따른다 |
| 다른 상태 코드의 `collect: ALL scope failed` | YouTube 장애 또는 외부 통신 실패 | NAT 경로를 확인한다. YouTube 장애면 다음 정각을 기다린다 |
| 스택 추적이 있는 `ERROR` | DynamoDB 또는 앱 오류 | 원인을 고치고 재배포한다 |
| 로그가 전혀 없음 | 태스크가 실행되지 않음 | ECS 서비스 이벤트와 중지된 태스크의 사유를 확인한다 |

### 3. 복구
수집은 매시 0분에만 실행된다. 태스크를 재시작해도 바로 수집하지 않으며 빠진 시간은 나중에 채울 수 없다.

## 검증
- [ ] 다음 정각 수집에서 `collect done bucket=...` 로그가 남는다.
- [ ] 경보가 `OK`로 돌아오고 복구 이메일이 온다.

## 롤백
이메일을 멈추려면 `ALARM_EMAIL`을 비우고 재배포한다. 경보와 토픽은 남는다.

## 참고
- `infra/stacks/monitoring.py`의 필터 문구는 `backend/app/collector/run.py`의 로그와 같아야 한다. `infra/tests/test_monitoring.py`가 확인한다.
- 이메일 주소는 생성된 CloudFormation 템플릿에 구독 주소로 들어간다. `cdk.out`을 커밋하거나 공개하지 않는다.

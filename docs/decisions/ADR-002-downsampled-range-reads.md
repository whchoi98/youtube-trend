# ADR-002: Downsampled range reads for category share beyond 96 hours

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## Status
Accepted (2026-08-18)

## Context
Users asked to see category share over a week or a month, but `GET /api/trends/categories` capped `hours` at 96. The cap was set in commit de2d5ac for a hard reason: an ALL-scope snapshot is roughly 11 KB per hour bucket, so a full-range DynamoDB Query approaches the 1 MB response limit near 96 buckets. Raising the cap requires changing how the range is read, not just the validation bound.

## Options Considered

### Option 1: Keep the 96-hour cap
- **Pros**: No code change; read path stays a single bounded Query.
- **Cons**: The user need (weekly/monthly share) remains unmet.

### Option 2: Paginated full-range Query
- **Pros**: Full 1-hour resolution over any range.
- **Cons**: A month is ~720 buckets, roughly 10 MB of reads per request; read cost and latency scale linearly with `hours` on an unauthenticated endpoint.

### Option 3: Fixed-interval GetItem downsampling (chosen)
- **Pros**: Read volume is constant regardless of range (at most 96 sampled buckets plus anchor back-search); no pagination machinery.
- **Cons**: Resolution drops beyond 96 hours; `entered`/`exited` semantics change to per-sample-interval deltas.

## Decision
Raise the `hours` cap of `GET /api/trends/categories` from 96 to 720. Ranges up to 96 hours keep the existing full-bucket Query. Beyond 96 hours, the store reads samples at `step = ceil(hours / 96)` hour intervals via GetItem (`store.snapshots_sampled`): the anchor is the floor bucket of `until`, and if that bucket is missing (request between the top of the hour and collection completion, or a failed collection) it backs off 1 hour at a time up to `step - 1` times to the newest existing bucket, then steps backward from there, skipping empty buckets. The response carries `stepHours` so clients can label the sampling interval. This explicitly reverses the 96-hour cap decision recorded in commit de2d5ac.

## Consequences

### Positive
- Weekly/monthly share views work with constant read volume (≤ 96 points + anchor search ≤ step - 1 GetItems).
- No pagination code; the read path stays simple and testable.

### Negative
- `entered`/`exited` become deltas over the sample interval rather than hourly changes; the UI labels this as "N시간 간격 샘플" when `stepHours > 1`.
- The first sampled bucket has `entered`/`exited` of `null` (no previous sample to compare — the null-vs-0 contract, not an error).
- Chart resolution degrades beyond 96 hours; this is accepted as the trade-off for constant reads.

## References
- `backend/app/api/trends.py` — cap, step computation, `stepHours` in the response
- `backend/app/store/table.py` — `snapshots_sampled` (anchor back-search, gap skipping)
- `backend/tests/test_table.py` — sampling and anchor back-search tests
- Reversed decision: commit de2d5ac ("fix: final review findings — index no-cache, hours cap, origin token guidance")

---

<a id="한국어"></a>

# 한국어

## 상태
승인됨 (2026-08-18)

## 배경
사용자가 카테고리 점유율을 일주일·한 달 단위로 보고 싶어 했지만 `GET /api/trends/categories`의 `hours` 상한은 96이었다. 이 캡은 de2d5ac 커밋에서 명확한 이유로 정해졌다: ALL 스코프 스냅샷이 시간 버킷당 약 11KB라서 전 범위 DynamoDB Query가 96버킷 부근에서 응답 1MB 한도에 근접한다. 상한을 올리려면 검증 경계만이 아니라 범위를 읽는 방식 자체를 바꿔야 한다.

## 검토한 옵션

### 옵션 1: 96시간 캡 유지
- **장점**: 코드 무변경, 읽기 경로가 단일 유한 Query로 유지됨.
- **단점**: 사용자 요구(주간/월간 점유율)가 충족되지 않음.

### 옵션 2: 페이지네이션 전체 읽기
- **장점**: 어떤 범위든 1시간 해상도 유지.
- **단점**: 한 달이면 약 720버킷, 요청당 약 10MB 읽기. 무인증 엔드포인트에서 읽기 비용·지연이 `hours`에 선형 비례.

### 옵션 3: 고정 간격 GetItem 다운샘플 (채택)
- **장점**: 읽기량이 기간과 무관하게 상수(샘플 최대 96버킷 + 앵커 후퇴 탐색). 페이지네이션 장치 불필요.
- **단점**: 96시간 초과에서 해상도 저하. `entered`/`exited` 의미가 샘플 간격 변화량으로 바뀜.

## 결정
`GET /api/trends/categories`의 `hours` 상한을 96에서 720으로 올린다. 96시간 이하는 기존 전 버킷 Query를 유지한다. 96시간 초과는 `step = ceil(hours / 96)` 시간 간격 버킷을 GetItem으로 점조회한다(`store.snapshots_sampled`): 앵커는 `until`의 floor 버킷이며, 그 버킷이 비어 있으면(정각~수집 완료 사이 요청, 해당 시각 수집 실패) 1시간씩 최대 `step - 1`회 후퇴해 가장 새로운 실존 버킷을 앵커로 삼은 뒤 거기서부터 step 간격으로 과거로 이동하고, 수집 공백 버킷은 건너뛴다. 응답에 `stepHours`를 실어 클라이언트가 샘플 간격을 표기할 수 있게 한다. 이 결정은 de2d5ac 커밋에서 정한 96 캡 결정을 명시적으로 반전한다.

## 영향

### 긍정적
- 주간/월간 점유율 뷰가 상수 읽기량(샘플 ≤96포인트 + 앵커 탐색 ≤step-1회 GetItem)으로 동작한다.
- 페이지네이션 코드가 없어 읽기 경로가 단순하고 테스트 가능하게 유지된다.

### 부정적
- `entered`/`exited`가 시간당 변화가 아니라 샘플 간격 변화량이 된다. UI는 `stepHours > 1`일 때 "N시간 간격 샘플"로 표기한다.
- 첫 샘플 버킷의 `entered`/`exited`는 `null`이다(비교할 이전 샘플 없음 — null vs 0 계약, 오류가 아니다).
- 96시간 초과 구간의 차트 해상도 저하를 상수 읽기량의 트레이드오프로 수용한다.

## 참고 자료
- `backend/app/api/trends.py` — 상한, step 계산, 응답의 `stepHours`
- `backend/app/store/table.py` — `snapshots_sampled` (앵커 후퇴 탐색, 공백 스킵)
- `backend/tests/test_table.py` — 샘플링·앵커 후퇴 탐색 테스트
- 반전된 결정: de2d5ac 커밋 ("fix: final review findings — index no-cache, hours cap, origin token guidance")

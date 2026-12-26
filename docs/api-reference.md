# API Reference

YouTube Trends 백엔드 API 명세다. 소스 기준: `backend/app/api/`(라우터), `backend/app/derive.py`(파생 필드), `backend/app/main.py`(오류 핸들러·`/healthz`). 코드와 이 문서가 다르면 코드가 우선한다.

## Base URL

| 환경 | URL |
|------|-----|
| 라이브 | `https://d2y73ug3aaah05.cloudfront.net` (계정 종속 — 재배포 시 변동, 스택 출력 `SiteUrl` 참조) |
| 로컬 | `http://localhost:8000` |

## 인증

뷰어 인증은 없다(공개 API). CloudFront → ALB 구간의 `X-Origin-Verify` 헤더 검사는 인프라 계층 방어이며, ALB DNS로 직접 접근하면 헤더 불일치로 `403 forbidden`(text/plain)이 반환된다. 정상 경로는 항상 CloudFront 도메인이다.

## 공통 오류 계약

모든 오류 응답은 `{"error": "<한국어 메시지>"}` JSON + 4xx/5xx 상태 코드다. FastAPI 기본 422 검증 오류(detail 배열)는 노출되지 않고 400으로 변환된다.

| 코드 | 의미 | 예시 body |
|------|------|-----------|
| 400 | 잘못된 파라미터/요청 body (scope/chartId 오류, hours 범위 초과, 검증 실패) | `{"error": "지원하지 않는 분야입니다"}`, `{"error": "지원하지 않는 차트입니다"}`, `{"error": "잘못된 요청입니다"}` |
| 404 | 미등록 `/api/*` 경로 (SPA 폴백 대상이 아님) | `{"error": "찾을 수 없습니다"}` |
| 409 | 아직 데이터가 없어 처리 불가 (수집 전, 어제 기준 없음) | `{"error": "표시할 목록이 아직 없습니다"}` |
| 502 | LLM 상류(Bedrock) 오류 | `{"error": "분석 생성에 실패했습니다", "code": 500}` |
| 503 | LLM 미설정 (`AWS_BEARER_TOKEN_BEDROCK` 없음) | `{"error": "브리핑 기능이 설정되지 않았습니다", "enabled": false}` |

## scope 값

`scope`를 받는 엔드포인트의 유효값은 `all` 또는 고정 8개 카테고리 id다: `10`(음악), `20`(게임), `24`(엔터테인먼트), `25`(뉴스/정치), `17`(스포츠), `1`(영화/애니메이션), `28`(과학기술), `23`(코미디). 그 외 값은 400이다.

## 카드 스키마 (16필드)

`GET /api/trending` 배열 원소의 스키마다. 수집 원본 12필드 + 파생 4필드로 구성된다. `/api/home`·`/api/quiz`의 카드도 같은 스키마이며, AI 태깅이 있으면 `tags` 객체(`topics`/`age`/`vibe`/`comment`)가 추가로 병합될 수 있다.

| 필드 | 타입 | 출처 | 설명 |
|------|------|------|------|
| `rank` | int | 수집 | 현재 순위 (1부터) |
| `videoId` | string | 수집 | YouTube 영상 ID |
| `title` | string | 수집 | 제목 |
| `channel` | string | 수집 | 채널명 |
| `views` | int | 수집 | 조회수. 상류 값이 비정상이면 `0` (절대 null 아님) |
| `likes` | int | 수집 | 좋아요 수. 상류 값이 비정상이면 `0` (절대 null 아님) |
| `category` | string | 수집 | 카테고리 한글명 (미지정 시 `"기타"`) |
| `categoryId` | string | 수집 | YouTube videoCategoryId |
| `thumbnail` | string | 수집 | 고화질 썸네일 URL |
| `publishedAt` | string | 수집 | 게시 시각 (ISO 8601) |
| `channelId` | string | 수집 | YouTube 채널 ID |
| `description` | string | 수집 | 영상 설명 (공백 정리 후 200자 절단 — 히어로 소개·프리뷰 카드용) |
| `baseline` | string \| null | 파생 | 비교 기준 스냅샷의 `capturedAt` (ISO 8601) |
| `prevRank` | int \| null | 파생 | 기준 스냅샷에서의 순위 |
| `delta` | int \| null | 파생 | `prevRank - rank` (양수 = 상승) |
| `viewsPerHour` | int \| null | 파생 | 기준 스냅샷과 최신 스냅샷의 수집 시각 차이로 나눈 시간당 조회수 증가 (요청 시각과 무관) |

### null vs 0 계약

- **`views`/`likes`의 `0`** — "값 없음이 0으로 정규화됨" 또는 실제 0. 이 두 필드는 null이 되지 않는다.
- **파생 4필드의 `null`** — "비교 불가"를 뜻한다. 경우별로:
  - `baseline=null` → 기준 스냅샷 자체가 없음(수집 초기, 또는 1~4시간 전 스냅샷이 전부 부재/최소 연령 0.75h 미달). 이때 나머지 3필드도 전부 null이다.
  - `baseline!=null` + `prevRank=null` → **신규 진입(NEW)**. 기준 스냅샷에 이 영상이 없었다.
  - `viewsPerHour=null` → 계산 불가(신규 진입이거나 정수 검증 실패). `0`은 계산된 실제 값(성장 정체)이므로 구분해야 한다.
  - `delta=0`도 유효한 값이다(순위 유지). null("비교 불가")과 혼동하지 않는다.

---

## 엔드포인트

### 1. GET /api/home

넷플릭스형 홈 화면 데이터(히어로·인사이트 칩·분야 분포·채널 랭킹·행 구성)를 한 번에 조합해 반환한다. 기존 저장 데이터의 재조합 계층이라 새 수집·저장은 없다. 요청당 DynamoDB 호출이 많아(전체+분야 8종+국가 4종+차트 5종+스포트라이트 3종 스냅샷·기준선, 태그, 히어로 시계열) 조합 결과를 프로세스 내 30초 캐시로 재사용한다 — 프론트 60초 폴링과 정합하고 무인증 비용 증폭을 막는다.

파라미터 없음.

**응답** `200 OK`

| 필드 | 타입 | 설명 |
|------|------|------|
| `capturedAt` | string | 전체(`all`) 최신 스냅샷의 수집 시각 (ISO 8601) |
| `channels` | array \| null | "지금 뜨는 채널" 랭킹 최대 12개(`rank`, `channelId`, `name`, `thumbnail`, `subscribers` — 비공개 채널은 null, `totalViews`, `trendingCount`, `trendingViews`, `topVideoId`, `topVideoTitle`). 채널 스냅샷이 없으면 `null` |
| `tagged` | bool | 현재 버킷의 AI 태그 존재 여부 |
| `llmEnabled` | bool | Bedrock 토큰 설정 여부 (프론트 브리핑 UI 노출 제어용) |
| `insights` | string[] | LLM 없이 계산한 인사이트 칩 문구 0~4개 (파생 필드가 null이면 해당 칩 생략) |
| `categoryShares` | array | Top30 분야 분포. 고정 8분야를 정의 순서대로 `{id, name, count}`로 싣는다(count 0도 포함 — 배열 인덱스가 곧 프론트 색 슬롯). 8분야 밖 카드가 있을 때만 끝에 `{"id": "", "name": "기타", "count": n}`을 덧붙인다 |
| `hero` | object \| null | 1위 카드(16필드) + `tenureHours`(최신 버킷부터 연속 차트인 시간 버킷 수, 1 이상 실측값) + `heroThumbnail`(maxres 썸네일 URL 조립값 — videoId 형식 검증 실패 시 저장된 `thumbnail` 값) |
| `rows` | array | 행 목록. 각 행은 `{kind, title, items}` + kind별 부가 키. 빈 행은 넣지 않는다. `top10` 행의 앞 10개 카드에는 `rankHistory`(최근 6시간 `[{ts, rank}]`, `ts`는 UTC 시간 버킷, 시간 오름차순 — 기록이 없으면 `[]`)가 붙고, 11번째 이후 카드와 다른 행의 카드에는 이 키 자체가 없다 이력 조회가 실패한 카드는 `rankHistory` 키 자체를 생략한다(`[]`=기록 없음과 구분) — 홈 전체가 실패하지 않는다. |

`rows[].kind`는 10종이다: `top10`(급상승 TOP 10 — 사이드바 주제 뷰용으로 20개까지 적재, 홈 스트립은 프론트가 10개로 절단), `accel`(조회수 급증), `new`(오늘 첫 진입), `climb`(순위 역주행), `chart`(YouTube Music 5종 — `chartId` 포함), `topic`(AI 태그 주제 최대 4행), `vibe`(무드), `category`(분야별 — `categoryId` 포함), `region`(국가별 — `regionCode` 포함), `spotlight`(채널 스포트라이트 — `spotId` 포함, 맨 하단). 카드에는 AI 태깅이 있으면 `tags`가 병합된다.

주제(`topic`)·무드(`vibe`) 행은 전체 스냅샷의 순위를 그대로 보존한다. `top10` 행에 없는 21~30위 영상도 이 행에 포함될 수 있다. 분야·국가·음악 차트·채널 행은 각각의 출처 순위를 사용하므로 한국 전체 순위와 섞어 해석하지 않는다. 탐색·비교는 기존 홈/이력 API를 재사용하며 새 엔드포인트를 추가하지 않는다. 비교 지표·필터·CSV는 클라이언트가 계산한다.


```json
{
  "capturedAt": "2026-08-18T03:00:05+00:00",
  "channels": [
    {"rank": 1, "channelId": "UCabcdefgh", "name": "예시 채널", "thumbnail": "https://yt3.ggpht.com/...",
     "subscribers": 1234000, "totalViews": 987654321, "trendingCount": 2, "trendingViews": 3400000,
     "topVideoId": "abc123XYZ", "topVideoTitle": "예시 영상"}
  ],
  "tagged": true,
  "llmEnabled": true,
  "insights": ["「예시 영상」 5계단 상승", "새 진입 4편"],
  "categoryShares": [
    {"id": "10", "name": "음악", "count": 14}, {"id": "20", "name": "게임", "count": 3},
    {"id": "24", "name": "엔터테인먼트", "count": 6}, {"id": "25", "name": "뉴스/정치", "count": 2},
    {"id": "17", "name": "스포츠", "count": 1}, {"id": "1", "name": "영화/애니메이션", "count": 0},
    {"id": "28", "name": "과학기술", "count": 2}, {"id": "23", "name": "코미디", "count": 1},
    {"id": "", "name": "기타", "count": 1}
  ],
  "hero": {"rank": 1, "videoId": "abc123XYZ", "title": "예시 영상", "tenureHours": 6,
           "heroThumbnail": "https://i.ytimg.com/vi/abc123XYZ/maxresdefault.jpg"},
  "rows": [
    {"kind": "top10", "title": "지금 한국 급상승 TOP 10", "items": [
      {"rank": 1, "videoId": "abc123XYZ", "title": "예시 영상",
       "rankHistory": [{"ts": "2026-08-17T22", "rank": 3}, {"ts": "2026-08-17T23", "rank": 2}, {"ts": "2026-08-18T03", "rank": 1}]}
    ]},
    {"kind": "chart", "chartId": "songs", "title": "YouTube Music · 인기곡 (주간)", "items": []},
    {"kind": "category", "categoryId": "10", "title": "음악", "items": []}
  ]
}
```

(`hero`와 `items`의 카드 필드는 일부만 표기했다 — 실제로는 16필드 카드다. `rankHistory`는 `top10` 행 앞 10개 카드에만 붙는 부가 키다)

**오류** — `409` `{"error": "표시할 목록이 아직 없습니다"}` (첫 수집 전 — 전체 스냅샷 없음)

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/home"
```

### 2. POST /api/quiz

취향 퀴즈 3답변을 유형명과 맞춤 추천 카드로 바꾼다. 태그 vibe 일치 > 분야 가중치 > 순위 타이브레이크의 결정적 로직이며 LLM을 호출하지 않는다(태그가 없어도 분야 가중치로 동작한다).

**요청 body** (`application/json`) — 세 필드 모두 필수다.

| 필드 | 타입 | 필수 | 유효값 |
|------|------|------|--------|
| `mood` | string | 예 | `힐링`, `도파민`, `지식`, `감동` |
| `time` | string | 예 | `낮`, `심야`, `출퇴근길` |
| `style` | string | 예 | `몰입`, `가볍게`, `같이 보기` |

**응답** `200 OK` — `type`은 4×3×3=36유형의 합성명(시간 수식어 + 무드 명사 + 스타일 호칭 — 예: "한낮의 힐링 다이버", "길 위의 지식 서퍼"), `items`는 추천 카드 최대 10개(16필드 + 태그 병합).

```json
{
  "type": "새벽의 감성 메이트",
  "items": [
    {"rank": 7, "videoId": "abc123XYZ", "title": "예시 영상", "category": "영화/애니메이션"}
  ]
}
```

**오류**

| 코드 | 조건 | body |
|------|------|------|
| 400 | 유효값 밖 답변, body 검증 실패 | `{"error": "잘못된 요청입니다"}` |
| 409 | 스냅샷이 아직 없음 | `{"error": "표시할 목록이 아직 없습니다"}` |

```bash
curl -X POST "https://d2y73ug3aaah05.cloudfront.net/api/quiz" \
  -H "content-type: application/json" \
  -d '{"mood": "힐링", "time": "심야", "style": "몰입"}'
```

### 3. GET /api/trending

급상승 목록(전체 Top 30 또는 카테고리 최대 Top 20)을 파생 필드와 함께 반환한다.

| 파라미터 | 위치 | 타입 | 필수 | 설명 |
|----------|------|------|------|------|
| `scope` | query | string | 아니오 | 기본 `all`. 유효값은 위 "scope 값" 참조 |

**응답** `200 OK` — 카드 배열(16필드). 첫 수집 전이면 빈 배열 `[]`을 반환한다(오류 아님).

```json
[
  {
    "rank": 1, "videoId": "abc123XYZ", "title": "예시 영상", "channel": "예시 채널",
    "views": 1234567, "likes": 45678, "category": "음악", "categoryId": "10",
    "thumbnail": "https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg",
    "publishedAt": "2026-08-03T09:00:00Z",
    "channelId": "UCabcdefgh", "description": "예시 영상의 소개문 앞부분",
    "baseline": "2026-08-04T02:00:05+00:00", "prevRank": 3, "delta": 2, "viewsPerHour": 51234
  }
]
```

**오류** — `400` `{"error": "지원하지 않는 분야입니다"}` (scope가 유효값 밖)

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/trending?scope=10"
```

### 4. GET /api/categories

고정 8개 카테고리 목록. 파라미터 없음. 한글명은 기동 시 YouTube `videoCategories.list(hl=ko)`로 갱신을 시도하며 실패하면 기본값을 쓴다.

**응답** `200 OK`

```json
[
  {"id": "10", "name": "음악"}, {"id": "20", "name": "게임"},
  {"id": "24", "name": "엔터테인먼트"}, {"id": "25", "name": "뉴스/정치"},
  {"id": "17", "name": "스포츠"}, {"id": "1", "name": "영화/애니메이션"},
  {"id": "28", "name": "과학기술"}, {"id": "23", "name": "코미디"}
]
```

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/categories"
```

### 5. GET /api/videos/{videoId}/history

영상 하나의 순위·조회수 시계열이다.

| 파라미터 | 위치 | 타입 | 필수 | 설명 |
|----------|------|------|------|------|
| `videoId` | path | string | 예 | YouTube 영상 ID |
| `hours` | query | int | 아니오 | 조회 구간(시간). 기본 `168`, 범위 `1`~`720` |

**응답** `200 OK` — `points[].ts`는 UTC 시간 버킷(`YYYY-MM-DDTHH`), `rank`는 null 가능, `views`는 int. 존재하지 않는 `videoId`도 `200` + 빈 `points`다(404 아님).

```json
{
  "videoId": "abc123XYZ",
  "points": [
    {"ts": "2026-08-04T02", "rank": 3, "views": 1180000},
    {"ts": "2026-08-04T03", "rank": 1, "views": 1234567}
  ]
}
```

**오류** — `400` `{"error": "잘못된 요청입니다"}` (`hours` 범위 초과 등 검증 실패)

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/videos/abc123XYZ/history?hours=72"
```

### 6. GET /api/charts/{chartId}/videos/{videoId}/history

YouTube Music 차트 곡 하나의 순위·조회수 시계열이다. 수집기가 곡별로 적재하는 소형 포인트를 조회하므로 스냅샷 범위 조회와 달리 한 달(720h) 구간도 가볍다.

| 파라미터 | 위치 | 타입 | 필수 | 설명 |
|----------|------|------|------|------|
| `chartId` | path | string | 예 | 차트 id: `songs`, `mv-daily`, `mv-weekly`, `shorts`, `live` |
| `videoId` | path | string | 예 | YouTube 영상 ID |
| `hours` | query | int | 아니오 | 조회 구간(시간). 기본 `168`, 범위 `2`~`720` |

**응답** `200 OK` — 포인트 포맷은 `/api/videos/{videoId}/history`와 동일(`ts`는 UTC 시간 버킷, `rank`는 null 가능, `views`는 int)하고 `chartId`가 추가된다. 곡이 그 시각 차트에 없으면 해당 버킷 포인트 자체가 없다(차트 이탈 구간은 선이 끊긴다). 존재하지 않는 `videoId`도 `200` + 빈 `points`다(404 아님).

```json
{
  "chartId": "songs",
  "videoId": "abc123XYZ",
  "points": [
    {"ts": "2026-08-17T03", "rank": 2, "views": 45100000},
    {"ts": "2026-08-18T03", "rank": 1, "views": 45890000}
  ]
}
```

**오류** — `400` `{"error": "지원하지 않는 차트입니다"}` (`chartId` 유효값 밖), `400` `{"error": "잘못된 요청입니다"}` (`hours` 범위 초과)

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/charts/songs/videos/abc123XYZ/history?hours=720"
```

### 7. GET /api/trends/categories

전체(`all`) 스냅샷 시계열에서 카테고리 점유율과 진입/이탈 수를 집계한다.

| 파라미터 | 위치 | 타입 | 필수 | 설명 |
|----------|------|------|------|------|
| `hours` | query | int | 아니오 | 조회 구간(시간). 기본 `48`, 범위 `2`~`720`. `96` 이하는 전 버킷 Query(DynamoDB 1MB 한도를 넘으면 이어 읽음), 초과는 `step = ceil(hours/96)` 시간 간격 GetItem 다운샘플 — 포인트 수를 96 이하로 유지해 읽기량이 기간과 무관하게 상수다 |

**응답** `200 OK` — `stepHours`는 샘플 간격(96h 이하는 `1`), `shares`는 `{categoryId: Top30 내 개수}`, `entered`/`exited`는 인접 (샘플) 버킷 간 진입/이탈 영상 수다. 다운샘플 시에는 1시간이 아니라 `stepHours` 간격의 변화량이 된다. 첫 버킷은 비교 기준이 없어 둘 다 `null`이다 — 실측 `0`(변화 없음)과 혼용하지 않는다(null vs 0 계약).

```json
{
  "hours": 720,
  "stepHours": 8,
  "series": [
    {"ts": "2026-07-19T05", "shares": {"10": 8, "24": 7, "20": 5}, "entered": null, "exited": null},
    {"ts": "2026-07-19T13", "shares": {"10": 9, "24": 6, "20": 5}, "entered": 3, "exited": 3}
  ]
}
```

**오류** — `400` `{"error": "잘못된 요청입니다"}` (`hours` 범위 초과)

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/api/trends/categories?hours=720"
```

### 8. POST /api/brief

현재 스냅샷 기반 LLM 브리핑(`now`) 또는 전일 대비 비교 브리핑(`daily`)이다. (kind, scope, 시간 버킷)당 1회 생성 후 캐시된다(TTL 2일). 토큰 한도 도달로 잘린 경우 본문 끝에 잘림 안내 문구가 덧붙는다.

**요청 body** (`application/json`)

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| `scope` | string | 아니오 | 기본 `"all"`. 유효값은 "scope 값" 참조 |
| `mode` | string | 아니오 | 기본 `"now"`. `"now"` 또는 `"daily"` |

**응답** `200 OK` — `brief`는 마크다운 텍스트, `cached`는 캐시 적중 여부. `daily` 성공 시 `baseline`(기준 스냅샷 `capturedAt`)이 추가된다.

```json
{"brief": "## 지금 급상승 요약\n...", "cached": false, "baseline": "2026-08-03T03:00:05+00:00"}
```

**오류**

| 코드 | 조건 | body |
|------|------|------|
| 400 | scope/mode 유효값 밖, body 검증 실패 | `{"error": "잘못된 요청입니다"}` |
| 409 | 스냅샷이 아직 없음 | `{"error": "표시할 목록이 아직 없습니다"}` |
| 409 | `daily`인데 24~26시간 전 기준 스냅샷 없음 | `{"error": "비교할 어제 데이터가 아직 없습니다", "baseline": null}` |
| 502 | Bedrock 상류 오류 | `{"error": "분석 생성에 실패했습니다", "code": <상류 상태>}` |
| 503 | Bedrock 토큰 미설정 | `{"error": "브리핑 기능이 설정되지 않았습니다", "enabled": false}` |

```bash
curl -X POST "https://d2y73ug3aaah05.cloudfront.net/api/brief" \
  -H "content-type: application/json" \
  -d '{"scope": "all", "mode": "daily"}'
```

### 9. GET /api/brief/stream

브리핑·추이 리포트의 SSE 스트리밍 판이다. `mode=now|daily`는 `POST /api/brief`, `mode=trend`는 `POST /api/trends/report`와 같은 내용을 Bedrock ConverseStream 토큰 단위로 흘려보내며, 캐시 규칙도 동일하다((kind, scope, 시간 버킷)당 1회 생성, TTL 2일 — 캐시 히트 시 전체 본문이 `delta` 1건으로 온다).

| 파라미터 | 위치 | 타입 | 필수 | 설명 |
|----------|------|------|------|------|
| `scope` | query | string | 아니오 | 기본 `all`. 유효값은 "scope 값" 참조 |
| `mode` | query | string | 아니오 | 기본 `now`. `now`(현재 브리핑) / `daily`(전일 대비 브리핑) / `trend`(48시간 추이 리포트) |

**응답** `200 OK` — `text/event-stream`. 이벤트 순서는 `step`* → `delta`* → `done`이다.

| 이벤트 | data | 설명 |
|--------|------|------|
| `step` | `{"label": "<단계명>", "ms": <int \| null>}` | 파이프라인 트레이스(스냅샷/캐시 조회, 집계, 프롬프트 구성, Bedrock 호출, 캐시 저장). `ms`는 소요 시간(밀리초)이며 계측하지 않는 단계는 `null` |
| `delta` | `{"text": "<텍스트 조각>"}` | LLM 토큰 조각. 이어 붙이면 전체 마크다운 본문 |
| `done` | `{"cached": <bool>, "baseline"?: "<ISO 8601>"}` | 정상 종료 신호. `daily`면 `baseline`(기준 스냅샷 `capturedAt`) 포함 |
| `error` | `{"error": "분석 생성에 실패했습니다", "code": <상류 상태>}` | 스트림 시작 후 상류 오류 — HTTP 상태가 이미 200이므로 in-band로 전달 |

```text
event: step
data: {"label": "DynamoDB 최신 스냅샷 조회", "ms": 42}

event: step
data: {"label": "Bedrock ConverseStream 호출 — global.anthropic.claude-sonnet-5-6", "ms": null}

event: delta
data: {"text": "## 지금 급상승 요약"}

event: done
data: {"cached": false}
```

토큰 한도 도달(max_tokens)이면 잘림 안내 문구가 마지막 `delta`로 추가되고, 절단된(정상 stop 미수신) 응답은 캐시하지 않는다(시간 버킷 오염 방지).

**오류** — 스트림 시작 전 오류는 SSE가 아니라 HTTP 상태 + JSON 본문이다. 계약은 `POST /api/brief`와 동일하다: 400(scope/mode 유효값 밖), 409(스냅샷 없음 / `daily` 기준선 없음 — `{"error": "비교할 어제 데이터가 아직 없습니다", "baseline": null}`), 502(Bedrock 상류 오류), 503(토큰 미설정).

```bash
curl -N "https://d2y73ug3aaah05.cloudfront.net/api/brief/stream?scope=all&mode=trend"
```

### 10. POST /api/trends/report

최근 48시간 스냅샷의 카테고리 점유율 시계열과 최신 상위 영상을 근거로 LLM 추이 리포트를 생성한다. 캐시 규칙은 `/api/brief`와 동일하다.

**요청 body** (`application/json`)

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| `scope` | string | 아니오 | 기본 `"all"`. 유효값은 "scope 값" 참조 |

**응답** `200 OK`

```json
{"report": "## 48시간 트렌드 리포트\n...", "cached": true}
```

**오류** — 400(`scope` 오류) / 409(48시간 내 스냅샷 없음) / 502 / 503, body는 `/api/brief`와 동일한 계약.

```bash
curl -X POST "https://d2y73ug3aaah05.cloudfront.net/api/trends/report" \
  -H "content-type: application/json" \
  -d '{"scope": "all"}'
```

### 11. GET /healthz

ALB 헬스체크용이다. 프로세스 생존만 확인하며 DynamoDB 등 어떤 외부 의존에도 접근하지 않는다(의존 장애가 태스크 교체 폭풍으로 번지지 않게 하는 의도적 설계).

**응답** `200 OK` — `text/plain`

```text
ok
```

```bash
curl "https://d2y73ug3aaah05.cloudfront.net/healthz"
```

---

## 기타 계약

- **미등록 `/api/*` 경로** — SPA 폴백이 아니라 `404` + `{"error": "찾을 수 없습니다"}`를 반환한다. 등록된 라우트가 catch-all보다 먼저 매칭된다.
- **레이트 리밋** — 애플리케이션 계층 레이트 리밋은 없다. `/api/*`는 CloudFront에서 캐시가 비활성화되어 있으므로 매 요청이 오리진에 도달하고, LLM 엔드포인트만 시간당 캐시로 상류 호출이 제한된다. 예외로 `/api/home`은 프로세스 내 30초 인메모리 캐시로 요청당 재계산을 억제한다(스냅샷이 시간 버킷 단위로 불변이라 안전하며, 프론트 60초 폴링과 정합한다).
- **캐시 헤더** — 정적 해시 자산은 CloudFront `CACHING_OPTIMIZED`, `index.html`은 `Cache-Control: no-cache`, `/api/*`는 `CACHING_DISABLED`다.

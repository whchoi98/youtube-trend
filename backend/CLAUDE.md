# Backend Module (FastAPI)

## Role

YouTube 급상승 데이터의 수집·저장·파생·집계·홈 조합·AI 태깅·LLM 브리핑을 담당하는 FastAPI 앱이다.

- `app/api/` — 라우터 계층 (trending, trends, videos, brief, home, charts) + 의존성 (deps.py). brief는 SSE 스트리밍(`GET /api/brief/stream` — step 트레이스 + delta 토큰) 포함
- `app/collector/` — YouTube Data API 수집 (youtube.py) 및 수집 실행 루프 (run.py)
- `app/llm/` — Bedrock 호출 (bedrock.py, Bearer 인증 전용 — converse/converse_stream) 및 프롬프트 (prompts.py — 브리핑/리포트/태깅)
- `app/store/` — DynamoDB 접근 (table.py) 및 키 규칙 단일 정의 (keys.py). 96h 초과 범위는 `snapshots_sampled`(step 간격 GetItem 다운샘플, 앵커 결손 시 1h 후퇴 탐색)
- `app/derive.py` — 스냅샷 간 파생 지표 계산
- `app/aggregate.py` — 카테고리 점유율 등 집계 (첫 버킷 entered/exited는 null)
- `app/categories.py` / `app/regions.py` / `app/charts.py` / `app/spotlights.py` — 고정 정의: 8분야, 국가 4종, YouTube Music 차트 5종, 채널 스포트라이트 3종
- `app/home.py` — 홈 행 구성·인사이트 칩·분야 분포(`build_category_shares` — 8분야 정의 순서 + 기타)·퀴즈 추천 (순수 함수, I/O 없음). top10 행 앞 10개 카드의 `rankHistory`(최근 6h 순위)는 `api/home.py`의 `_attach_rank_history`가 붙인다(카드별 Query 실패는 격리 — 그 카드만 키를 생략하고 `[]`=기록 없음과 구분한다)
- `app/tagging.py` — 수집 후 AI 태깅 파이프라인. 최신 ALL 스냅샷 버킷 단위로 멱등하며, LLM 미설정·실패 시 조용히 스킵한다(태그는 부가 정보)

## 워크스페이스가 사용하는 계약

탐색은 `/api/home`을, 비교는 기존 영상/음악 차트 이력 API를 사용한다. `/api/trending`은 전체 최대 30개, 카테고리 최대 20개를 반환한다(부분 수집이면 더 적을 수 있다). 홈 `top10` 행은 20개까지 운반하고 topic/vibe는 전체 순위를 유지한다. 지역·분야·음악·채널의 행 내부 순위를 한국 전체 순위로 해석하지 않는다. 브리핑의 SSE는 JSON 응답과 별도 스트리밍 계약을 유지한다.

## Key Files

- `app/main.py` — `create_app(settings, store=None, yt=None, llm=None)`: DI 주입 시임. 실제 구현은 기본값으로 생성되고, 테스트는 fake/moto 구현을 인자로 주입한다.
- `app/store/keys.py` — pk/sk 포맷의 유일한 정의처.
- `app/config.py` — Settings (.env 기반).
- `conftest.py`, `tests/conftest.py` — pytest 픽스처.

## Rules

- 테스트 규율: pytest + moto(DynamoDB 모킹)다. 실행은 `cd backend && .venv/bin/pytest tests/ -q`, 154개 전부 green을 유지한다. 외부 네트워크(YouTube/Bedrock 실호출)에 의존하는 테스트를 추가하지 않는다.
- 의존성 주입은 `create_app` 시임을 통해서만 한다. 모듈 전역을 몽키패치하는 테스트를 새로 만들지 않는다.
- 스냅샷 키 규칙은 `app/store/keys.py` 단일 정의다. 라우터·수집기·테스트 어디서도 pk/sk 문자열을 직접 조립하지 않는다. 키 포맷 변경 시 `tests/test_keys.py`부터 갱신한다.
- 오류 계약: 모든 오류 응답은 `{"error": "<한국어 메시지>"}` + 4xx/5xx다. FastAPI 기본 detail 포맷을 노출하지 않는다.
- 파생 필드는 null(계산 불가) vs 0(실측 0)을 구분한다.
- Bedrock은 Bearer 토큰 인증 전용이다. `AWS_BEARER_TOKEN_BEDROCK` 부재 시 LLM 엔드포인트만 503으로 응답하고 나머지 기능은 정상 동작해야 한다.

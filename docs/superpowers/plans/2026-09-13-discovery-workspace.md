# Discovery Workspace Implementation Plan

> **For agentic workers:** Use executing-plans for the integration flow and dispatching-parallel-agents for the independent API and comparison slices. Track the concrete gates below.

**Goal:** 영상 탐색·다중 비교·관심 보관함을 추가하고 사용성과 데이터 신뢰성을 높인다.

**Architecture:** 기존 React SPA와 해시 라우터를 확장한다. 순수 데이터 모듈, 요청 훅, 지연 로드 패널을 분리하고 기존 API를 재사용한다.

**Tech Stack:** React 19, TypeScript, Vite, Vitest, Recharts, FastAPI/pytest.

**Spec:** `docs/superpowers/specs/2026-09-13-discovery-workspace-design.md`

## Global Constraints

- 테마 10종, 기존 해시 링크, 모든 기존 화면을 보존한다.
- 계정·외부 서비스·인프라 변경 없이 기존 API와 기기 저장소를 사용한다.
- null과 0, 한국 전체 순위와 음악 차트/지역/분야 순위를 구분한다.
- 차트 패널을 지연 로드하고 비동기 응답의 세대 가드·취소를 유지한다.
- 구현과 문서·검증까지 수행한다. 라이브 배포는 하지 않는다.

## Task 1: 요청 수명과 홈 갱신

**Files:** `frontend/src/api.ts`, `api.test.ts`, `useHomeFeed.ts`.

**Interface:** `fetchJson<T>(path, options?: {signal?: AbortSignal, timeoutMs?: number})`; 기존 호출과 호환. `useHomeFeed(online)` → `{home, refreshing, refreshError, reload}`; `reload()` → `Promise<'ok'|'error'|'stale'>`.

- [x] 비정상 JSON, HTTP 오류, 제한 시간, 취소를 검증하는 실패 테스트를 먼저 실행한다.
- [x] 제한 시간·취소·JSON 오류를 구현하고 API 테스트를 통과시킨다.
- [x] 홈 훅에 60초 폴링, 비활성 탭/오프라인 중지, 복귀 갱신, 취소, 이전 데이터 보존을 구현한다.

## Task 2: 비교 데이터와 패널

**Files:** `frontend/src/comparison.ts`, `comparison.test.ts`, `useComparison.ts`, `components/ComparePanel.tsx`, `comparison.css`.

**Interface:** `ComparisonSelection = {videoId: string; chartId: string | null}`; `CompareMetric = 'views' | 'gain' | 'rank'`; `ComparePanel` props는 선택 목록, 검색 색인, 기간·지표와 변경/제거/탐색 콜백이다.

- [x] 선택 키, 관측 정렬, 결측 구간·0·단일 관측·증가량에 대한 실패 테스트를 먼저 실행한다.
- [x] 관측 시각 병합과 요약을 구현하고 테스트를 통과시킨다.
- [x] 영상별 취소·부분 실패·재시도 훅과 4색 비교 차트·요약표·CSV 패널을 구현한다.

## Task 3: 탐색·URL·보관함

**Files:** `frontend/src/explorer.ts`, `explorer.test.ts`, `csv.ts`, `csv.test.ts`, `router.ts`, `router.test.ts`, `components/ExplorerPanel.tsx`, `components/ExplorerCard.tsx`, `explorer.css`.

- [x] 출처 보존, 초성·복합 필터, null 정렬, 저장본, CSV와 URL 왕복 실패 테스트를 실행한다.
- [x] 탐색·CSV·라우트 순수 로직을 구현하고 테스트를 통과시킨다.
- [x] 카드/표, 필터·정렬·페이지 이동, 저장·비교 토글, 결과 CSV·링크 공유를 연결한다.

## Task 4: 화면 조립과 품질

**Files:** `frontend/src/App.tsx`, `components/Hero.tsx`, `components/Icons.tsx`, `useShortcuts.ts`, `styles.css`, 브라우저 검증 파일.

- [x] 신규 패널을 lazy 로드하고 기존 메뉴·홈·테마·검색·브리핑을 연결한다.
- [x] 홈 탐색 진입부, 비교 바, 보관함 바로가기, 모바일 내비게이션, 오류·로딩·빈 화면을 구현한다.
- [x] 브라우저에서 데스크톱·모바일 주요 동작, URL 복원, 키보드, 오류·부분 실패와 CSV를 검증한다.
- [x] `npm run test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, 백엔드 `pytest tests/ -q`를 실행한다.
- [x] README·CHANGELOG·모듈 문서·레퍼런스·ADR을 실제 동작과 검증 결과에 맞춘다.

## 완료 확인

2026-09-13 구현·검증을 마쳤다. 프론트엔드 150개, 백엔드 143개, 데스크톱/모바일 브라우저 26개가 통과했다. 마지막 모바일 비교 배치 변경 후 관련 브라우저 8개도 다시 통과했다. 타입 검사·프로덕션 빌드·문서 링크·잠금 파일 정합성을 확인했고, npm audit 결과는 0건이다. 기존 린트 경고 2개와 검증 환경의 한계는 검증 기록에 남겼다.

검토 중 확인한 Top20 밖 태깅 영상의 한국 전체 순위, 행 사이 정렬, 차트 밖 저장 음악의 출처 필터, 구형 북마크 카테고리 복원 문제도 회귀 테스트로 수정했다.

[요구사항별 검증 기록](../../verification/2026-09-13-workspace-upgrade.md)

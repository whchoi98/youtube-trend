# ADR-003: Hash-based URL state and localStorage-only personalization

<a href="#english"><img src="https://img.shields.io/badge/lang-English-blue.svg" alt="English"></a>
<a href="#한국어"><img src="https://img.shields.io/badge/lang-한국어-red.svg" alt="Korean"></a>

---

<a id="english"></a>

# English

## Status
Accepted (2026-09-07)

## Context
The SPA kept its screen (home / series / trends), the sidebar topic focus and the hero-selected video in React state only. Reloading dropped everything, the browser back button left the site instead of the view, and there was no way to share "this video on the trend monitor". At the same time the product wanted per-user conveniences — bookmarks ("내 관심 영상") and "what appeared since my last visit" — while the service is deliberately unauthenticated and read-only (no user table, no login, one DynamoDB table of hourly snapshots). Two decisions were needed: where screen state lives, and where personal state lives.

Constraints that shaped the answer:
- The backend serves the SPA through a catch-all that returns `index.html` with `Cache-Control: no-cache` and keeps unregistered `/api/*` at 404; CloudFront caches hashed assets. Any URL scheme that sends new paths to the origin must keep working with this fallback.
- The frontend has no router dependency and the gate is compile + build (now compile + unit tests + build). Bundle size matters — the home bundle was already being code-split.
- Secrets, cost and security posture must not change: no new endpoints that write user data, no new table access patterns.

## Options Considered

### Option 1: History API paths (`/series`, `/topic/cat-10`, `/v/<id>`) with a router library
- **Pros**: Clean URLs; the conventional React choice; libraries handle nested routes and link components.
- **Cons**: Every deep link becomes a server request for a path the catch-all must recognize — it already falls back to `index.html`, but a future path that starts with `api/` or collides with a static file would break; adds a dependency (~10–20 KB) for three views; `pushState` on a PWA installed from `/` needs scope handling in the manifest and service worker.

### Option 2: Hash fragment state (`#/series`, `#/topic/<rowKey>`, `?v=<videoId>[&m=1][&c=<chartId>]`) — chosen
- **Pros**: The fragment never reaches the server, so the SPA fallback, the `index.html` no-cache strategy, CloudFront behaviors and the service worker are untouched; zero dependencies (~100 lines: `parseHash`/`buildHash`/`useRoute`); `hashchange` gives back/forward for free; reload and shared links restore view, topic and selected card; the PWA `start_url: "/"` needs no scope change.
- **Cons**: URLs carry a `#`; two-level state must be encoded by hand (`encodeURIComponent` on the topic row key); values from the URL are untrusted and must be validated (allow-list views, `^[A-Za-z0-9_-]{5,20}$` for the video id, `m=1` only with a valid `v`).

### Option 3: Server-side personalization (accounts or anonymous ids + DynamoDB)
- **Pros**: Bookmarks and visit history follow the user across devices.
- **Cons**: Turns a read-only, unauthenticated service into one that stores user data — login or device-id issuance, a write path with abuse controls, new key families and TTLs, privacy obligations — for two convenience features.

### Option 4: localStorage-only personalization — chosen
- **Pros**: No server change; instant; works offline; nothing personal leaves the device. Keys are few and named (`yt-theme`, `yt-bookmarks`, `yt-seen`); every access is wrapped in try/catch so private mode or blocked storage degrades to in-memory behavior.
- **Cons**: Per-device state — a second browser starts empty; clearing site data erases it; no server-side analytics on what people bookmark.

## Decision
1. **Screen state lives in the URL hash** (`frontend/src/router.ts`). `Route = {view, focus, video, music, chart}` is parsed from `location.hash` with allow-list validation and falls back to home on anything unknown. Grammar: `#/` | `#/series` | `#/trends` | `#/topic/<rowKey>` (percent-encoded), plus `?v=<videoId>` for the hero selection with either `m=1` (YouTube Music origin) or `c=<chartId>` (`^[a-z][a-z0-9-]{0,19}$`, only meaningful with `v`; implies `music` and makes the selected-trend panel read the chart time series `/api/charts/{chartId}/videos/{videoId}/history` instead of the video series). `buildHash` emits `c` when a chart is set, otherwise `m=1`. User actions call `navigate` (sets `location.hash`, producing a history entry); corrections that must not create history — the selected video or focused topic disappearing from freshly polled data — call `replace` (`history.replaceState`). `App.tsx` derives `view`/`focus`/`selected` from the route and never duplicates them in `useState`. Sub views ignore `v`/focus so `#/series?v=…` normalizes to `#/series`.
2. **Personalization is localStorage-only.** Bookmarks (`yt-bookmarks`, max 50, `useSyncExternalStore` for same-tab and cross-tab sync) and the last-visit baseline (`yt-seen`, two generations so a reload within 30 minutes still compares against the previous visit) join the existing theme key. No accounts, no sync, no new backend surface. Off-chart bookmarks are rebuilt from the stored copy with `rank 0`, which the UI renders as "not currently charting".

## Consequences

### Positive
- Back/forward, reload and shared links work; the share button can hand out a deep link (`appLinkFor(buildHash(...))`) into the exact hero selection.
- No dependency, no server or infrastructure change, no new data the operator has to protect.
- The route module is pure and unit-tested (parse/build round trip, validation, malformed encoding).

### Negative
- `#`-style URLs; if the product ever needs server-rendered or crawlable per-video pages, this decision must be revisited (History API + explicit fallback rules).
- Per-device personalization only; users on multiple devices see different bookmark lists, and "since last visit" is per browser.
- Topic row keys are encoded verbatim in the hash (`chart:YouTube Music · 인기곡 (주간)` → percent-encoded), so renaming a row title changes its deep link.

## References
- `frontend/src/router.ts`, `frontend/src/router.test.ts` — route model, validation, round trip
- `frontend/src/bookmarks.ts`, `frontend/src/lastVisit.ts`, `frontend/src/lastVisit.test.ts` — storage keys, two-generation visit semantics
- `frontend/src/App.tsx` — route-derived state, `navigate` vs `replace` usage
- `docs/superpowers/specs/2026-09-07-premium-ux-enhancement-design.md` — the enhancement design this ADR belongs to
- [ADR-001](ADR-001-trend-radar-single-page-redesign.md) — the single-page redesign that removed the router in the first place

---

<a id="한국어"></a>

# 한국어

## 상태
승인됨 (2026-09-07)

## 배경
SPA는 화면(홈 / 시계열 / 점유율)·사이드바 주제 포커스·히어로 선택 영상을 React 상태로만 들고 있었다. 새로고침하면 전부 사라지고, 브라우저 뒤로가기는 화면이 아니라 사이트를 벗어났으며, "트렌드 모니터의 이 영상"을 링크로 공유할 방법이 없었다. 동시에 관심 영상("내 관심 영상")과 "지난 방문 이후 새로 뜬 영상" 같은 개인화 편의 기능이 필요했지만, 서비스는 의도적으로 무인증·읽기 전용이다(사용자 테이블·로그인 없음, 시간별 스냅샷 DynamoDB 단일 테이블). 화면 상태를 어디에 둘지, 개인 상태를 어디에 둘지 두 가지를 결정해야 했다.

답을 좌우한 제약:
- 백엔드는 catch-all로 SPA를 서빙하며 `index.html`을 `Cache-Control: no-cache`로 돌려주고 미등록 `/api/*`는 404로 유지한다. CloudFront는 해시 자산을 캐시한다. 새 경로를 오리진으로 보내는 URL 체계는 이 폴백과 계속 맞물려야 한다.
- 프론트에는 라우터 의존성이 없고 게이트는 컴파일 + 빌드(지금은 컴파일 + 단위 테스트 + 빌드)다. 번들 크기가 중요하며 홈 번들은 이미 코드 분할 중이었다.
- 시크릿·비용·보안 태세를 바꾸지 않는다: 사용자 데이터를 쓰는 새 엔드포인트도, 새 테이블 접근 패턴도 없어야 한다.

## 검토한 옵션

### 옵션 1: History API 경로(`/series`, `/topic/cat-10`, `/v/<id>`) + 라우터 라이브러리
- **장점**: 깔끔한 URL. React의 관례적 선택이며 중첩 라우트·링크 컴포넌트를 라이브러리가 처리한다.
- **단점**: 모든 딥링크가 catch-all이 인식해야 하는 경로의 서버 요청이 된다 — 지금은 `index.html`로 폴백하지만 `api/`로 시작하거나 정적 파일과 충돌하는 경로가 생기면 깨진다. 화면 3개에 의존성(~10~20KB)이 추가된다. `/`에서 설치한 PWA의 `pushState`는 매니페스트·서비스 워커 scope 처리가 필요하다.

### 옵션 2: 해시 프래그먼트 상태(`#/series`, `#/topic/<rowKey>`, `?v=<videoId>[&m=1][&c=<chartId>]`) — 채택
- **장점**: 프래그먼트는 서버에 도달하지 않으므로 SPA 폴백·`index.html` no-cache 전략·CloudFront 동작·서비스 워커가 그대로다. 의존성 0(`parseHash`/`buildHash`/`useRoute` 약 100줄). `hashchange`로 뒤로/앞으로가 공짜다. 새로고침·공유 링크가 화면·주제·선택 카드를 복원한다. PWA `start_url: "/"`의 scope 변경이 필요 없다.
- **단점**: URL에 `#`이 붙는다. 2단계 상태를 직접 인코딩해야 한다(주제 rowKey는 `encodeURIComponent`). URL에서 온 값은 신뢰할 수 없어 검증이 필수다(화면 허용 목록, 영상 id `^[A-Za-z0-9_-]{5,20}$`, `m=1`은 유효한 `v`와 함께일 때만).

### 옵션 3: 서버 측 개인화(계정 또는 익명 id + DynamoDB)
- **장점**: 관심 영상과 방문 기록이 기기 간에 따라다닌다.
- **단점**: 읽기 전용 무인증 서비스를 사용자 데이터를 저장하는 서비스로 바꾼다 — 로그인 또는 기기 id 발급, 남용 제어가 붙은 쓰기 경로, 새 키 패밀리와 TTL, 개인정보 의무 — 편의 기능 두 개를 위해서.

### 옵션 4: localStorage 한정 개인화 — 채택
- **장점**: 서버 변경 없음, 즉시 반응, 오프라인 동작, 개인 정보가 기기를 떠나지 않음. 키는 소수이고 이름이 정해져 있다(`yt-theme`, `yt-bookmarks`, `yt-seen`). 모든 접근을 try/catch로 감싸 프라이빗 모드·저장 차단 환경에서는 메모리 동작으로 강등된다.
- **단점**: 기기 단위 상태 — 다른 브라우저는 비어 있고, 사이트 데이터를 지우면 사라지며, 무엇을 저장하는지 서버 측 분석이 없다.

## 결정
1. **화면 상태는 URL 해시에 둔다**(`frontend/src/router.ts`). `Route = {view, focus, video, music, chart}`를 `location.hash`에서 허용 목록 검증으로 파싱하고 알 수 없는 값은 홈으로 폴백한다. 문법: `#/` | `#/series` | `#/trends` | `#/topic/<rowKey>`(퍼센트 인코딩) + 히어로 선택 `?v=<videoId>`에 `m=1`(YouTube Music 유래) 또는 `c=<chartId>`(`^[a-z][a-z0-9-]{0,19}$`, `v`가 있을 때만 의미 — music을 함의하고 선택 추이 패널이 영상 시계열 대신 차트 시계열 `/api/charts/{chartId}/videos/{videoId}/history`를 읽게 한다)가 붙는다. `buildHash`는 chart가 있으면 `c`, 아니면 `m=1`을 낸다. 사용자 동작은 `navigate`(`location.hash` 설정 → 히스토리 항목 생성), 히스토리를 남기면 안 되는 정정 — 새로 폴링된 데이터에서 선택 영상·포커스 주제가 사라진 경우 — 은 `replace`(`history.replaceState`)를 쓴다. `App.tsx`는 `view`/`focus`/`selected`를 route에서 파생하며 `useState`로 복제하지 않는다. 서브 화면은 `v`/focus를 무시하므로 `#/series?v=…`는 `#/series`로 정규화된다.
2. **개인화는 localStorage 한정이다.** 관심 영상(`yt-bookmarks`, 최대 50, 같은 탭·다른 탭 동기화는 `useSyncExternalStore`)과 지난 방문 기준(`yt-seen`, 2세대 — 30분 안의 재로드도 그 전 방문과 비교)이 기존 테마 키에 합류한다. 계정·동기화·새 백엔드 표면은 없다. 차트 밖 관심 영상은 저장본으로 `rank 0`으로 복원하고 UI는 "지금은 차트 밖"으로 표시한다.

## 영향

### 긍정적
- 뒤로/앞으로·새로고침·링크 공유가 동작하고, 공유 버튼이 정확한 히어로 선택으로 들어오는 딥링크(`appLinkFor(buildHash(...))`)를 만든다.
- 의존성·서버·인프라 변경이 없고 운영자가 보호해야 할 새 데이터도 없다.
- 라우트 모듈은 순수 함수이며 단위 테스트가 있다(파싱/조립 왕복, 검증, 손상 인코딩).

### 부정적
- `#`형 URL이다. 영상별 서버 렌더·크롤링 가능 페이지가 필요해지면 이 결정을 재검토해야 한다(History API + 명시적 폴백 규칙).
- 개인화는 기기 단위다 — 여러 기기의 사용자는 다른 관심 목록을 보고, "지난 방문 이후"도 브라우저마다 다르다.
- 주제 rowKey가 해시에 그대로 인코딩되므로(`chart:YouTube Music · 인기곡 (주간)` → 퍼센트 인코딩) 행 제목을 바꾸면 딥링크가 바뀐다.

## 참고 자료
- `frontend/src/router.ts`, `frontend/src/router.test.ts` — 라우트 모델, 검증, 왕복
- `frontend/src/bookmarks.ts`, `frontend/src/lastVisit.ts`, `frontend/src/lastVisit.test.ts` — 저장 키, 2세대 방문 의미론
- `frontend/src/App.tsx` — route 파생 상태, `navigate`와 `replace` 사용처
- `docs/superpowers/specs/2026-09-07-premium-ux-enhancement-design.md` — 이 ADR이 속한 보강 설계
- [ADR-001](ADR-001-trend-radar-single-page-redesign.md) — 라우터를 처음 걷어낸 단일 페이지 개편

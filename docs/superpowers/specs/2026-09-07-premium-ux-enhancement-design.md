# 상용 수준 이상 보강 설계 (디자인 · 사용자 편의성 · 기능)

- 날짜: 2026-09-07
- 상태: 사용자 지시("상용 수준을 뛰어넘는 구현으로 보강")에 따른 자율 실행 — 승인 게이트 없이 설계 문서만 남긴다
- 전제: 기존 기능(홈 조합, 시계열, 점유율, 브리핑, PWA, 테마 10종)은 전부 보존한다. 백엔드 오류 계약·null vs 0 계약·키 규칙·Bearer 전용 LLM 규칙을 그대로 따른다.

## 1. 진단 — 현재 앱에 없는 상용 필수 요소

| 축 | 관찰 | 영향 |
|---|---|---|
| UX | URL에 상태가 없다(화면·주제·선택 영상). 뒤로가기가 동작하지 않고 링크 공유가 불가능하다 | 공유·복귀 불가 |
| UX | 600장 가까운 카드에 검색이 없다 | 원하는 영상을 찾기 어렵다 |
| UX | 개인화 저장소가 없다(관심 영상·마지막 방문 이후 변화) | 재방문 가치가 낮다 |
| UX | 공유·복사 동작이 없다. 새로고침에 피드백이 없다. 오프라인·렌더 오류 시 화면이 비거나 무반응이다 | PWA 신뢰도 저하 |
| 디자인 | 로딩이 평문 한 줄이다(스켈레톤 없음). 히어로 전환에 연출이 없다 | 첫인상·체감 속도 |
| 디자인 | 업로드 경과 시간·다음 수집 시각 같은 시간 맥락이 없다 | 트렌드 신선도 판단 불가 |
| 기능 | 타일에 추이 정보가 없다(순위 변동은 배지 한 개) | 데이터 밀도 부족 |
| 기능 | Top30 분야 분포를 한눈에 보는 요소가 없다(인사이트 칩 한 줄) | 구조 파악 불가 |
| 성능 | 단일 번들 782KB — recharts·react-markdown이 홈 첫 로드에 포함된다. 30행×20타일이 즉시 렌더된다 | 첫 로드·저사양 기기 |

## 2. 범위

포함(이번 구현):

1. 해시 URL 상태 — `#/`, `#/series`, `#/trends`, `#/topic/<rowKey>`, 쿼리 `v=<videoId>`(선택 영상), `m=1`(YouTube Music 유래). 뒤로가기·새로고침·링크 공유가 동작한다.
2. 전역 검색 모달 — 홈 데이터 전체(제목·채널·태그)를 클라이언트에서 검색. 한글 초성 검색 지원. `/`·`⌘K`·`Ctrl+K` 단축키.
3. 관심 영상(북마크) — localStorage 저장, 홈 상단 "내 관심 영상" 행, 현재 급상승 여부 칩(순위 또는 차트 아웃). 히어로에 토글 버튼.
4. 지난 방문 이후 변화 — 마지막 방문 시 Top20 id 집합을 저장하고 재방문 시 새로 뜬 영상을 토스트 + 행으로 보여준다.
5. 공유 — Web Share API, 미지원 시 클립보드 복사 + 토스트. 히어로에 버튼.
6. 토스트 시스템(`aria-live`), 오프라인 배너, ErrorBoundary, 맨 위로 FAB.
7. 키보드 단축키(`/` 검색, `1/2/3` 화면, `r` 새로고침, `t` 테마, `?` 도움말) + 도움말 모달.
8. 시간 맥락 — 타일·미리보기·히어로에 "N시간 전 업로드" 칩, 톱바에 "다음 수집 N분 후".
9. 분야 분포 바 — `/api/home`에 `categoryShares` 추가, 홈 인사이트 아래 세그먼트 바(세그먼트 클릭 → 해당 분야 TOP 20).
10. 순위 스파크라인 — `/api/home` top10 행 상위 10개 카드에 `rankHistory`(최근 6시간) 추가, TopTile에 인라인 SVG 스파크라인.
11. 디자인 — 스켈레톤 로딩(히어로·행), 히어로 크로스페이드 + 느린 줌(reduced-motion 존중), 톱바 정리(검색 버튼·수집/다음 수집 표기·새로고침 회전), 모바일 폴리시.
12. 성능 — 서브 화면·모달 `React.lazy` 코드 분할, 행 단위 IntersectionObserver 지연 렌더.
13. 품질 — 프론트 순수 모듈(라우터·검색·시간 포맷) vitest 단위 테스트 도입. 백엔드 신규 필드 pytest.

제외(사유):

- 서버 측 사용자 계정·동기화: 무인증 서비스 정의를 바꾼다. 개인화는 localStorage로 한정.
- 푸시 알림: 서버 구독 저장소가 필요하다.
- 영상 비교(다중 오버레이) 차트: 이번 범위 밖 — 후속 후보.
- 배포: 구현·검증·문서 동기화까지. 배포는 사용자 판단(`./scripts/deploy.sh`).

## 3. 프론트엔드 설계

### 3.1 URL 상태 (`src/router.ts`)

- 순수 함수 `parseHash(hash) -> Route`, `buildHash(route) -> string`.
- `Route = { view: 'home'|'series'|'trends'; focus: string|null; video: string|null; music: boolean }`.
- `useRoute()` 훅: `hashchange` 구독, `navigate(route)`(push)와 `replace(route)`(replaceState) 제공.
- App의 `view`/`focus`/`selected`는 route에서 파생된다. 선택 카드 객체는 홈 데이터에서 videoId로 해석하고, 데이터 회전으로 없으면 선택을 해제(replace)한다.
- 잘못된 값은 홈으로 폴백한다(허용 목록 검증).

### 3.2 검색 (`src/search.ts`, `components/SearchModal.tsx`)

- `indexHome(data)`: 행들을 순회해 videoId 기준으로 유일 카드를 만들고 출처 행 제목 목록·music 여부를 붙인다.
- `searchCards(index, q)`: 정규화(소문자·공백 제거) 후 점수 — 제목 접두 4 > 제목 포함 3 > 채널 포함 2 > 태그/분야 포함 1, 동점은 전체 순위. 초성 질의(모두 초성 자모)면 제목 초성열과 대조한다. 결과 상한 20.
- 모달: 입력 자동 포커스, ↑↓ 이동, Enter 선택 → `navigate({view:'home', video, music})`, 결과 없음 문구.

### 3.3 개인화 (`src/bookmarks.ts`, `src/lastVisit.ts`)

- 북마크: 키 `yt-bookmarks`, `{videoId,title,channel,thumbnail,category,music,savedAt}` 최대 50개. `useBookmarks()`는 같은 탭 커스텀 이벤트 + `storage` 이벤트로 동기화. 홈 상단 행(kind `bookmarks`)에 현재 순위 칩 또는 "차트 아웃" 칩.
- 마지막 방문: 키 `yt-seen` `{at, ids}`. 세션 첫 ready 시 diff를 계산해 `sinceRow`(kind `since`)를 세션 동안 유지하고 즉시 갱신 저장한다. 저장값이 없으면(첫 방문) 행·토스트 없음.
- 모든 localStorage 접근은 try/catch로 감싼다(프라이빗 모드).

### 3.4 공통 인프라

- `ToastProvider`/`useToast()`: 최대 3개, 4초 자동 소멸, `role="status" aria-live="polite"`.
- `ErrorBoundary`: 화면 단위로 감싼다. 폴백은 "화면을 그리지 못했습니다" + 다시 시도(리셋).
- `useOnline()` + `OfflineBanner`: 오프라인 시 상단 배너, 복귀 시 토스트.
- `useShortcuts()`: 입력 요소 포커스·모달 열림 시 무시.
- 코드 분할: `VideoSeriesPanel`, `ChartSeriesPanel`, `TrendsPanel`, `BriefPanel`, `QuizModal`, `ThemeModal`, `SearchModal`, `ShortcutsModal`을 `lazy()`. Suspense 폴백은 스켈레톤.
- 행 지연 렌더: `Row`가 IntersectionObserver(rootMargin 600px)로 뷰포트 근접 전에는 고정 높이 자리표시자만 렌더한다. 관찰자 미지원 환경은 즉시 렌더.

### 3.5 시간 맥락 (`src/format.ts`)

- `formatRelative(iso, now)`: 방금/N분 전/N시간 전/N일 전/N주 전(비정상 입력은 빈 문자열).
- `minutesToNextCollection(now)`: 다음 UTC 정시까지 분.

### 3.6 디자인

- 스켈레톤: `.skeleton` 시머 그라디언트(reduced-motion에서는 정지).
- 히어로: 콘텐츠 `key=videoId`로 `hero-in` 페이드/슬라이드, 배경 `hero-zoom` 20초 느린 줌. 두 애니메이션 모두 reduced-motion에서 비활성.
- 분야 분포 바: 팔레트는 `chartColors.categoricalPalette()` 슬롯(점유율 차트와 동일 순서). 세그먼트 폭 ∝ count, 8% 이상일 때만 안쪽 라벨.
- 스파크라인: 60×18 인라인 SVG, 순위 1이 위. 색은 첫 점 대비 마지막 점 개선=`--up`, 악화=`--down`, 동일=`--muted`.

## 4. 백엔드 설계

- `home.build_category_shares(items)`: `CATEGORIES` 정의 순서로 8개 `{id,name,count}`(0 포함) + 나머지는 `{"id":"", "name":"기타", count}`(count>0일 때만). 순서가 곧 색 슬롯이다.
- `/api/home` 응답에 `categoryShares` 추가. top10 행 `items[:10]`에 `rankHistory: [{ts, rank}]`(최근 `SPARK_HOURS=6`시간, `store.video_history` 재사용, 시간 오름차순). 기록이 없으면 빈 배열(실측 없음 — 파생 숫자가 아니므로 null 계약 대상 아님). 30초 캐시 안에서 계산되므로 Query 10회 추가는 허용 범위다.
- 테스트: `categoryShares` 순서·합계·기타 처리, `rankHistory` 존재(top10 앞 10개만)·비존재(빈 배열)·`ts` 오름차순.

## 5. 문서 동기화

- `CLAUDE.md` API Surface(`categoryShares`, `rankHistory`)·프론트 게이트(vitest 추가)·구조.
- `frontend/CLAUDE.md`, `backend/CLAUDE.md`, `docs/reference/frontend.md`·`api.md`·`ui.md`, `docs/api-reference.md`.
- ADR-003: URL 해시 상태 + localStorage 개인화 결정.
- `CHANGELOG.md` Unreleased 항목.

## 6. 검증

- 백엔드: `cd backend && .venv/bin/pytest tests/ -q` 전부 녹색(137 + 신규).
- 프론트: `cd frontend && npx tsc --noEmit && npm run test && npm run build`, `npm run lint`.
- 수동: 라우팅(뒤로가기·새로고침·직접 진입), 검색(초성 포함), 북마크 지속성, 오프라인 배너, reduced-motion.

## 7. 구현 반영 메모 (2026-09-07 검토)

설계와 구현이 갈라진 지점을 기록한다. 레퍼런스 문서(`docs/reference/frontend.md`·`ui.md`)와 `frontend/CLAUDE.md`가 구현 기준이다.

- 라우트에 `chart` 필드(`c=<chartId>`)가 추가됐다 — YouTube Music 차트 행에서 고른 곡은 선택 추이를 차트 시계열(`/api/charts/...`)로 그려야 해서 `m=1`만으로는 부족했다. `Bookmark.chartId`도 같은 이유로 저장한다. §3.1·§3.3의 `Route`/`Bookmark` 형태는 이 필드를 포함하는 것으로 읽는다.
- 스파크라인은 60×18이 아니라 64×18이다(타일 통계 줄 폭에 맞춤). 히어로 배경 느린 줌은 20초가 아니라 28초다(선택 전환 시 페이드인 0.6초와 함께 재생).
- 검증 단계에서 다음을 보강했다: `ErrorBoundary`의 `resetKey` 초기화를 `componentDidUpdate`로 옮김(`getDerivedStateFromProps` 방식은 폴백을 보이지 못하고 루트로 상승), 청크 로드 오류에는 새로고침 안내, 모달 Suspense에 오류 경계, `/api/home`의 스파크라인 Query 실패 격리(실패 카드만 `rankHistory` 생략), 북마크 저장 실패 시 `persisted=false` 반환과 경고 토스트, 검색 모달 포커스 트랩·IME 겹자음 초성·총 매칭 수 표기, 단축키 `e.code` 병용, 분야 분포 바 팔레트 슬롯을 점유율 차트와 정의 순서로 통일, 라벨 대비 배지, 지연 렌더 자리표시자 높이 정합, 라이트 테마 `--muted` 대비 보정.
- PWA 매니페스트에 앱 바로가기 2종(`/#/series`, `/#/trends`)을 선언했다(스펙 밖 추가).

# YouTube Trend Monitor — Frontend

React 19, TypeScript and Vite power the trend feed, searchable video explorer, comparison workspace, saved collection, charts and AI reports. Existing APIs serve all data; personalization stays on the device.

## Development

Use Node.js 22.12+ on the 22 release line, Node.js 24, or Node.js 26+. The repository's `.nvmrc` selects Node.js 22.

```bash
# From the repository root, with nvm installed:
nvm use
cd frontend
npm ci
npm run dev
```

Vite proxies `/api` to the backend at `http://localhost:8000`. Follow the [root README](../README.md) to run the backend. API failures display a retry action; saved metadata remains available in the collection.

## Workspace

- **Home** — existing ranked feed, hero selection, search, quiz and category distribution; quick access to exploration and comparison.
- **Explore** (`#/explore`) — Korean initial-consonant search, source/category/movement filters, five sort modes, card/table views and 24-item pagination. CSV exports every matching result.
- **Collection** (`#/explore?saved=1`) — manage up to 50 local bookmarks. Leaving a chart does not remove a saved title or give it invented current statistics.
- **Compare** (`#/compare`) — select up to four videos, including scoped YouTube Music entries. Compare views, increase since the first observation, or rank across 24 hours, one week or one month. Individual request failures can be retried; missing observations break lines.
- **Series / reports** — existing per-video and music time series, category-share charts and streamed AI briefings.

Filters, comparison selection, period and metric live in the URL hash. `pick=<videoId>:<chartId>` preserves music-chart identity; regular video histories always represent Korea's overall trending chart. Bookmarks themselves are not copied by sharing a URL.

## Verification

```bash
npm run typecheck
npm run test
npm run lint
npm run build

# Browser installation is needed once:
npx playwright install chromium
npm run test:e2e
```

On Linux, `npx playwright install --with-deps chromium` also installs Chromium's system dependencies.

Playwright builds the production SPA, starts a loopback preview server, and runs desktop and mobile Chromium projects with deterministic API fixtures. No AWS or YouTube credentials are needed. It covers filters/history, bookmarks and archived details, comparison scope and partial errors, CSV downloads, existing screens, compact layouts and all ten themes' primary-action contrast.

If the test port is occupied:

```bash
E2E_PORT=4318 npm run test:e2e
```

Screenshots and failure traces are written to `test-results/` and excluded from git. The fixtures are test data and are never bundled into the application. Browser tests block service workers; they do not replace live deployment or PWA cache smoke checks.

---

## 한국어

영상 탐색·비교·관심 보관함을 기존 피드에 연결한 프론트엔드입니다. `.nvmrc`에 맞춰 Node.js 22를 선택한 후 `npm ci`, `npm run dev`로 시작하실 수 있습니다. 백엔드 실행 방법은 [루트 README](../README.md)를 참고해 주세요.

탐색 화면에서는 초성 검색과 출처·카테고리·순위 움직임 필터를 함께 사용하실 수 있습니다. 카드와 표 보기를 전환하고 전체 검색 결과를 CSV로 저장하실 수 있습니다. 모바일에서는 상세 필터를 펼쳐 조건을 바꾸실 수 있습니다.

영상의 비교 버튼으로 최대 4편을 선택하면 조회수, 첫 관측 대비 증가량, 순위를 한 화면에서 확인하실 수 있습니다. 한국 전체 급상승과 각 음악 차트의 출처를 구분하며, 기록이 없는 시간은 선을 연결하지 않습니다. 증가량은 각 영상의 첫 관측부터 계산되므로 고정 기간 성장률로 해석하시면 안 됩니다.

관심 영상은 이 기기에 최대 50편까지 저장됩니다. 차트 밖 영상이나 수집 서버 연결 실패 상황에서도 저장한 정보를 확인하실 수 있습니다. 저장소가 차단된 브라우저에서는 세션 메모리로 동작하며 안내가 표시됩니다.

`npm run test:e2e`는 실제 프로덕션 빌드에 테스트 API를 연결해 데스크톱·모바일 동작을 검증합니다. 테스트에는 AWS/YouTube 키가 필요하지 않으며, 테스트 데이터는 실제 앱에 포함되지 않습니다.

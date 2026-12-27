# 프로덕션 배포 기록 — 2026-12-26

- 대상: 현재 계정의 기존 `YoutubeTrendsStack`, `ap-northeast-2`
- 사이트: https://d2y73ug3aaah05.cloudfront.net
- 소스: `main` `24acb45` ([PR #1](https://github.com/whchoi98/youtube-trend/pull/1) 병합 커밋)
- 실행: Node.js 24.22.0 환경에서 `./scripts/deploy.sh`
- 결과: 종료 코드 0, CloudFormation `UPDATE_COMPLETE`, ECS 배포 `COMPLETED`

## 반영 범위

시간당 조회수 계산, 1MB를 넘는 스냅샷 범위 조회, 중단된 브리핑 표시를 수정했다. GuardDuty 이미지 권한은 운영 스택에 이미 있던 정책이며 이번에 `main`의 코드와 일치시켰다. 배포 전 템플릿 비교에서 변경은 ECS 컨테이너 이미지 한 항목뿐이었다.

| 항목 | 배포 결과 |
|---|---|
| 태스크 정의 | `YoutubeTrendsStackTask1B7921A8:20` → `:21` |
| 이미지 태그 | `4be831a84b0029b2864c72c0f6ab7382cbeadb538f311bb7d37ef02a18e70622` |
| 새 프론트 진입 자산 | `/assets/index-DK74javn.js` |
| ECS 태스크 | desired 1 / running 1, 앱 컨테이너 `HEALTHY`, GuardDuty 에이전트 `RUNNING` |
| ALB 대상 | `healthy` |
| CDK 배포 시간 | 141.29초, CDK 전체 182.27초 |

## 검증

- 파이프라인에서 백엔드 151개, 프론트엔드 150개 테스트와 타입 검사·빌드가 통과했다. Playwright 32개는 병합 전 같은 내용의 브랜치에서 통과했다.
- 스모크 6개가 모두 통과했고 브리핑 API가 200으로 응답했다.
- 점유율 추이: 72시간은 73개, 96시간은 97개 지점이 모두 최신 수집 시각(2026-12-26T13 UTC)까지 나왔다. 수정 전에는 각각 56개, 55개였고 최신 구간이 빠졌다.
- 시간당 조회수: 40초 간격의 두 응답에서 값이 같았다. 1위 영상은 15,704회였으며 수정 전에는 같은 데이터가 12,061회에서 11,817회로 작아지고 있었다.
- 실제 운영 데이터를 쓰는 Chromium 데스크톱·모바일 에뮬레이션에서 홈, 점유율, 브리핑, 탐색, 시계열 화면을 확인했다. API 오류와 JavaScript 페이지 오류는 없었다.
- 배포 후 앱 로그에 ERROR와 WARNING은 없었다.

중단된 브리핑 표시는 모의 응답을 쓰는 Playwright 테스트로 검증했다. 라이브에서는 새 코드가 제공되는 것과 정상 브리핑에 중단 안내가 나오지 않는 것만 확인했다. 배포 시 버전 태그는 생성하지 않았다.

# 프로덕션 배포 기록 — 2026-12-31

- 대상: 현재 계정의 기존 `YoutubeTrendsStack`, `ap-northeast-2`
- 사이트: https://d2y73ug3aaah05.cloudfront.net
- 소스: `main` `b44aecc` ([PR #2](https://github.com/whchoi98/youtube-trend/pull/2) 병합 커밋)
- 실행: Node.js 24.22.0 환경에서 `./scripts/deploy.sh`
- 결과: 종료 코드 0, CloudFormation `UPDATE_COMPLETE`, ECS 배포 `COMPLETED`

## 반영 범위

점유율 차트에서 8분야 밖 카테고리를 "기타"로 묶고, 캐시 저장에 실패해도 완성된 브리핑을 반환하게 했다. FastAPI와 Starlette도 업그레이드했다. 배포 전 템플릿 비교에서 변경은 ECS 컨테이너 이미지 한 항목뿐이었다.

| 항목 | 배포 결과 |
|---|---|
| 태스크 정의 | `YoutubeTrendsStackTask1B7921A8:21` → `:22` |
| 이미지 태그 | `3fe73d7f2b9cfd4e0f0c16d58a9592648e1fa57d5e0c0cf86cd73b40671ab512` |
| 이미지 안의 패키지 | FastAPI 0.168.5, Starlette 1.11.2, uvicorn 0.30.6 |
| 새 프론트 진입 자산 | `/assets/index-1BBrZWgs.js` |
| ECS 태스크 | desired 1 / running 1, 앱 컨테이너 `HEALTHY`, GuardDuty 에이전트 `RUNNING` |
| ALB 대상 | `healthy` |
| CDK 배포 시간 | 151.45초, CDK 전체 242.39초 |

## 검증

- 파이프라인에서 백엔드 153개, 프론트엔드 152개 테스트와 타입 검사·빌드가 통과했다. Playwright 34개는 병합 전 같은 내용의 브랜치에서 통과했다.
- 스모크 6개가 모두 통과했고 브리핑 API가 200으로 응답했다.
- 점유율 차트: 일주일 구간의 범례에서 마지막 항목이 배포 전에는 "22"였고 배포 후에는 중립색(`#a1a1aa`)의 "기타"로 나왔다.
- 스트리밍: 캐시되지 않은 추이 리포트가 CloudFront를 거쳐 168개 조각으로 4.62초부터 10.44초까지 나뉘어 도착했고 `done`으로 끝났다.
- 오류 계약: 잘못된 분야와 잘못된 퀴즈 요청은 400, 없는 경로는 404이며 모두 `{"error"}` 본문을 반환했다. 정적 자산의 단일 Range 요청은 206으로 응답했다.
- 실제 운영 데이터를 쓰는 Chromium 데스크톱·모바일 에뮬레이션에서 홈, 점유율, 브리핑, 탐색, 시계열 화면을 확인했다. API 오류와 JavaScript 페이지 오류는 없었다.
- 정각 수집: 새 태스크의 첫 수집(2026-12-31T08:00 UTC)이 누락(`skipped`)과 품질 저하(`degraded`) 없이 끝났고 태그 30개가 저장됐다. 08:02 UTC까지 앱 로그에 ERROR와 WARNING은 없었다.

캐시 저장 실패는 라이브에서 일으키지 않았고 자동 테스트로만 검증했다. 배포 시 버전 태그는 생성하지 않았다.

# 프로덕션 배포 기록 — 2026-09-13

- 대상: 현재 계정의 기존 `YoutubeTrendsStack`, `ap-northeast-2`
- 사이트: https://d2y73ug3aaah05.cloudfront.net
- 실행: Node.js 22 환경에서 `./scripts/deploy.sh`
- 결과: 종료 코드 0, CloudFormation `UPDATE_COMPLETE`, ECS 배포 `COMPLETED`

## 반영 범위

영상 탐색·관심 보관함·최대 4편 비교·CSV·모바일 화면·요청 안정화가 포함된 현재 작업 트리를 배포했다. 배포 전 템플릿 비교에서 변경은 ECS 컨테이너 이미지 한 항목뿐이었다. 기존 19개 리소스의 구성과 사이트 주소, 원본 검증 토큰은 유지했다.

Docker 빌드에는 로컬 `node_modules`, Playwright 결과·리포트, `.env`가 포함되지 않도록 확인했다. 실제 전송한 빌드 컨텍스트는 약 1.38MB였다.

| 항목 | 배포 결과 |
|---|---|
| 태스크 정의 | `YoutubeTrendsStackTask1B7921A8:18` → `:19` |
| 이미지 태그 | `b078c77a4cd3186b1600b2b4c32072c07938da83bfaf2d143d22f18cbd69152c` |
| 실행 중인 앱 이미지 digest | `sha256:1c11dc7576c132883f6514f7dbd2a9b7227a98ceb2e67926d773c117a1e2ba20` |
| 새 프론트 진입 자산 | `/assets/index-BAwavmLU.js` |
| ECS 태스크 | desired 1 / running 1 / pending 0, 태스크와 앱 컨테이너 `HEALTHY` |
| ALB 대상 | `healthy` |
| CDK 배포 시간 | 181.64초, CDK 전체 217.39초 |
| 최종 AWS 상태 확인 | 2026-09-13 03:52 UTC |

## 검증

- 파이프라인에서 백엔드 143개, 프론트엔드 150개 테스트와 타입 검사·빌드가 통과했다.
- Docker 내부에서도 `npm ci`와 프로덕션 빌드가 성공했고, npm 감사 결과 취약점은 0건이었다.
- 스모크 6개가 모두 통과했다: healthz, SPA, trending, categories, 잘못된 scope 400, 없는 API 404.
- 브리핑 API가 200으로 응답했다.
- 실제 사이트 HTML이 새 이미지와 동일한 프론트 진입 자산을 참조함을 확인했다.
- 모의 응답을 사용하지 않는 Chromium에서 실제 운영 데이터로 탐색, 임시 브라우저의 관심 영상 저장·복원, 두 영상의 24시간 비교·지표 변경, 시계열 CSV 다운로드를 확인했다.
- 390px 모바일 에뮬레이션에서 실제 탐색 화면, 하단 메뉴, 상세 필터와 가로 넘침 여부를 확인했다.
- 라이브 브라우저 검사 중 API 오류와 JavaScript 페이지 오류는 없었다.

저장 기능 검증은 독립된 임시 브라우저의 localStorage에서 수행했다. 실제 iOS 기기나 설치형 PWA의 오프라인·캐시 교체 검증을 의미하지는 않는다. 이 기록은 미커밋 작업 트리에서 수행한 배포 검증을 설명하며, Git 소스 반영과는 별도의 운영 단계다. 배포 시 버전 태그는 생성하지 않았다.

[개발 단계 검증 기록](2026-09-13-workspace-upgrade.md)

# 프로덕션 배포 기록 — 2026-12-31 수집 중단 경보

- 대상: 현재 계정의 기존 `YoutubeTrendsStack`, `ap-northeast-2`
- 사이트: https://d2y73ug3aaah05.cloudfront.net
- 소스: `main` `435879e` ([PR #4](https://github.com/whchoi98/youtube-trend/pull/4) 병합 커밋)
- 실행: Node.js 24.22.0 환경에서 `./scripts/deploy.sh`
- 결과: 종료 코드 0, CloudFormation `UPDATE_COMPLETE`, ECS 배포 `COMPLETED`

## 반영 범위

정각 수집이 75분 동안 성공하지 못하면 `ALARM`이 되는 CloudWatch 경보를 추가했다. 운영자의 결정에 따라 `ALARM_EMAIL` 없이 배포했으므로 이메일 구독은 없고 경보 상태만 남는다. 앱 기능은 바뀌지 않았다.

| 항목 | 배포 결과 |
|---|---|
| 추가된 리소스 | SNS 토픽, 로그 지표 필터, CloudWatch 경보 `youtube-trends-collection-stalled` |
| 교체·삭제된 리소스 | 배포 전 템플릿 비교에서 없음. 로그 그룹도 유지됐다 |
| 태스크 정의 | `YoutubeTrendsStackTask1B7921A8:22` → `:23` |
| 이미지 태그 | `cd413ac0498200091642c43906de185594870987c0dea3dd81c18ea98331ac37` |
| 프론트 진입 자산 | `/assets/index-1BBrZWgs.js` (이전 배포와 같음) |
| ECS 태스크 | desired 1 / running 1, 앱 컨테이너 `HEALTHY` |
| ALB 대상 | `healthy` |
| CDK 배포 시간 | 111.24초, CDK 전체 144.24초 |

## 검증

- 파이프라인에서 백엔드 154개, 프론트엔드 152개 테스트와 타입 검사·빌드가 통과했다. 인프라 8개와 저장소 구조 95개는 병합 전 같은 내용의 브랜치에서 통과했다.
- 스모크 6개가 모두 통과했고 브리핑 API가 200으로 응답했다.
- 경보 발생: 생성 직후(14:26:20 UTC) 성공 기록이 없어 `ALARM`으로 바뀌었고 SNS 동작이 실행됐다. 누락된 데이터를 위반으로 처리하는 설정이 의도대로 동작했다.
- 경보 해제: 15:00 UTC 정각 수집의 성공 로그가 `CollectSuccess` 1로 집계됐고 15:01:20 UTC에 `OK`로 바뀌었다. 그 사이 수집이 없던 5분 구간은 모두 0으로 기록됐다. 다음 정각인 16:00 UTC까지 상태가 `OK`로 유지돼 정상 수집 사이의 오경보는 없었다.
- 정각 수집: 새 태스크의 첫 수집이 누락(`skipped`)과 품질 저하(`degraded`) 없이 끝났다. 15:01 UTC까지 앱 로그에 ERROR와 WARNING은 없었다.
- 실제 운영 데이터를 쓰는 Chromium 데스크톱·모바일 에뮬레이션에서 홈, 점유율, 브리핑, 탐색, 시계열 화면을 확인했다. API 오류와 JavaScript 페이지 오류는 없었다.

이메일 발송은 구독이 없어 검증하지 않았다. 배포 시 버전 태그는 생성하지 않았다.

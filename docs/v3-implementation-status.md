# V3 구현·검증 기록

2026-10-24 · 버전 0.3.0 · 작업 브랜치 dev

승인된 흑백청·사각형 UI와 얼굴 아이콘을 실제 확장에 반영했다. 새 의존성·필수 권한은 추가하지 않았다.

| Task | 변경·결과 |
|---|---|
| V3-T0 | 승인 설계 고정. 개인 Chrome 실제 UI는 환경 제약으로 기록 |
| V3-T1 | 표본 부족·신호 충돌·불안정·해석 불가 배경의 구조화된 이유, 문서 토큰·빌드 식별 |
| V3-T2 | 흑백청·직각 팝업, 원본 복구·재연결. 실제 확장 popup.html 문서 검증 |
| V3-T3 | storage.session 중지·재개, 탭별 툴바. 여러 탭·새 탭·worker 종료·브라우저 재시작 검증 |
| V3-T4 | 사이트 목록·검색·초기화. canonical auto/null로 legacy 설정 부활 차단. 권한은 유지 |
| V3-T5 | 표준(밝기100)·부드럽게(95), 전역 기본·사이트 지정·상속. 실제 변환 색상 변화 확인 |
| V3-T6 | ON/OFF/AUTO 원본과 PNG. 16px 눈·입 획 보정, 16/24/32/48/128px |
| V3-T7 | 아래 회귀·문서·버전·라이선스 원문 포함 확인 |

모드와 프리셋은 한 번의 local.set으로 저장하며 백그라운드에서 직렬화한다. 중지 상태는 local 설정과 분리한다. 중지 중 모드 변경은 저장하고 재개 시 적용한다. 확장 사용 ON은 정책 활성, 페이지 AUTO는 사이트 자체 다크 보존이다. 대기·권한·연결 오류는 AUTO로 표시하지 않는다.

## 자동 검증

| 명령 | 결과 |
|---|---|
| npm run typecheck | 통과 |
| npm run icons | PNG 15개 생성·16px 광학 보정 |
| npm run build | 통과. 옵션 화면·PNG·빌드 식별·MIT 원문 포함 |
| npm test | 10개 통과 |
| npm run test:browser | 13개 통과 |
| node tests/acceptance.mjs | 7개 통과 |
| npm run test:v3 | 15개 통과 |
| npm run test:v3:worker | 2개 통과 |

[MV3 결과](browser-results.json) · [추가 인수](acceptance-results.json) · [V3](v3-results.json) · [worker](v3-worker-results.json)

V3 인수는 엔진 색상·입력값·원본 복구·네이티브 다크 보존·사이트 초기화·잘못된 설정 거부·툴바 제목·긴 hostname·키보드·좁은 초기 viewport에서도 유지되는 360px 기본 폭을 검사했다. 실제 Chrome 배율 UI 조작은 별도 검증 항목이다.

Worker 테스트는 격리된 Chromium에서 확장의 service_worker target을 실제 종료한 뒤 메시지로 깨워 session 중지를 유지하는지 확인했다.

## 남은 수동 확인

- 실제 권한 승인·거부·취소·재허용. 개인 Chrome의 팝업 폭·표시는 아래 수정 후 사용자 스크린샷으로 확인했다.
- 로그인된 ChatGPT 라이트↔다크 전환 전체 흐름.
- 실제 Chrome 툴바 100/125/150/200% 배율에서 최종 PNG 시인성.

Browser Use가 chrome://extensions 접근을 보안 정책으로 차단해 우회하지 않았다. popup.html은 확장 origin에서 활성 fixture 탭과 연결해 검증했다. fixture origin 권한은 테스트 복사본 manifest에서 부여하므로 실제 권한창 확인을 대체하지 않는다.

## 설치·범위

C:\Users\guseo\IdeaProjects\dark\dist를 로드 대상으로 사용한다. 갱신 후 확장과 기존 페이지를 직접 새로고침한다. 별도 ZIP은 필요하지 않으며 dist는 Git에 올리지 않는다.

아이콘 원본·PNG는 assets/icon-source와 assets/icons에 있다. npm run icons는 기존 Playwright Chromium을 사용한다. 일반 빌드는 저장된 PNG를 복사하므로 브라우저 설치 없이 수행할 수 있다. Dark Reader 4.9.133과 MIT 원문·고지는 유지했다.

범위 밖: 예약·동기화·내보내기/가져오기·경로별 예외·임의 CSS·PDF와 모든 iframe 지원.

## 팝업 폭 회귀 수정 — 2026-10-24

초기 팝업 viewport에 종속되던 max-width:100vw를 제거하고 html.popup에 width/min-width 360px를 지정했다. 좁은 viewport용 재배치 규칙도 제거했다. 일반 탭을 좁히는 검사만으로는 툴바 팝업의 자동 크기 문제를 검증할 수 없었다.

기존 V3 시나리오 15개를 통과했고, node tests/popup-size.mjs로 격리된 Chromium의 chrome.action.openPopup을 실제 호출해 root/body 360px와 viewport 375px(스크롤바 여백 포함)을 확인했다. 가로 넘침은 없었다. [실측 결과](popup-size-results.json)를 포함한다. 사용자가 개인 Chrome에서 해결된 최종 스크린샷을 제공해 실제 표시도 확인했다.

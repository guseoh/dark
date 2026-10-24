# V5 구현·검증 기록

2026-10-24 · 0.5.0 · dev · 단일 Issue #6

## 결과

| Task | 구현 |
|---|---|
| T1 | 자세히 제거. 현재 사이트·경로·프리셋·진단을 전체 설정 탭으로 이동. 문서 문맥은 session에서 한 번 소비, 5분 만료, 탭 재사용 |
| T2 | 표시값=엔진 값+10. 기본 표시 100%=엔진 90, 부드럽게 95%=85. 엔진 숫자 저장은 그대로 유지 |
| T3 | 폭 280px, 실제 변환 fixture 팝업 280×263px. 모드는 텍스트 radio group, 밝기는 슬라이더 하나 |
| T4 | 초기 불확실 감지 추가 검사 최대 2회, 연결 시도 최대 3회. 권한 복귀·문서/빌드/경로 검증·스타일시트 load 반영 |
| T5 | 실제 동작·선택 모드와 규칙 출처·밝기 상속 출처를 같은 판정 결과로 표시. 동일 값의 규칙 변경은 재변환 없이 메타데이터 갱신 |
| T6 | 선택형 시스템 활성 조건. 라이트에서는 force도 원본 유지, 다크에서 기존 정책 적용. 전체 세션 중지가 우선 |

마지막 변경 실행 취소·시간 제한 중지·단축키·동기화·로고/차트 보정·배포 재설계는 추가하지 않았다. 기존 백업 가져오기 취소는 유지한다. 신규 의존성·API 권한은 없다. Dark Reader 4.9.133과 MIT 원문·고지는 유지했다.

## 주요 결정

- 원본 다크와 판단 불가 화면을 자동 모드에서 보존한다. 불확실 감지 retry는 원본 판정을 강제로 LIGHT로 바꾸지 않는다.
- 기본/내장 프리셋은 새 정의를 따르고, 기존 custom·사용자 프리셋은 엔진 단위를 유지한다. 예전 custom 100은 표시 110%이며 외관은 유지된다.
- 수치 변환은 brightness.ts에 모으고 UI 입출력 경계에서 한 번만 적용한다. 엔진·메시지·영구 저장·백업 숫자는 엔진 단위다.
- 현재 사이트 편집은 문서 토큰·경로·빌드 식별자와 실제 권한을 확인한다. 오래된 탭/경로에서 저장을 거부하고 입력 보존 후 다시 열기를 안내한다. 자동 페이지 새로고침은 없다.
- 모드와 밝기 출처는 독립적이다. 경로 모드가 적용되고 밝기는 사이트/기본값을 상속할 수 있다. 상세 개인 경로는 진단 내보내기에서 제외한다.
- 시스템 연동은 기본 비활성(always)이다. Chrome의 prefers-color-scheme을 따르며 OS 레지스트리를 읽지 않는다. 숨긴 탭도 라이트 전환에서는 즉시 변환을 해제한다.
- schemaVersion 4와 backup formatVersion 2는 activationMode를 보존한다. V4 schema 3과 backup v1을 지원하고 부재한 활성 조건은 always로 채운다. V4 숫자를 표시값으로 재해석하지 않는다.
- 새로운 전역 설정도 백업 스냅샷/리비전·병합/교체·기존 가져오기 취소에 포함된다. 구버전으로 자동 downgrade하지 않는다.

## 검증

| 명령/범위 | 결과 |
|---|---|
| npm run typecheck / npm run build | 통과 |
| 단위 검사 | 기존 16개 + V5 6개, 총 22개. 추가한 연결 성공/끊김 예산 테스트는 별도 파일 재실행으로 확인 |
| npm run test:browser | 기존 MV3 13개 통과 |
| node tests/acceptance.mjs | 7개 통과 |
| npm run test:v5 | 18개 시나리오 통과 |
| node tests/v3-worker.mjs | worker 실제 종료·깨우기 2개 통과 |
| node tests/popup-size.mjs | 실제 chrome.action.openPopup root/body/viewport 280px, 가로 넘침 없음 |
| node tests/mode-latency.mjs | 예열 5회 후 30회, 이벤트→대표 body 색상+상태 측정 |
| npm run package / Python zipfile | 27개 파일·ZIP CRC·SHA256·manifest/라이선스 확인 |
| node tests/package.mjs | 소스/의존성 없는 ZIP을 풀어 격리 Chromium에서 그대로 로드, 팝업 시작 성공 |

[V5 인수](v5-results.json) · [MV3](browser-results.json) · [추가 인수](acceptance-results.json) · [worker](v3-worker-results.json) · [실제 팝업](popup-size-results.json) · [전환 시간](mode-latency-results.json) · [패키지](package-results.json)

현재 사이트 문맥 전달/소비/만료·설정 탭 재사용, 키보드와 radio 선택, 슬라이더 100회 입력의 영구 저장 0, 취소/팝업 닫기 복구, 엔진 값 보존, 프리셋 생성/삭제, 경로 우선순위/동일 값 메타데이터, 시스템 라이트/다크×3모드, 숨김/복귀, 전체 중지 우선, stale target 거부, 불확실 감지 retry 종료/회복, 일반 본문 갱신 무재검사, v1/v2 백업과 진단·재시작을 확인했다.

실제 변환 fixture 문서의 기본 팝업은 280×263px였다. 별도 네이티브 action 팝업은 기본 about:blank/지원 제한 문맥에서 높이 238px였다. 두 상태를 동일한 화면 측정으로 혼동하지 않는다. 밝기 수정 시 높이는 350px 이내로 검증했다.

모드 전환 p95는 강제 다크 47.4ms, 원본 복구 39.8ms였다. DOM click 이벤트 전달→대표 body 색상/상태 확인이며 통신 비용을 포함한다. 개인 Chrome의 실제 사용자 클릭 시간이나 전체 사이트 성능 보장으로 표현하지 않는다. 성능 숫자는 환경에 따라 달라질 수 있다.

V4 UI 전용 인수는 V5로 대체했다. test:v3/test:v4 명령은 현재 인수의 호환 진입점이며 기존 정책·원본 복구·worker 검사는 유지한다.

## 남은 실제 환경 확인

- 실제 Windows/Chrome 설정에서 시스템 라이트↔다크 전환.
- 개인 Chrome의 실제 권한 승인·거부·취소·재허용 UI 및 로그인된 ChatGPT 전체 테마 전환.
- 실제 Chrome 100/125/150/200% 배율에서 팝업·아이콘 시인성.
- Node 없는 별도 물리 Windows PC 설치와 기존 설치의 실제 V4→V5 업그레이드.

자동 검사는 격리 Chromium·로컬 fixture·색상 선호 에뮬레이션이다. 위 항목을 자동 통과로 완료 처리하지 않는다. Browser Use에서 차단된 chrome://extensions를 우회하지 않았다.

## 설치·운영

기존 C:\Users\guseo\IdeaProjects\dark\dist를 로드 중이면 확장과 기존 페이지를 새로고침한다. PC 재시작 후 빌드는 필요하지 않다. 배포 ZIP은 빌드 없는 신규 설치용이며 기존 dist 사용자에게 필수는 아니다. 이번 작업에서는 태그·Release 게시·스토어 게시를 수행하지 않는다.

# V4 구현·검증 기록

2026-10-24 · 0.4.0 · dev

## 구현

| Task | 결과 |
|---|---|
| T0 | V3/V4 60초 본문 갱신 기준 측정, 예열 5회 후 diagnose 30회 측정 |
| T1 | 직접 모드 조작의 일반 debounce 우회, 최신 세대 우선, 일반 본문 추가 무재검사, 일반 시작 간격·최대 대기 |
| T2 | 측정 안의 스타일 값/배경 캐시, 엔진 밝기 갱신, fetch 취소, 탭별 action 중복 제거 |
| T3 | origin+경로 규칙, 내장/사용자/custom/inherit 선택, 기존 V3 설정 호환 읽기 |
| T4 | 280px 팝업, 밝기 70~120 슬라이더·숫자·미리보기/적용/취소, 공유 프리셋 관리, 현재 문서 원본 보기 |
| T5 | JSON 백업·병합/교체·미리보기·직전 가져오기 취소, 민감정보 없는 로컬 진단 |
| T6 | 전체 배포 파일에 영향을 주는 빌드 식별자, 완성 ZIP/체크섬, PR CI와 태그 기반 초안 Release |
| T7 | 아래 자동 인수, 실제 Chrome 개인 환경 항목은 제한으로 명시 |

단축키·예약·동기화·대비 조절은 포함하지 않았다. 새 의존성이나 API 권한은 추가하지 않았다. Chrome 120 이상을 manifest에 명시했다. Dark Reader 4.9.133과 MIT 원문·고지는 유지했다.

## 구현 결정

- 밝기 갱신은 엔진 enable 옵션 업데이트를 사용한다. 테스트에서 스타일 제거 없이 실제 표면색이 바뀌었다. 미리보기 입력은 최대 10회/초이며 영구 저장은 적용 시 한 번 수행한다.
- V3 문자열/null 프리셋은 호환 읽기하고 새 선택 구조를 함께 지원한다. 모든 기존 값을 시작 시 일괄 덮어쓰지 않는다. schemaVersion은 새 쓰기에서 3으로 올린다.
- 현재 문서 원본 보기는 documentToken과 storage.session으로 식별한다. SPA에서 유지하고 새 문서에서 해제한다.
- 백업 교체는 canonical 초기값을 같은 storage.set에 함께 기록하여 legacy 설정이 살아나지 않게 한다. 직전 상태도 같은 쓰기에 저장한다. 이후 별도 설정 변경이 있으면 가져오기 취소를 거부해 최신 설정을 덮지 않는다.
- 프리셋 ID 충돌은 참조를 함께 재매핑한다. 같은 파일을 다시 가져올 때 중복 프리셋이 늘지 않는다.
- 원본 판정 캐시는 문서 안에서만 유지하고 테마/스타일/경로 변경 시 무효화한다. 일반 본문 추가는 엔진 자체 DOM 처리에 맡긴다.
- 초기 흰 화면 0, 모든 사이트 완전 감지, 전체 CPU 30% 감소를 보장하지 않는다.

## 자동 검증

최종 명령별 결과와 수치는 완료 후 아래 결과 파일을 기준으로 확인한다.

- 타입 검사·빌드·단위 검사: npm run typecheck, npm run build, npm test.
- 기존 MV3: [browser-results.json](browser-results.json).
- 추가 인수: [acceptance-results.json](acceptance-results.json).
- V4: [v4-results.json](v4-results.json).
- worker 종료·재기동: [v3-worker-results.json](v3-worker-results.json).
- 실제 chrome.action.openPopup: [popup-size-results.json](popup-size-results.json).
- 설치 ZIP: [package-results.json](package-results.json). ZIP CRC 검사는 Python zipfile로 별도 수행.

V3 UI 전용 테스트는 V4 인수로 대체했으며 test:v3 명령은 호환 진입점이다. 테스트 복사본에만 fixture host 권한을 부여한다. 실제 권한창 승인 검증을 대신하지 않는다.

## 성능 기록과 해석

[V3 기준](v3-baseline-performance.json) · [V4 측정](v4-performance.json).

동일 Chromium에서 60초 동안 초당 10회 일반 본문을 추가했다. V3의 generation 증가는 600, V4는 0이었다. 이는 불필요 검사 예약을 없앤 결과이며 V3가 실제 엔진을 600번 재시작했다는 뜻은 아니다. 두 버전의 fallback 제거 횟수는 모두 0이었다.

렌더러 ScriptDuration/TaskDuration은 페이지·엔진 비용과 외부 실행 환경의 변동도 포함한다. 단일 60초 표본으로 정책 CPU 30% 감소나 경쟁 제품 대비 우위를 주장하지 않는다. 한 번의 heap 증감으로 메모리 누수 없음도 확정하지 않는다. p95 8ms 목표 충족 여부는 결과 JSON의 diagnoseP95Ms를 따르며, 미달이면 남은 최적화 항목이다.

T0에서 기록한 번들 크기는 분리 로딩을 정당화할 만큼 비용이 지배적이라는 근거가 없어 엔진 별도 주입 구조로 바꾸지 않았다. 전체 코드 변경의 결과로 content 번들은 증가했다.

## 운영

로컬 dist를 로드해 계속 사용할 수 있다. npm run package의 release/dark-0.4.0-chrome.zip은 새 PC나 빌드 없는 설치용이다. manifest.json이 ZIP 루트에 있으며 node_modules/소스/테스트를 포함하지 않는다. Node/npm 없는 별도 물리 Windows PC 검증은 하지 않았다. 대신 정확한 ZIP을 의존성 없는 폴더로 풀어 격리 Chromium에서 그대로 로드한다.

main으로 병합한 것만으로 Release가 게시되지는 않는다. 승인된 버전 태그가 푸시되면 CI가 전체 인수와 패키징 후 초안 Release를 생성한다. 공개 게시·스토어 등록·자동 업데이트는 이번 작업에 포함하지 않았다.

## 남은 실제 환경 검증

- 개인 Chrome의 로그인된 ChatGPT 라이트↔다크 전체 UI 흐름.
- 실제 사이트 권한 승인·거부·취소·재허용 창.
- 실제 Chrome 배율별 아이콘과 280px 팝업 시인성.
- 별도 PC의 신규 설치, 기존 설치 경로에서 V3→V4 업그레이드. 자동 인수는 V3 저장 데이터의 호환 읽기를 검사한다.
- 100회 전환 후 heap snapshot retained 참조 분석과 여러 반복 표본의 정책 CPU 분리 측정.

Browser Use 정책으로 차단된 chrome://extensions 접근을 다른 도구로 우회하지 않았다. 위 항목을 fixture 통과로 완료 처리하지 않는다.

최종 감지 측정은 중앙값 1.0ms / p95 1.5ms였다. 추가 색상 검사·검사 예약은 60초 부하에서 모두 0회였다. 전체 renderer ScriptDuration은 V3 0.626초 / V4 0.528초, TaskDuration은 3.365초 / 2.591초였으나 단일 표본이며 정책 CPU만의 개선율로 해석하지 않는다. 첫 V4 측정은 감지 p95 13.4ms였고 스타일 값을 한 번 읽어 저장하도록 조정한 뒤 한 차례 재측정했다.

## 최종 결과

타입 검사·빌드 통과, 단위 16개, 기존 MV3 13개, 추가 인수 7개, V4 17개, worker 2개를 통과했다. 실제 action 팝업은 root/body/viewport 280px, 높이 402px, 가로 넘침 없음이다. ZIP CRC·SHA256·27개 파일과 의존성 없는 설치 폴더 로드도 통과했다.

V4의 30회 Playwright click 시나리오는 비활성 테스트 탭에서 약 2초의 actionability 대기를 포함했다. 이를 엔진 처리 시간으로 해석하지 않는다. 별도 [이벤트→색상/상태 측정](mode-latency-results.json)은 예열 5회 후 30개 표본에서 강제 다크 중앙값 46.9ms / p95 91.4ms, 원본 복구 중앙값 45.2ms / p95 69.6ms였다. 이 경로는 DOM click 이벤트로 조작을 전달하고 대표 body 색상과 상태를 함께 확인하며 프로토콜 비용을 포함한다. 실제 개인 Chrome 사용자 클릭 시간과 같은 수치라고 주장하지 않는다.

최종 자체 검토에서는 프리셋 재가져오기 중복 방지, 백업 취소의 최신 설정 보호, 권한 회수 시 UI 비활성화, 끊긴 preview 포트 정리와 원본 판정 캐시 무효화 경로를 확인했다. 시간 측정 테스트는 문서 이동 뒤 실제 Chrome처럼 팝업을 다시 열도록 보정해 한 차례 재실행했다.

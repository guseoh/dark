# 공통 CSS 색상·이미지 변수 보정

## 순수 엔진 비교
동일 fixture를 원본 darkreader 4.9.133에 적용해 흰 버튼 배경과 그라데이션 소실을 각각 재현했다. 앞선 공통 힌트 후보가 그라데이션 문제를 새로 만든 것은 아니다. 원본 엔진에서는 버튼 배경이 rgb(255,255,255), 그라데이션 background-image가 none이었다.

## 최종 변경
사이트·프레임워크별 CSS 선택자를 제거하고 scripts/darkreader-patch.mjs에서 빌드 시 엔진을 보정한다. 원본 node_modules와 MIT 라이선스는 변경하지 않는다. 별도 DOM 보정 observer와 색상 역할 힌트 스타일시트도 사용하지 않는다.

- 초기 CSS를 렌더링하기 전에 인라인 변수 정의를 수집한다. 동적 변경은 기존 엔진 observer와 캐시를 사용한다.
- background shorthand의 미해결 변수는 색상·이미지용 변수를 함께 참조하고 마지막 fallback을 보존한다.
- 이미지 별칭과 색상↔이미지 값 변경을 변수 의존 관계와 실제 값에 따라 처리한다.
- 인라인 이미지 변수의 Promise 결과도 적용한다. 이전 작업·변경된 원본·분리된 요소·비활성화된 세대의 결과는 무시한다.
- 비활성화 시 생성한 변수와 작업 상태를 정리하고 원본 변수 값·숫자 변수·미디어 필터는 유지한다.

엔진 버전, 패치 위치, 중복 적용과 content 번들의 패치 누락을 검사한다. 버전 또는 원본 코드가 바뀌면 검토 없이 빌드를 진행하지 않는다. 엔진 업그레이드 시 이 패치를 다시 검토해야 한다. 번들 engine-version.json에 inline-css-variables-v1을 기록한다. README와 제3자 고지에 수정 배포 사실을 명시한다.

## 검증
- npm run typecheck / npm run build: 통과
- npm test: 23개 통과(기존 22개 + 패치 거부 조건)
- npm run test:variables: 12개 통과. 임의 호스트·일반 변수 이름, 중첩 fallback, 글자 대비 4.5:1 이상, 그라데이션·이미지 별칭·URL, 동일 변수 이름의 다른 값, 동적 추가·변경·삭제, 색상↔이미지 변경, 밝기·포커스·원본 복원·SPA 경로, 이전 세대 이미지 응답 방어.
- npm run test:browser: 13개 통과
- node tests/acceptance.mjs: 7개 통과
- npm run test:v5: 18개 통과
- node tests/resources.mjs: 네이버 수정의 리소스·권한·용량·형식 제한 회귀 통과
- npm run test:v3:worker: 2개 통과
- node tests/popup-size.mjs: 실제 action 팝업 너비 280px, 높이 238px
- node tests/mode-latency.mjs: 30개 표본, warmup 5개. 강제 다크 median 34.48ms / p95 49.48ms, 원본 median 31.27ms / p95 45.45ms. 격리 fixture의 DOM 클릭 이벤트→대표 배경색·상태 기준이며 실제 사용자의 물리 클릭 지연 측정과 다르다.
- npm run package / node tests/package.mjs: SHA256·압축 해제·의존성 없는 확장 로드·팝업 및 원문 MIT 라이선스 포함 확인

실제 로그인된 인프런 화면은 새 공통 빌드로 아직 재확인하지 않았다. 사용자 페이지·대화·강의 자료를 수집하지 않았으며 모든 비교·회귀는 격리 Chromium의 자체 fixture에서 수행했다. 모든 사이트의 모든 CSS 기능에 대한 무결성을 보장하는 것은 아니다.

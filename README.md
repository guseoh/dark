# Dark

밝은 페이지를 어둡게 변환하고, 이미 어두운 페이지는 원본 그대로 유지하는 개인용 Chrome MV3 확장입니다. 기존 Dark Reader 확장 설치가 필요하지 않습니다. Dark Reader 4.9.133을 로컬 변환 엔진으로 포함합니다.

## 개발 및 로컬 설치

Node.js 22 이상과 npm을 사용합니다. 작업 브랜치는 dev입니다.

1. npm ci
2. npm run typecheck
3. npm run build
4. Chrome에서 chrome://extensions 를 열고 개발자 모드를 켭니다.
5. '압축해제된 확장 프로그램을 로드합니다'에서 이 저장소의 dist 폴더를 선택합니다.
6. 대상 사이트를 열고 Dark 팝업에서 '이 사이트에서 사용'을 누릅니다.

생성된 ZIP은 배포·보관용입니다. Chrome 로컬 설치 시 ZIP을 풀고 manifest.json이 있는 폴더를 선택하세요. 설치 이후 소스 변경 시 다시 빌드하고 확장 관리 화면에서 새로고침한 뒤 페이지도 새로고침합니다.

## 사용

- 자동: 명확히 밝은 페이지에만 변환합니다.
- 원본 유지: 해당 호스트에서는 변환하지 않습니다.
- 강제 다크: 불명/혼합 판정을 무시하고 변환합니다.
- 다시 검사: 원본을 재측정하고 반복 전환 보호를 해제합니다.

최초 사이트 권한 허용 뒤에는 같은 사이트 방문 시 자동 실행됩니다. 서브도메인 설정은 독립적입니다. 다른 색상 변환 확장은 해당 사이트에서 꺼두세요.

## 검증

- npm test: 정책·경계값·잘못된 설정 단위 테스트
- npx playwright install chromium: 최초 테스트 브라우저 준비
- npm run test:browser: 실제 MV3 번들 기반 격리 브라우저 검증
- node tests/public-sites.mjs: 외부 사이트 접근 기반 별도 검사

브라우저 테스트는 임시 확장 사본에 fixture origin 권한을 추가합니다. 배포 manifest에는 상시 사이트 권한이 없으며 사용자가 사이트별로 허용합니다. 결과와 미검증 항목은 docs/implementation-status.md 및 결과 JSON에 기록합니다.

## 배포

개인용 배포는 dist 로컬 로드 방식입니다. 스토어 게시나 서명된 자동 업데이트는 포함하지 않습니다. 실행 중 CDN의 JavaScript를 받아 실행하지 않습니다. npm 패키지 버전과 lock 파일을 고정합니다.

## 라이선스

이 프로젝트는 색상 변환 엔진으로 [Dark Reader](https://github.com/darkreader/darkreader) **4.9.133**을 사용합니다.

- 라이선스: **MIT License**
- 저작권: **Copyright (c) 2026 Dark Reader Ltd.**
- 라이선스 원문: [licenses/darkreader-MIT.txt](licenses/darkreader-MIT.txt)
- 제3자 소프트웨어 고지: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Dark Reader의 저작권 고지와 MIT 라이선스 원문을 보존합니다. 빌드 시 고지 파일과 라이선스 원문을 dist 폴더에도 포함하므로, 해당 폴더를 복사하거나 배포할 때 함께 유지해야 합니다.

위 MIT 고지는 Dark Reader 엔진에 적용됩니다. 직접 작성한 Dark 프로젝트 코드 전체의 라이선스를 MIT로 지정한 것은 아닙니다. Dark는 Dark Reader의 공식 배포물이 아닌 독립 프로젝트입니다.

## 현재 한계

ChatGPT 실제 대화 화면의 라이트/다크 전환은 자동 테스트 프로필의 접속 확인 화면 때문에 미검증입니다. 현재는 일반적인 루트 테마 속성과 원본 스타일 감지를 사용하며, 검증되지 않은 ChatGPT 전용 선택자를 넣지 않았습니다. 해당 검증은 1차 MVP 이후 후속 확인 항목으로 남깁니다.

일부 단순·혼합 페이지는 표본 부족으로 원본을 유지할 수 있습니다. 이런 경우 강제 다크를 사용하세요. 사진·영상 요소는 이미지 분석에서 제외하되 일반 배경 이미지·그라데이션은 엔진 기본 처리를 사용합니다. 페이지 내부 스타일시트 프록시는 끕니다. 이 때문에 일부 CSS-in-JS 변경과 외부 CSS/이미지는 완벽히 처리되지 않을 수 있으며, 외부 요청 실패 시 팝업에 안내합니다.

내부 브라우저 페이지, PDF, iframe 내부, closed Shadow DOM은 지원 범위 밖입니다. 권한 취소 또는 확장 자체 비활성화 후 잔여 스타일이 보이면 페이지를 새로고침하세요. 원본 재검사 과정에서 잠깐 원본이 보일 수 있습니다. 브라우저 보안 제한을 우회하지 않습니다.

통합 요구사항: docs/prd-design-v1.md.

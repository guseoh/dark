# Dark

밝은 페이지를 다크 모드로 바꾸고, 이미 어두운 페이지는 원본을 유지하는 개인용 Chrome 확장입니다.

**현재 버전: 0.4.0 · Manifest V3 · Chrome 120 이상**

색상 변환 엔진은 Dark Reader 4.9.133입니다. 별도 Dark Reader 확장은 필요하지 않습니다. 같은 사이트에서 여러 색상 변환 확장을 동시에 사용하면 결과가 겹칠 수 있습니다.

## 구현된 기능

| 기능 | 동작 |
|---|---|
| 자동 / 원본 / 강제 다크 | 호스트별 저장, 원본 다크·판단 불가 화면은 자동 모드에서 보존 |
| 빠른 전환 | 직접 조작은 일반 DOM 검사 대기를 건너뛰고 최신 선택으로 수렴 |
| 밝기 슬라이더 | 70~120, 1단위·숫자 입력. 현재 문서 미리보기 → 적용 또는 취소 |
| 사용자 프리셋 | 최대 20개, 생성·수정·복제·삭제. 삭제 시 참조 화면의 밝기 유지 |
| 페이지·경로 예외 | 정확한 origin과 경로, 하위 경로. query/hash 제외 |
| 현재 문서 원본 보기 | 영구 설정을 바꾸지 않고 일시 복구. 팝업에서 다시 해제 가능 |
| 전체 일시 중지 | 허용 사이트 전체에 적용. worker 종료 동안 유지, 브라우저 재시작·확장 갱신 시 해제 |
| 설정 백업 | JSON 내보내기·병합/교체·미리보기·직전 가져오기 취소 |
| 진단 | 판정 이유·검사 횟수·측정 시간. 필요할 때 로컬 파일로 저장 |
| 작은 팝업 | 280px, 흑백청·직각. 상세 이유와 경로 설정은 ‘자세히’ |
| 동적 페이지 최적화 | 일반 본문 추가로 불필요한 원본 재검사·엔진 재시작 방지 |
| 이미지 보존 | 사진·영상 이미지 분석 제외, 그라데이션 배경 변환 |

사이트 자체 다크에는 슬라이더를 조절해도 추가 변환하지 않습니다. 100%는 모니터 광량이 아닌 변환 기준값입니다. 내장 표준(100)·부드럽게(95)는 편집·삭제하지 않습니다. 단축키는 V4에 포함하지 않았습니다.

## 설치: 빌드 완료본

[GitHub Releases](https://github.com/guseoh/dark/releases)에 게시된 버전에서 **dark-버전-chrome.zip**을 받습니다. 이 파일은 빌드 완료본으로 Node/npm이 필요하지 않습니다. GitHub의 자동 Source code ZIP은 소스 묶음이므로 구분하세요. CI는 버전 태그에서 초안 Release를 만들며, 태그·검증·게시 전에는 다운로드가 제공되지 않을 수 있습니다.

1. ZIP을 `C:\Users\guseo\Apps\Dark` 같은 고정 폴더에 압축 해제합니다.
2. Chrome에서 `chrome://extensions` → 개발자 모드를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**에서 **manifest.json이 있는 폴더**를 선택합니다.
4. 사용할 사이트를 열고 Dark 팝업의 **이 사이트에서 사용**으로 권한을 허용합니다.

ZIP 루트에 manifest.json이 있고 중간 dist 폴더는 없습니다. ZIP은 새 PC나 소스 빌드를 하지 않는 사용자를 위한 배포물입니다. 기존 로컬 `dist`를 사용 중이면 ZIP을 다시 받을 필요가 없습니다. ZIP 자체가 자동 설치·업데이트를 제공하지는 않습니다.

### 업데이트

설정 백업 → 기존 배포 파일 별도 보관 → 같은 설치 경로의 배포 파일을 새 버전으로 교체 → 확장 새로고침 → 기존 페이지 새로고침 순서입니다. 확장 제거·재설치는 일반 업데이트 방법이 아닙니다. 설치 경로·채널을 바꾸면 ID·설정 유지 여부를 별도로 확인하세요.

V4의 schemaVersion 3은 기존 standard/soft/null 형식을 호환 읽기합니다. V4 전용 규칙·프리셋이 있는 상태에서 V3로 자동 downgrade하지 않습니다. 구버전 복구에는 해당 패키지와 그 버전의 설정 백업을 함께 보관하세요.

## 개발자용 소스 빌드

Node.js 22 이상과 npm이 필요합니다. lockfile을 사용하는 CI는 Node 22.17.1로 고정합니다.

```powershell
git clone https://github.com/guseoh/dark.git
Set-Location dark
npm ci
npm run build
```

Chrome에서 생성된 `dist` 폴더를 로드합니다. 이미 clone한 저장소는 재사용합니다. dist와 release는 Git에 올리지 않습니다. 일반 빌드는 저장된 PNG를 복사하므로 브라우저 설치 없이 가능합니다.

```powershell
npm run typecheck
npm run build
npm test
npx playwright install chromium
npm run test:browser
node tests/acceptance.mjs
npm run test:v4
npm run test:v3:worker
node tests/popup-size.mjs
npm run package
node tests/package.mjs
```

`npm run test:v3`는 변경된 UI에 맞춘 V4 인수 검사의 호환 진입점입니다. `npm run test:performance`는 별도의 60초 실측이며 기본 회귀와 구분합니다. 아이콘 재생성은 `npm run icons`를 사용합니다.

## 사용 범위와 저장

팝업의 전체 ON/OFF는 세션 제어입니다. 사이트 모드는 기본적으로 호스트에 저장하며 ‘자세히’에서 정확한 페이지 또는 하위 경로를 선택할 수 있습니다. 우선순위는 권한/지원 여부 → 전체 중지 → 현재 문서 원본 보기 → 정확한 경로 → 가장 긴 하위 경로 → 호스트 → 자동입니다.

밝기 미리보기는 현재 탭만 바꾸고 팝업을 닫으면 저장된 값으로 돌아갑니다. ‘적용’ 후에는 선택 범위의 다른 문서에도 반영합니다. 원본 다크·원본 유지·중지 상태에서는 저장만 하고 화면을 다시 변환하지 않습니다. ‘잠시 원본 보기’는 같은 문서의 SPA 이동 동안 유지하고 새로고침·문서 이동·브라우저 재시작에서 해제합니다.

프리셋 전체 관리와 사이트·경로 목록은 설정 화면에 있습니다. 사이트 초기화는 경로 예외도 지우지만 권한은 회수하지 않습니다. 공유 프리셋 수정 전에는 영향을 받는 참조 개수를 확인할 수 있습니다.

백업에는 저장한 도메인과 경로가 포함됩니다. 웹페이지 본문·권한·세션 중지는 제외합니다. 병합은 기존 값 유지가 기본이며 교체 전 추가·변경·삭제 항목 수를 확인합니다. 가져오기 이후 다른 설정을 바꾸면 직전 가져오기 취소 대신 백업 파일로 복구해야 합니다.

## 검증과 한계

[V4 구현·검증 기록](docs/v4-implementation-status.md) · [V4 인수 결과](docs/v4-results.json) · [성능 실측](docs/v4-performance.json) · [V3 기준값](docs/v3-baseline-performance.json) · [MV3 회귀](docs/browser-results.json) · [추가 인수](docs/acceptance-results.json)

자동 검증은 격리 Chromium과 로컬 fixture를 사용합니다. 실제 권한 승인·거부·취소·재허용 UI, 로그인된 개인 Chrome ChatGPT 테마 전환 전체 흐름, 배율별 최종 아이콘 시인성은 수동 확인 항목입니다. 실제 action 팝업 크기는 별도 검사합니다. 배포 ZIP은 의존성 없는 폴더로 풀어 격리 Chromium에서 로드합니다. Node가 설치되지 않은 별도 Windows PC 실사용과 동일하다고 주장하지 않습니다.

혼합 배경·이미지·필터·짧은 문서는 판단 불가일 수 있습니다. 내부 브라우저 페이지·PDF·iframe 내부·closed Shadow DOM은 지원 범위 밖입니다. 스타일시트 프록시는 비활성화되어 일부 CSS-in-JS나 외부 리소스를 완전히 처리하지 못할 수 있습니다. 원본 재검사에서 잠깐 원본이 보일 수 있습니다. 잘못 표시되면 원본 유지 → 페이지 새로고침 → 다른 색상 확장 중복 확인 → 다시 검사 순서로 확인하세요.

## 권한과 개인정보

- 필수 API: storage, scripting, activeTab. HTTP/HTTPS는 사용자가 허용한 사이트의 선택 권한입니다.
- 페이지 DOM·색상은 로컬에서 읽습니다. 본문·대화·스크린샷·방문 기록을 분석 서버로 전송하지 않습니다.
- 엔진의 일반 외부 CSS/이미지 리소스 요청은 발생할 수 있습니다. 원격 JavaScript를 내려받아 실행하지 않습니다.
- 진단 파일은 기본적으로 호스트·경로·본문·입력값·리소스 URL을 제외합니다. 상세 기록은 사용자가 켠 동안 최근 50건으로 제한합니다.

## 라이선스

색상 변환 엔진 [Dark Reader](https://github.com/darkreader/darkreader) **4.9.133**을 사용합니다.

- 라이선스: **MIT License**
- 저작권: **Copyright (c) 2026 Dark Reader Ltd.**
- 원문: [licenses/darkreader-MIT.txt](licenses/darkreader-MIT.txt)
- 제3자 고지: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

빌드 완료본과 ZIP에도 원문·고지를 포함하며 복사·배포할 때 보존해야 합니다. 이 MIT 고지는 Dark Reader 엔진에 적용되며 직접 작성한 Dark 코드 전체를 MIT로 지정한 것은 아닙니다. Dark는 Dark Reader의 공식 배포물이 아닌 독립 프로젝트입니다.

## 개발 정책과 다음 단계

작업 브랜치는 dev만 사용합니다. 버전 태그의 Draft release workflow는 main 이력을 확인하고 검증·패키징 후 초안만 생성합니다. 스토어 게시와 자동 업데이트는 별도 운영 단계입니다.

[V4 설계안](docs/v4-prd-design.md) · [V3 설계](docs/v3-prd-design.md) · [아이콘 규격](docs/v3-icon-spec.md)

예약·OS 연동·동기화·대비/색온도 조절·영역별 보정은 후속 후보입니다.

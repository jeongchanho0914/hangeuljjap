# 문서 메모 연결 안내 (시제품)

`public/rhwp/memo-service.mjs`는 엔진의 메모 목록·추가·수정·삭제를 사용하며 원문이나 사용자 입력을 HTML로 해석하지 않는다. `memo-ui.mjs`는 메모 패널을 만들고, 기존 메모가 있는 문서를 열 때 자동으로 목록을 표시한다. `memo-ui.css`는 기존 편집기와 같은 색상의 패널 스타일이다. 메인 번들의 `insert:comment` 명령과 편집기 초기화 경로에 연결했다. 운영 배포와 브라우저 실조작 검증은 별도로 확인해야 한다.

## 편집기 연결 계약

- 편집기 페이지에 `/rhwp/memo-ui.css`를 추가하고 모듈을 import한다. 앱 초기화 후 싱글턴 UI를 만든다.
- `eventBus`는 실제 편집기의 `X`; `getDocument`는 `() => Y.borrowDocumentHandle()`; `getGeneration`은 `() => Y.documentGeneration`을 사용한다. 문서 교체·수정·되돌리기 때 실제 `document-swapped`, `document-mutated`, `document-changed` 이벤트가 발행되는지 확인한다.
- `getSelection`은 현재 입력 핸들러 `Q`의 `getSelection()`이 있으면 그것을 사용하고, 없으면 `Q.getCursorPosition()`을 start/end로 사용한다. `Q.isInSeparateCaretSpace()` 및 개체/셀 묶음 선택인 경우를 명시적으로 거부한다. 머리말·각주·중첩 표·여러 문단/셀에 걸친 메모는 아직 지원하지 않는다.
- `runSnapshot(label, operation)`은 `Q.executeOperation({kind:'snapshot', operationType:label, operation:...})`의 동기 호출로 연결한다. 내부 operation에서 현재 raw document와 generation이 여전히 일치하는지 확인한 뒤 `operation()`을 실행하고 `Q.getCursorPosition()`을 반환한다. 편집 모드 거절 등으로 operation이 호출되지 않을 때 오류를 알려야 한다. 삽입/편집/삭제는 모두 이 경로를 이용한다.
- `insert:comment` 명령은 `kj(...)`의 비활성 placeholder를 `canExecute`와 `execute`가 있는 명령으로 교체하고, `execute`에서 `memoUI.openNew()`를 호출한다. 이때 메뉴 표시와 편집 가능한 상황의 제약을 함께 확인한다.
- 현재 실제 편집기는 SVG에 메모 내용을 그리지 않는다. 이 UI는 문서 내 모든 메모의 목록과 위치, 내용, 수정/삭제를 제공하며 기존 문서 열기에서도 표시하지만 본문 메모 표시선/해당 위치로 이동/인쇄 메모 영역은 구현하지 않는다.

UI는 생성한 DOM에 `textContent`와 입력 `value`만 사용한다. 패널을 열 때 문서 객체·generation·문서 변경 이벤트를 기록하고 다른 편집이나 문서 교체 후에는 저장을 거부하므로, 오래된 위치에 메모를 삽입하지 않는다. 표준 스냅샷을 사용하여 메모 ID와 작성 시간까지 실행 취소/재실행 때 복구한다. 브라우저 실화면 검증 전에는 운영 연결을 완료로 간주하지 않는다.

검증: `HWP_TEST_FIXTURE='<HWP 파일>' node --test tests/memo-service.test.mjs tests/memo-ui.test.mjs`. HWP/HWPX 저장·재열기, 본문/표 셀 삽입, 메모 편집·삭제와 스냅샷 취소/재실행, 문서 교체·변경 감지, HTML 문자열의 텍스트 표시를 검사한다. DOM 시험은 브라우저 대체물이 아닌 제한된 테스트용 객체를 사용한다.

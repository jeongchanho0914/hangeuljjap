# 계정별 웹 문서 API 후보 (미연결)

이 코드는 아직 사이트의 Worker·로그인·브라우저 UI·R2에 연결되지 않았습니다. 실제 사용 중인 웹 사이트나 MCP에 기능이 생긴 것은 아닙니다. 현재 서버 테스트는 모의 저장소를 사용합니다.

## 보안 경계

`handleWebDocuments(request, context)`의 `context.identity`는 **검증된 서버 측 인증 경계에서 유도한 ID**여야 합니다. 요청 본문, 쿼리, 브라우저가 직접 지정한 쿠키나 헤더의 ID를 그대로 전달하면 안 됩니다. Sites 경계에서 인증 헤더가 위조·전달되지 않는지, 브라우저와 외부 MCP가 같은 Site 범위의 계정 ID를 받는지 실제 운영 환경에서 확인하기 전에는 이 라우트를 활성화하지 마세요. 익명 사용자는 웹 편집기만 이용할 수 있고 계정 API는 401입니다.

`context.origin`은 서버 설정에서 지정한 `https://` 공개 사이트 origin만 사용합니다. 요청이 제출한 Host나 Origin으로 조합하지 마세요. `context.csrfSecret`은 32~512자의 충분히 무작위인 서버 비밀값이어야 합니다. 소스, Git, 클라이언트 JS, URL, 로그에 넣지 않고 운영 환경의 비밀 설정으로 주입합니다. 인증된 동일 출처의 account 응답에서 받은 HMAC 토큰은 해당 계정에만 30분 유효하며, POST는 정확한 Origin과 토큰을 동시에 요구합니다. 사이트가 허용한 브라우저·프록시 환경에서 Origin, Fetch Metadata와 로그인 정책을 검증하세요.

인증 ID의 SHA-256을 `accountTag`로 사용합니다. 저장소 접두사는 MCP와 동일하게 `users/{accountTag}/documents/{UUID}`이며, 클라이언트의 태그는 계정 변경을 감지하는 비교값이지 권한 근거가 아닙니다. 목록/읽기/사본 생성은 매 요청에서 서버 인증 ID로 태그를 다시 계산하고 `X-Expected-Account`와 일치할 때만 동작합니다. 오류에는 인증 정보나 문서 본문을 싣지 않으며, 모든 응답은 `Cache-Control: no-store, private`입니다. CORS 허용 헤더도 제공하지 않습니다.

## HTTP 계약

모든 경로는 동일 출처입니다. 필요할 때만 로그인하고, 자격 증명은 브라우저의 정상 인증 세션을 사용합니다.

| 요청 | 동작 |
| --- | --- |
| `GET /api/documents/account` | `{authenticated:true,accountTag,csrfToken,csrfExpiresAt}` 반환. 로그인 없으면 401. `csrfExpiresAt`은 Unix 초. |
| `GET /api/documents?cursor=...` | `X-Expected-Account` 필요. `{accountTag,documents,nextCursor}` 반환. |
| `GET /api/documents/{UUID}` | 태그 필요. `{accountTag,documentId,name,data_base64}` 반환. 다른 계정 문서는 404. |
| `POST /api/documents/copies` | 태그, `X-CSRF-Token`, 정확한 `Origin`, `application/json` 필요. `{name,data_base64}`로 전송하며 새 UUID만 생성. 성공 시 201과 `{accountTag,documentId,name,bytes}` 반환. |

브라우저 어댑터는 account의 토큰을 메모리에만 보관해 사본 생성 요청의 `X-CSRF-Token`에 넣고, read 결과의 `data_base64`를 바이트로 변환해 `mcp/client/account-documents.mjs`에 전달해야 합니다. 계정 확인을 다시 하면 최신 CSRF 토큰으로 갱신합니다. 문서와 토큰을 브라우저 로컬 저장소에 넣거나 외부 사이트에 전송하지 마세요.

입력 파일은 4 MiB 이하 HWP/HWPX이며 확장자와 바이너리 시그니처 및 엔진 파싱을 확인합니다. HWPX는 ZIP 구조와 실제 압축 해제량을 검사합니다(항목당 16 MiB, 합계 32 MiB, 최대 512개). 압축 크기를 거짓으로 기재하거나 CRC가 다른 항목, 중복·경로 이탈, 암호화, ZIP64, 데이터 디스크립터를 사용하는 파일은 거부합니다. 이 보수적인 정책은 일부 정상 HWPX도 거부할 수 있습니다. 호환성을 늘리기 전에는 관련 형식을 안전하게 처리하고 테스트해야 합니다.

이 검사는 안전한 파서 샌드박스가 아닙니다. HWP의 OLE 내부 압축, XML 처리, CPU 사용량, 엔진 자체 메모리 사용량은 별도 제한이 필요합니다. 사용자별 총량·호출률 제한, 삭제·보관 기간, 복구, 재시도 중복 방지, 다운로드 스트리밍도 구현되지 않았습니다. 이 보호와 개인정보 처리·운영 정책, 실제 Sites/OAuth 인증·R2 경계 시험을 마친 다음에만 실서비스에 연결해야 합니다. 이 API는 새 파일만 만들고 기존 파일을 덮어쓰지 않습니다.

## 테스트

```sh
node --test mcp/web/documents.test.mjs mcp/web/zip-safety.test.mjs
HWP_TEST_FIXTURE='/절대경로/테스트.hwp' node --test mcp/web/documents-integration.test.mjs
```

첫 테스트는 모의 엔진·저장소로 계정 분리, CSRF, 사본 생성 등을 검사합니다. 통합 테스트는 로컬 WASM 엔진과 지정한 실제 HWP 및 엔진이 생성한 HWPX로 웹 업로드 → MCP 다운로드, MCP 업로드 → 웹 다운로드, 다른 계정 차단을 검사합니다. 파일 내용은 테스트 출력에 표시하지 않습니다. 둘 다 Sites의 신뢰된 인증 경계, 실제 R2, 브라우저 세션 또는 타 AI 클라이언트 OAuth를 입증하지 않습니다.

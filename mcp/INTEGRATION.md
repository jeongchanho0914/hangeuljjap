# 계정별 HWP MCP — 통합 가이드 (아직 운영 미연결)

`remote.mjs`는 신뢰할 수 있는 인증 경계가 전달한 `oai-authenticated-user-id`에 따라 문서 키를 분리하는 Worker용 MCP 시제품입니다. 현재 Site의 인증 경계가 이 조건을 만족하는지는 검증되지 않았습니다. 정적 사이트만으로는 `/mcp` POST 처리가 안 되므로 **동일 Site를 서버형 Worker로 전환**해야 합니다. 새 Site를 만들지 마세요. 배포와 접근 권한 결정은 사이트 소유 흐름에서 수행합니다.

## 통합 전 확인 사항

- 공개 사이트에서 이 헤더를 외부 요청자가 위조할 수 없고 Sites의 인증 프록시가 덮어쓰거나 제거한다는 것을 실제 배포 환경에서 반드시 검증해야 합니다. 클라이언트가 직접 정할 수 있는 헤더를 신뢰하면 다른 사용자 문서에 접근할 수 있습니다. 코드의 로컬 격리 시험은 **인증 게이트의 안전성을 증명하지 않습니다**.
- 문서 저장용 MCP와 브라우저 API는 모두 서버측 `authorizeUser` 콜백이 명시적으로 `true`를 반환하는 계정만 허용합니다. 누락, 오류, 다른 반환값은 거부됩니다. 동일한 소유자 관리 승인 저장소를 두 경로에 연결하고, 콜백에 전달하는 사용자 ID 자체는 검증된 인증 경계에서 얻어야 합니다. 승인 저장소나 Origin 검사는 인증을 대신하지 않습니다.
- MCP 요청에 `Origin`이 있으면 서버 설정의 정확한 허용 목록과 일치해야 합니다. 일반 MCP 클라이언트처럼 `Origin`이 없으면 이 검사만 통과하지만 인증과 승인은 여전히 필요합니다. 허용 목록은 요청 헤더에서 만들지 마세요.
- 선택적으로 `approval.mjs`의 D1 조회를 쓸 수 있습니다. `document_access_approvals(user_id TEXT PRIMARY KEY, approved INTEGER NOT NULL CHECK (approved IN (0,1)))` 테이블은 별도 마이그레이션으로 만들고, 검증된 소유자만 승인·철회할 수 있는 관리 기능이 필요합니다. 이 시제품은 관리 기능을 제공하지 않습니다.
- Sites의 기존 소유자·공개 범위를 보존합니다. 공개 열람과 MCP 문서 쓰기는 별개이며, 인증된 사용자 ID가 없으면 문서 도구는 401입니다. 원격 저장은 접속한 사용자 개인 계정이 식별되어야 합니다.
- R2 버킷을 전용 `DOCUMENTS` 바인딩으로 설정하고, 클라이언트에서 버킷을 직접 접근 가능하게 설정하지 않습니다. 사용자의 Site별 ID를 SHA-256 해시한 접두사 밑에 UUID 파일을 저장합니다. 키 목록/열기/수정은 호출자의 접두사 안에서만 처리합니다.
- 버킷에는 사용자의 실제 문서가 남습니다. 운영 전에 계정 탈퇴·문서 삭제, 백업·보관 기간, 용량 제한, 사용자의 동의와 공유 정책을 별도로 설계해야 합니다. 이 구현은 아직 사용자별 총량 제한/삭제/공유/동시 편집을 제공하지 않습니다.
- 현재 브라우저 편집기는 로컬 파일을 직접 열고 다운로드합니다. MCP의 R2 문서와 자동 동기화되지 않습니다. 사용자별 로그인, 업로드·목록·열기·저장 API와 편집기 연동을 따로 만들어야 같은 파일을 AI와 웹에서 열 수 있습니다. 변경 충돌을 막도록 R2 ETag 조건부 저장을 구현해야 합니다.
- `read_rendered_pages`는 여러 구역에서도 쪽에 표시된 텍스트 조각을 참고용으로 반환합니다. 한 번에 최대 3쪽, 전체 20,000 UTF-16 코드 단위와 2,000개 조각으로 제한합니다. 화면에 반복되는 머리말, 텍스트 분할, 읽기 순서와 숨김 객체 누락 때문에 결과는 전체 원본이나 정확한 구조가 아니며 문서 수정 검증에 사용할 수 없습니다. 엔진이 렌더링 JSON을 생성한 이후 크기를 검사하므로, 이 제한은 WASM의 메모리·CPU 사용량 자체를 제한하지 않습니다.
- 보안상 MCP의 편집 기능은 정확히 한 번만 발견되는 문자열만 바꿔 새 UUID 사본을 생성합니다. 원본을 덮어쓰지 않고, 엔진의 내용 손실 보고서에 항목이 있거나 텍스트 재검증이 실패하면 저장을 중단합니다. 글꼴·표·레이아웃의 완전한 시각적 동일성은 보장하지 않습니다. 최대 파일 크기는 4 MiB입니다.

## 텍스트 추출과 수정의 제한

- `getTextFileUnicode()`는 문서 전체를 완전하게 읽는 기능이 아닙니다. 단일 구역에서 표 셀 텍스트는 간단한 시험 사례에서 나왔지만, **각주와 머리말의 텍스트는 실제로 누락**됐습니다. 꼬리말, 글상자 및 다른 개체의 텍스트도 빠질 수 있으므로 `read_document`는 항상 `text_completeness: partial`과 경고를 반환합니다. 출력이나 검색 결과만으로 문서에 특정 내용이 없다고 단정하면 안 됩니다.
- 두 번째 구역의 표 텍스트가 누락되는 재현 사례가 있어 구역이 둘 이상이거나 구역 수를 확인하지 못한 문서는 텍스트 읽기와 사본 수정을 차단합니다. 원본 다운로드는 가능합니다. 이는 엔진을 고친 것이 아니라 안전을 위한 임시 제한입니다.
- 사본 수정 전후 및 저장 후 텍스트 비교는 추출된 텍스트에 한정됩니다. 누락된 각주·머리말·개체 내용이나 서식의 무결성은 이 비교로 보장할 수 없습니다. 사본을 실제 편집기로 전체 검토해야 하며, 원본은 항상 보존됩니다. 복잡한 문서에 대한 완전한 편집 보장은 아직 제공하지 않습니다.

## 검증된 시제품

별도 `work/hwp-worker-proto`에서 Sites Vinext starter를 만들고, 기존 사이트의 `dist/index.html`을 `public/editor.html`로, `dist/assets`와 `dist/rhwp`를 각각 `public/assets`, `public/rhwp`로 복사했습니다. `app/page.tsx`에서는 `redirect('/editor.html')`을 사용했습니다. 프로젝트 ID는 기존 Site ID를 사용했으며 실제 배포·기존 manifest 변경은 하지 않았습니다.

시제품 hosting manifest 형식:

```json
{"project_id":"<기존 Site ID>","d1":null,"r2":"DOCUMENTS","capabilities":["mcp"]}
```

Starter의 `worker/index.ts`에서 Sites의 기존 핸들러와 connector context를 유지하면서, `/mcp`만 `handleMcp`로 분기합니다. `mcp/worker-entry.example.ts` 참고. 엔진은 rhwp의 wasm-bindgen JS와 **미리 컴파일된 WASM 모듈 import**로 사용합니다. 현재 클라이언트용 WASM 분할 파일 2개를 결합해 서버 빌드 전용 `engine/rhwp_bg.wasm`으로 만들고 원본 `public/rhwp/rhwp.js`를 `engine/rhwp.mjs`로 복사했습니다. Cloudflare Worker는 요청 중 받은 WASM 바이트를 컴파일하는 방식이 아니라 빌드된 WASM 모듈을 import해야 합니다.

사이트의 64 MiB 정적 런타임 자산은 Worker에 문자열로 삽입하지 말고 starter의 `public/`을 통해 `dist/client/` 자산으로 빌드합니다. `dist/server/wrangler.json`의 `assets.directory`가 `../client`인지 확인해야 합니다. 업스트림 빌드 자산의 license 파일을 보존합니다.

검증 명령 (시제품 디렉터리):

```sh
PATH="<node-bin>:$PATH" ./node_modules/.bin/vite build
PATH="<node-bin>:$PATH" node ./node_modules/wrangler/bin/wrangler.js deploy --dry-run --config dist/server/wrangler.json --outdir /tmp/hwp-worker-dry-run
PATH="<node-bin>:$PATH" node ./node_modules/wrangler/bin/wrangler.js dev --config dist/server/wrangler.json --local --ip 127.0.0.1 --port 8788 --inspector-port 0
```

2026-11-11 로컬 dry-run: Worker 업로드 27,042.79 KiB(압축 10,132.48 KiB), 정적 자산 105개. Cloudflare의 현재 문서상 Worker 크기 제한은 **비압축 64 MiB**이며 압축 제한은 폐지됐습니다. 다만 Sites 별도 배포 제한, Worker 시작시간/메모리, R2 프로비저닝은 실제 배포 전까지 미확인입니다. 출처: https://developers.cloudflare.com/workers/platform/limits/

로컬 workerd에서 실제 HWP 파일로 익명 401, 동일 계정 업로드/본문 읽기, 다른 계정 읽기 거부, 변경 사본 생성 후 재읽기를 확인했습니다. 핵심 모듈의 테스트는 다음처럼 실행합니다(원본 테스트 파일은 수정되지 않음):

```sh
HWP_TEST_FIXTURE='/절대경로/테스트.hwp' node --test mcp/remote.test.mjs
```

테스트는 현재 지정한 금융 과제의 특정 문구를 사용하는 **통합 테스트**이므로 그 문구가 있는 비민감 테스트 사본이 필요합니다. 실제 Site의 R2 및 권한 프록시, 모바일 브라우저, 외부 MCP OAuth는 이 테스트의 범위가 아닙니다.

## 외부 AI 연결

Sites는 MCP 배포 시 연결 정보를 제공합니다. 운영 통합 후 `get_site(include_mcp_connection=true)`의 `mcp_url`, `oauth_resource`를 확인하고 해당 플랫폼의 MCP 기능을 사용합니다. Claude는 공개 인터넷에서 접근 가능한 원격 MCP URL과 일반적으로 OAuth를 사용하는 사용자별 커넥터를 지원합니다: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp

**Sites가 발급한 OAuth 연결을 Claude의 사용자별 인증 흐름에 사용할 수 있는지는 아직 검증되지 않았습니다.** 공유 API 키나 우회 토큰으로 여러 사용자를 같은 계정으로 취급하면 안 됩니다. 실제 서로 다른 두 계정과 Claude, ChatGPT/Codex에서 연결·토큰 철회·계정 격리·헤더 위조 방어를 확인하기 전에는 누구나 안전하게 연결할 수 있다고 안내하지 마세요.

# 계정별 문서 편집 연동 준비 (아직 서비스에 연결되지 않음)

`account-documents.mjs`는 나중에 검증된 문서 API와 현재 HWP 편집기를 연결하기 위한 독립 컨트롤러입니다. `http-documents.mjs`는 후보 웹 API의 동일 출처 HTTP 어댑터입니다. 이 코드들은 편집기 UI나 운영 서버·로그인·저장소·MCP에 **아직 연결되지 않았습니다**. 모듈을 import만 해서는 파일이 업로드되지 않습니다.

## 서버가 먼저 보장해야 하는 조건

- 사이트 열람은 익명으로 허용할 수 있지만, 개인 문서 API의 모든 요청은 서버가 인증된 사용자를 확인하고 그 사용자의 문서만 다뤄야 합니다. 브라우저가 보내는 사용자 ID나 `accountTag`를 권한 부여의 근거로 삼으면 안 됩니다.
- `accountTag`는 인증된 현재 계정에서 **서버가 유도한** 64자리 소문자 16진수 식별값입니다. 계정 전환 실수를 막기 위한 비교값일 뿐 비밀번호나 권한 토큰이 아닙니다. 서버는 요청의 `expectedAccountTag`와 현재 인증된 계정에서 다시 계산한 값을 모든 읽기·쓰기 요청에서 비교해야 합니다. 일치하지 않으면 요청을 실행하지 않고 거부합니다. 클라이언트 재확인만으로는 요청 중 계정이 바뀌는 경쟁 상태를 막을 수 없습니다.
- 쓰기 요청은 같은 출처 확인과 CSRF 방어, 파일 크기·형식·문서 소유권 검증을 서버에서 수행해야 합니다. 문서 응답은 `Cache-Control: no-store`, 제한된 CORS를 사용하고 로그인 없는 요청은 401로 거부해야 합니다. 클라이언트가 임의의 저장 경로·소유자를 지정해서는 안 됩니다.
- Sites가 전달하는 인증 헤더의 위조 차단 및 브라우저와 MCP가 같은 사용자 ID를 받는지는 실제 운영 환경에서 검증 전입니다. **이 검증 전에는 문서 저장을 켜지 마세요.** Claude 등 외부 AI의 인증 연결도 별도 검증이 필요합니다.
- 새 사본 저장만 제공하며, 기존 문서 덮어쓰기·자동 저장·공유·삭제는 지원하지 않습니다. 나중에 덮어쓰기를 추가한다면 서버가 ETag/If-Match로 동시 변경을 검증해야 합니다.
- 계정이 바뀌는 도중 저장 완료 응답을 확인하지 못하면 `SAVE_OUTCOME_UNKNOWN`이 발생합니다. UI는 자동 재시도하지 말고 **원래 계정의 목록에서 저장 여부를 먼저 확인**하도록 안내해야 합니다. 저장 후 기존 문서는 그대로 보존됩니다.
- 편집기 자체의 미저장 변경 확인은 유지됩니다. 문서 로드가 진행 중일 때 계정이 바뀌면 컨트롤러는 연결을 끊고 성공을 보고하지 않지만, 이미 화면에 반영된 편집기 내용을 강제로 지우지 않습니다. 공용 기기에서의 화면 잠금·정리는 별도 UI 정책이 필요합니다.

## 어댑터 계약

컨트롤러에 주입하는 `api`는 다음 메서드를 갖습니다. 별도 후보 서버 코드는 있지만 운영 HTTP 엔드포인트는 아직 존재하지 않습니다.

- `account({signal})` → `{authenticated: true, accountTag}`. 인증 실패는 거부하거나 `{authenticated:false}` 반환.
- `list({expectedAccountTag,cursor,signal})` → `{accountTag,documents:[{documentId,name}],nextCursor}`.
- `read({expectedAccountTag,documentId,signal})` → `{accountTag,documentId,name,bytes}`. `bytes`는 `ArrayBuffer` 또는 `Uint8Array`.
- `createCopy({expectedAccountTag,name,bytes,signal})` → `{accountTag,documentId,name}`. 새로운 UUID 문서만 생성하고 원본은 수정하지 않음.

모든 메서드는 서버가 실제 계정 소유권과 `expectedAccountTag`를 먼저 확인해야 하며, 응답의 `accountTag` 역시 서버 계산값이어야 합니다. 클라이언트 측의 `expectedAccountTag`나 `documentId`는 사용자 입력으로 취급합니다. 파일명은 HTML로 해석하지 말고 `textContent`로 표시합니다. 문서는 4MiB 이하 HWP/HWPX만 허용합니다. 요청 실패, 로그인 만료, 계정 전환, 동시 작업은 호출자에게 오류로 알려줍니다. 네트워크 어댑터는 서버 오류에 문서 내용이나 자격 증명을 포함하지 말고 UI에도 원시 오류를 표시하지 않아야 합니다.

```js
import {createAccountDocuments} from './account-documents.mjs';
import {createHttpDocuments} from './http-documents.mjs';
// 검증된 동일 출처 서버가 준비된 후에만 사용한다.
const api = createHttpDocuments({origin: location.origin});
const documents = createAccountDocuments({api, editor});
await documents.connect();
const {documents: items} = await documents.list();
await documents.open(items[0].documentId);
await documents.saveCopy('수정본.hwp');
```

어댑터는 CSRF 토큰을 메모리에만 보관하며, `same-origin` 자격 증명과 고정된 HTTPS 출처를 사용하고 리다이렉트는 거부합니다. 저장 요청의 응답이 끊기거나 서버 오류가 발생하면 서버에 이미 사본이 만들어졌을 수 있으므로 자동 재시도하지 않고 `SAVE_OUTCOME_UNKNOWN`으로 보고합니다. 연결을 실제로 사용하기 전에 편집기 SDK 및 UI, 실제 인증 프록시와 저장소를 붙이고 동일 계정 확인 및 격리 검증을 완료해야 합니다.

테스트: `node --test mcp/client/*.test.mjs`. `HWP_TEST_FIXTURE`를 지정하면 실제 HWP도 서버 API와 MCP 핸들러로 왕복합니다. 테스트는 가상 HTTP 전송과 모의 저장소·인증을 사용하므로 실제 OAuth·R2·인증 프록시·다중 사용자 격리나 편집기의 시각적 서식 보존을 증명하지 않습니다.

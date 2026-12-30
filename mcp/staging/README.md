# 읽기 전용 MCP 인증 경계 확인용 staging

이 디렉터리는 **운영 미연결**이며, 정적 편집기를 유지한 채 Sites Worker 형태를 별도 디렉터리에 준비하는 도구입니다. 문서 MCP 본체(`../remote.mjs`)를 불러오지 않고, R2를 바인딩하지 않으며, 문서 읽기/쓰기 도구도 제공하지 않습니다. source `.openai/hosting.json`을 수정하지 않습니다.

## 별도 빌드 준비

1. 현재 편집기 `node_modules/@rhwp/editor`가 설치되어 있어야 한다. 스크립트는 편집기 소스, MIT SDK, 런타임 자산을 복사하며 `dist/`는 복사하지 않는다. 준비 후 원본 소스가 변경되면 별도 stage를 새로 만들어야 한다.
2. 다음 명령에서 target은 기존 파일이 없는 **source 밖의 빈 디렉터리**여야 한다.

```sh
node mcp/staging/prepare.mjs /tmp/hwp-auth-stage \
  /absolute/path/to/sites/scripts/project-setup.mjs
```

3. 생성된 stage에서 Sites 설치 helper와 `npm run build`를 실행한다. 빌드는 편집기 소스를 `public/editor.html`로 만든 다음 Worker와 정적 자산을 함께 빌드한다. 이는 운영 배포가 아니다. `editor-src`, `public/rhwp`, `worker`, `mcp` 등은 Git으로 추적하고 `node_modules`, `dist`, 생성된 `public/editor.html`과 `public/assets`는 추적하지 않는다.
4. build 결과 `.openai/hosting.json`의 `r2`가 `null`, `dist/server/wrangler.json`의 `r2_buckets`가 `[]`, `assets.directory`가 `../client`인지 점검한다. `dist/client/editor.html`, `dist/client/rhwp/` 및 `dist/server/index.js`가 있어야 한다.
5. `node --test mcp/staging/probe.test.mjs`로 probe가 기본 잠금이고 문서 도구를 노출하지 않는지 검증한다.

소스 기반 stage의 빌드 및 Sites `package-site.mjs`를 통한 로컬 패키징은 성공했다. 이전 빌드 기반 시제품의 로컬 workerd에서 정적 자산이 응답했고 MCP 도구는 `account_identity`만 노출됐다. 로컬에서 `oai-authenticated-user-id`를 직접 넣은 테스트는 **Sites의 인증 게이트 검증이 아니다**. 새 소스 기반 빌드의 실제 브라우저 시각·편집 동작은 아직 확인하지 않았고 프런트엔드 무회귀를 보장할 수 없다.

## 잠금과 인증 경계 확인

`account_identity`는 `HWP_PROBE_SECRET`이 서버 secret으로 설정되고 길이가 32~512자이며 요청 헤더 `x-hwp-probe-key`와 일치할 때만 동작합니다. 키가 없거나 틀리면, 또는 사용자 ID가 없으면 계정 지문을 반환하지 않습니다. 키는 소스·브라우저 번들·Git·대화에 저장하지 말고, 시험 종료 시 서버에서 삭제/회전합니다. 분실 방지용 공유 키가 아니라 운영자가 잠시 쓰는 **시험용 잠금**입니다.

실제 Sites 경계에서 다음을 검증하기 전에는 `../remote.mjs` 문서 도구를 운영 서비스에 연결하지 마세요.

- 미인증 요청에 임의의 `oai-authenticated-user-id`를 넣어도 Sites가 제거하거나 거부하는지.
- 인증된 A 계정에서 B의 ID로 헤더를 위조해도 A의 값으로 교체되거나 거부되는지. B의 ID를 직접 유추할 수 없도록 별도의 두 계정으로 검사.
- 각 계정이 인증한 MCP 클라이언트에서 각자 다른 Site-scoped ID를 받고 로그아웃/권한 철회가 반영되는지.
- 공개 사이트라도 문서 업로드·읽기·쓰기에는 실제 사용자 인증을 강제하고 데이터가 다른 계정에 노출되지 않는지.
- 에디터와 개인 문서 저장소를 연동하는 실제 API의 CSRF, ETag 조건부 저장, 동시 수정 충돌, 저장 실패 복구를 검증했는지.

Sites의 라이브 배포는 production입니다. 생성된 stage에도 기존 Site ID가 들어 있으므로, 명시적인 통합 계획 없이 이를 배포하면 기존 앱을 대체할 수 있습니다. 이 스크립트는 **배포하지 않습니다**. probe는 문서 서비스가 아니며 Claude/타 AI OAuth 상호운용도 아직 검증되지 않았습니다.

/**
 * Account-scoped editor integration, intentionally transport-agnostic.
 *
 * NOT an authentication or authorization boundary. The adapter MUST authenticate
 * each request server-side, enforce ownership and compare expectedAccountTag
 * against the server-derived account on every operation. See README.md.
 * This module does not store credentials, files, or the account tag persistently.
 */
const MAX_BYTES = 4 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class AccountDocumentError extends Error {
  constructor(code, message) { super(message); this.name = 'AccountDocumentError'; this.code = code; }
}
const error = (code, message) => new AccountDocumentError(code, message);
function validName(name) {
  if (typeof name !== 'string' || name.length < 1 || name.length > 128 || /[\u0000-\u001f/\\]/.test(name) || !/\.(hwp|hwpx)$/i.test(name))
    throw error('INVALID_NAME','한글 문서 파일 이름을 확인해 주세요.');
  return name;
}
function validId(id) { if (typeof id !== 'string' || !UUID.test(id)) throw error('INVALID_ID','문서 식별자를 확인해 주세요.'); return id.toLowerCase(); }
function bytesOf(value) {
  let data;
  if (value instanceof Uint8Array) data = value;
  else if (value instanceof ArrayBuffer) data = new Uint8Array(value);
  else throw error('INVALID_FILE','문서 데이터를 읽을 수 없어요.');
  if (!data.byteLength || data.byteLength > MAX_BYTES) throw error('INVALID_FILE','문서는 4MB 이하의 비어 있지 않은 파일이어야 해요.');
  return new Uint8Array(data);
}
function validTag(session) {
  if (!session || session.authenticated !== true || typeof session.accountTag !== 'string' || !/^[a-f0-9]{64}$/.test(session.accountTag))
    throw error('AUTH_REQUIRED','계정에 로그인한 뒤 내 문서를 이용해 주세요.');
  return session.accountTag;
}

/**
 * api contract (no implementation provided here):
 *  account({signal}) -> {authenticated:true,accountTag: 64-char lowercase hex}
 *  list({expectedAccountTag,cursor,signal}) -> {accountTag,documents,nextCursor}
 *  read({expectedAccountTag,documentId,signal}) -> {accountTag,documentId,name,bytes}
 *  createCopy({expectedAccountTag,name,bytes,signal}) -> {accountTag,documentId,name}
 * The expected tag is only a session-switch guard, NEVER an authorization claim.
 */
export function createAccountDocuments({api, editor}) {
  if (!api || !editor || ['account','list','read','createCopy'].some(key => typeof api[key] !== 'function') || typeof editor.loadFile !== 'function' || typeof editor.exportHwp !== 'function' || typeof editor.exportHwpx !== 'function')
    throw new TypeError('An authenticated API adapter and HWP editor are required.');
  let accountTag = null, current = null, generation = 0, pending = false;
  const clear = () => { accountTag = null; current = null; generation++; };
  function state() { return {connected: accountTag !== null, current: current ? {...current} : null, busy: pending}; }
  function validateBinding(tag, expected) {
    if (!accountTag || accountTag !== expected || tag !== expected) { clear(); throw error('ACCOUNT_CHANGED','계정이 변경되었어요. 다시 연결해 주세요.'); }
  }
  async function check(expected, signal) {
    let tag;
    try { tag = validTag(await api.account({signal})); }
    catch (e) { if (e?.name === 'AbortError') throw e; clear(); throw error('AUTH_REQUIRED','로그인이 만료되었어요. 다시 연결해 주세요.'); }
    validateBinding(tag, expected);
  }
  async function run(task) {
    if (pending) throw error('BUSY','다른 문서 작업이 진행 중이에요.');
    if (!accountTag) throw error('AUTH_REQUIRED','계정에 로그인한 뒤 내 문서를 이용해 주세요.');
    pending = true; const expected = accountTag, token = generation;
    try { return await task(expected, token); } finally { pending = false; }
  }
  function sameGeneration(token) { if (token !== generation) throw error('ACCOUNT_CHANGED','계정 연결이 바뀌었어요. 다시 시도해 주세요.'); }
  function mapApiFailure(e) {
    if (e?.code === 'ACCOUNT_CHANGED' || e?.code === 'AUTH_REQUIRED') {
      clear();
      throw error(e.code, e.code === 'ACCOUNT_CHANGED' ? '계정이 변경되었어요. 다시 연결해 주세요.' : '로그인이 만료되었어요. 다시 연결해 주세요.');
    }
    throw e;
  }
  return Object.freeze({
    state,
    async connect({signal} = {}) {
      if (pending) throw error('BUSY','다른 문서 작업이 진행 중이에요.');
      clear();
      const token = generation;
      const tag = validTag(await api.account({signal}));
      sameGeneration(token); accountTag = tag;
      return state();
    },
    disconnect() { clear(); },
    async list({cursor, signal} = {}) {
      if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 2048)) throw error('INVALID_CURSOR','목록 위치를 확인해 주세요.');
      return run(async (expected, token) => {
        await check(expected, signal); sameGeneration(token);
        let result;
        try { result = await api.list({expectedAccountTag:expected,cursor,signal}); } catch(e) { mapApiFailure(e); }
        sameGeneration(token); validateBinding(result?.accountTag, expected); await check(expected,signal); sameGeneration(token);
        if (!Array.isArray(result.documents)) throw error('INVALID_RESPONSE','문서 목록을 읽을 수 없어요.');
        return {documents:result.documents.map(item => ({documentId:validId(item.documentId),name:validName(item.name)})),nextCursor:result.nextCursor ?? null};
      });
    },
    async open(documentId, {signal} = {}) {
      const requested = validId(documentId);
      return run(async (expected, token) => {
        await check(expected,signal); sameGeneration(token);
        let result;
        try { result = await api.read({expectedAccountTag:expected,documentId:requested,signal}); } catch(e) { mapApiFailure(e); }
        sameGeneration(token); validateBinding(result?.accountTag,expected);
        if (validId(result.documentId) !== requested) throw error('INVALID_RESPONSE','요청한 문서가 아니에요.');
        const name = validName(result.name), bytes = bytesOf(result.bytes);
        await check(expected,signal); sameGeneration(token);
        // Keep the editor's own unsaved-work confirmation; never bypass it.
        const loaded = await editor.loadFile(bytes,name,{suppressDialogs:false});
        if (!loaded || !Number.isInteger(loaded.pageCount) || loaded.pageCount < 1) throw error('OPEN_CANCELLED','문서 열기가 취소되었거나 완료되지 않았어요.');
        sameGeneration(token); await check(expected,signal); sameGeneration(token);
        current = {documentId:requested,name}; return {...current,pageCount:loaded.pageCount};
      });
    },
    async saveCopy(name, {signal} = {}) {
      const safeName = validName(name);
      return run(async (expected, token) => {
        await check(expected,signal); sameGeneration(token);
        const bytes = bytesOf(await (/\.hwpx$/i.test(safeName) ? editor.exportHwpx() : editor.exportHwp()));
        sameGeneration(token); await check(expected,signal); sameGeneration(token);
        let result;
        try { result = await api.createCopy({expectedAccountTag:expected,name:safeName,bytes,signal}); }
        catch (e) {
          if (e?.outcomeUnknown) throw error('SAVE_OUTCOME_UNKNOWN','저장 결과를 확인할 수 없어요. 원래 계정의 문서 목록에서 저장 여부를 먼저 확인해 주세요.');
          mapApiFailure(e);
        }
        try { sameGeneration(token); validateBinding(result?.accountTag,expected); }
        catch { throw error('SAVE_OUTCOME_UNKNOWN','계정 연결이 바뀌어 저장 결과를 확인할 수 없어요. 기존 계정의 문서 목록을 확인해 주세요.'); }
        const documentId=validId(result.documentId), returnedName=validName(result.name);
        if (returnedName !== safeName || (current && documentId === current.documentId)) throw error('INVALID_RESPONSE','새 사본 저장 결과를 확인할 수 없어요.');
        // A change after the server commit must be reported as unknown outcome,
        // never as a successful save under the newly connected account.
        try { await check(expected,signal); sameGeneration(token); }
        catch { throw error('SAVE_OUTCOME_UNKNOWN','저장 후 계정 연결이 바뀌어 결과를 확인할 수 없어요. 기존 계정의 문서 목록을 확인해 주세요.'); }
        current = {documentId,name:returnedName}; return {...current};
      });
    },
  });
}

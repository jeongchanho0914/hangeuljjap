/** Same-origin transport for the document API candidate. Not wired to a Site. */
const MAX_FILE = 4 * 1024 * 1024;
const MAX_RESPONSE = 6 * 1024 * 1024;
const TAG = /^[a-f0-9]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class DocumentTransportError extends Error {
  constructor(code, {outcomeUnknown = false} = {}) {
    super('문서 서버와 통신하지 못했어요.');
    this.name = 'DocumentTransportError'; this.code = code; this.outcomeUnknown = outcomeUnknown;
  }
}
const fail = code => { throw new DocumentTransportError(code); };
function checkedTag(tag) { if (typeof tag !== 'string' || !TAG.test(tag)) fail('INVALID_ACCOUNT'); return tag; }
function checkedId(id) { if (typeof id !== 'string' || !UUID.test(id)) fail('INVALID_ID'); return id.toLowerCase(); }
function checkedName(name) {
  if (typeof name !== 'string' || name.length < 1 || name.length > 128 || /[\u0000-\u001f\u007f/\\]/.test(name) || !/\.(hwp|hwpx)$/i.test(name)) fail('INVALID_NAME');
  return name;
}
function encode(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_FILE) fail('INVALID_FILE');
  const parts = []; for (let i=0; i<bytes.length; i+=0x8000) parts.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));
  return btoa(parts.join(''));
}
function decode(value) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(MAX_FILE/3)*4 || value.length%4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) fail('INVALID_RESPONSE');
  const raw=atob(value); if (!raw.length || raw.length > MAX_FILE) fail('INVALID_RESPONSE');
  const bytes=new Uint8Array(raw.length); for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i); return bytes;
}
async function jsonBody(response) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '')) fail('INVALID_RESPONSE');
  const length=response.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length)>MAX_RESPONSE)) fail('INVALID_RESPONSE');
  if (!response.body) fail('INVALID_RESPONSE');
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true}); let text='', total=0;
  try {
    while(true) { const {done,value}=await reader.read(); if(done) break; total+=value.byteLength; if(total>MAX_RESPONSE){await reader.cancel();fail('INVALID_RESPONSE')} text+=decoder.decode(value,{stream:true}); }
    text+=decoder.decode(); const data=JSON.parse(text);
    if (!data || typeof data!=='object' || Array.isArray(data)) fail('INVALID_RESPONSE'); return data;
  } catch(error) { if(error instanceof DocumentTransportError) throw error; fail('INVALID_RESPONSE'); }
}

/** The server supplies identity; accountTag is solely a session-change guard. */
export function createHttpDocuments({origin=globalThis.location?.origin, fetchImpl=globalThis.fetch}={}) {
  let parsed; try { parsed=new URL(origin); } catch { throw new TypeError('A fixed HTTPS origin is required.'); }
  if(parsed.protocol!=='https:' || parsed.origin!==origin || (globalThis.location?.origin && globalThis.location.origin!==origin) || typeof fetchImpl!=='function') throw new TypeError('The current HTTPS origin is required.');
  let session=null;
  async function request(path, {method='GET',headers={},body,signal}={}) {
    // Never follow a redirect to another origin with account data or a file.
    return fetchImpl(origin+path,{method,headers,body,signal,mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  }
  async function perform(path, opts) {
    let response;
    try { response=await request(path,opts); }
    catch(error) { if(error?.name==='AbortError') throw error; throw new DocumentTransportError('NETWORK_ERROR'); }
    if (!response.ok) { if(response.status===401 || response.status===409) session=null; throw new DocumentTransportError(response.status===401?'AUTH_REQUIRED':response.status===409?'ACCOUNT_CHANGED':'SERVER_ERROR'); }
    return jsonBody(response);
  }
  function bound(expected) {
    checkedTag(expected); if(!session || session.tag!==expected) fail('ACCOUNT_CHANGED'); return session;
  }
  return Object.freeze({
    async account({signal}={}) {
      session=null;
      const data=await perform('/api/documents/account',{signal});
      const tag=checkedTag(data.accountTag);
      if(data.authenticated!==true || typeof data.csrfToken!=='string' || !/^v1\.\d{1,12}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(data.csrfToken) || !Number.isSafeInteger(data.csrfExpiresAt)) fail('INVALID_RESPONSE');
      session={tag,csrfToken:data.csrfToken}; return {authenticated:true,accountTag:tag};
    },
    async list({expectedAccountTag,cursor,signal}) {
      bound(expectedAccountTag);
      if(cursor!==undefined && (typeof cursor!=='string' || !cursor.length || cursor.length>2048)) fail('INVALID_CURSOR');
      const data=await perform('/api/documents'+(cursor===undefined?'':'?cursor='+encodeURIComponent(cursor)),{headers:{'x-expected-account':expectedAccountTag},signal});
      if(data.accountTag!==expectedAccountTag || !Array.isArray(data.documents) || data.documents.length>100 || !(data.nextCursor===null || typeof data.nextCursor==='string' && data.nextCursor.length>0 && data.nextCursor.length<=2048)) fail('INVALID_RESPONSE');
      return {accountTag:data.accountTag,documents:data.documents.map(item=>({documentId:checkedId(item?.documentId),name:checkedName(item?.name)})),nextCursor:data.nextCursor};
    },
    async read({expectedAccountTag,documentId,signal}) {
      bound(expectedAccountTag); const id=checkedId(documentId);
      const data=await perform('/api/documents/'+id,{headers:{'x-expected-account':expectedAccountTag},signal});
      if(data.accountTag!==expectedAccountTag || checkedId(data.documentId)!==id) fail('INVALID_RESPONSE');
      return {accountTag:data.accountTag,documentId:id,name:checkedName(data.name),bytes:decode(data.data_base64)};
    },
    async createCopy({expectedAccountTag,name,bytes,signal}) {
      const current=bound(expectedAccountTag), safeName=checkedName(name), data64=encode(bytes);
      let response;
      try {
        response=await request('/api/documents/copies',{method:'POST',headers:{'content-type':'application/json','x-expected-account':expectedAccountTag,'x-csrf-token':current.csrfToken},body:JSON.stringify({name:safeName,data_base64:data64}),signal});
      } catch { throw new DocumentTransportError('SAVE_OUTCOME_UNKNOWN',{outcomeUnknown:true}); }
      if (!response.ok) {
        if(response.status===401 || response.status===409) session=null;
        // A proxy or storage failure can happen after the server committed.
        if(response.status>=500 || response.status===0 || response.status===408) throw new DocumentTransportError('SAVE_OUTCOME_UNKNOWN',{outcomeUnknown:true});
        throw new DocumentTransportError(response.status===401?'AUTH_REQUIRED':response.status===409?'ACCOUNT_CHANGED':'SERVER_ERROR');
      }
      try {
        const data=await jsonBody(response);
        if(response.status!==201 || data.accountTag!==expectedAccountTag || data.name!==safeName || data.bytes!==bytes.length) fail('INVALID_RESPONSE');
        return {accountTag:data.accountTag,documentId:checkedId(data.documentId),name:safeName};
      } catch { throw new DocumentTransportError('SAVE_OUTCOME_UNKNOWN',{outcomeUnknown:true}); }
    },
  });
}

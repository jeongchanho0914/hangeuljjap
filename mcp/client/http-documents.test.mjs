import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHttpDocuments,DocumentTransportError} from './http-documents.mjs';
import {createAccountDocuments,AccountDocumentError} from './account-documents.mjs';
import {handleWebDocuments} from '../web/documents.mjs';
import {handleMcp as guardedHandleMcp} from '../remote.mjs';
// Test fixture only; production must verify identity and explicit approval.
const handleMcp=(request,ctx)=>guardedHandleMcp(request,{...ctx,authorizeUser:async()=>true});

const origin='https://editor.example', secret='0123456789abcdef0123456789abcdef';
const hwp=Uint8Array.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1,1,2]);
function harness(engine={HwpDocument:class {pageCount(){return 1} free(){}}}) {
  let identity='alice', failAfterCommit=false, serverErrorAfterCommit=false, changeBeforePost=null; const records=new Map();
  const bucket={
    async put(key,bytes,options){if(records.has(key))return null;records.set(key,{bytes:Uint8Array.from(bytes),metadata:options.customMetadata});return {etag:'etag'}},
    async get(key){const o=records.get(key);return o?{body:true,size:o.bytes.length,customMetadata:o.metadata,arrayBuffer:async()=>o.bytes.slice().buffer}:null},
    async list({prefix}){return {objects:[...records].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,customMetadata:v.metadata})),truncated:false}},
  };
  const getEngine=async()=>engine;
  const fetchImpl=async(url,options)=>{
    assert.equal(new URL(url).origin,origin); assert.equal(options.mode,'same-origin');
    assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
    const headers=new Headers(options.headers);if(options.method==='POST'){headers.set('origin',origin);headers.set('sec-fetch-site','same-origin')}
    if(changeBeforePost && options.method==='POST'){identity=changeBeforePost;changeBeforePost=null}
    const response=await handleWebDocuments(new Request(url,{...options,headers}),{origin,identity,bucket,csrfSecret:secret,getEngine,authorizeUser:async()=>true});
    if(failAfterCommit && options.method==='POST'){failAfterCommit=false;throw Error('connection closed after commit')}
    if(serverErrorAfterCommit && options.method==='POST'){serverErrorAfterCommit=false;return new Response('',{status:503})}
    return response;
  };
  const api=createHttpDocuments({origin,fetchImpl});
  const editor={loaded:null,async loadFile(bytes,name,options){this.loaded={bytes,name,options};return {pageCount:1}},async exportHwp(){return hwp},async exportHwpx(){throw Error('not needed')}};
  const client=createAccountDocuments({api,editor});
  async function rpc(user,name,args){const req=new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':user},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});return (await (await handleMcp(req,{bucket,getEngine})).json()).result}
  return {client,api,editor,records,rpc,setUser:u=>identity=u,failAfterCommit:()=>{failAfterCommit=true},serverErrorAfterCommit:()=>{serverErrorAfterCommit=true},changeBeforePost:u=>{changeBeforePost=u}};
}
const isCode=code=>error=>error instanceof AccountDocumentError && error.code===code;

test('browser adapter and document API share the MCP account namespace without crossing accounts',async()=>{
  const x=harness(); await x.client.connect(); const saved=await x.client.saveCopy('테스트.hwp');
  assert.equal((await x.client.list()).documents[0].documentId,saved.documentId);
  const ai=await x.rpc('alice','download_document',{document_id:saved.documentId});
  assert.ok(!ai.isError);assert.deepEqual(Buffer.from(JSON.parse(ai.content[0].text).data_base64,'base64'),Buffer.from(hwp));
  await x.client.open(saved.documentId);assert.deepEqual([...x.editor.loaded.bytes],[...hwp]);assert.equal(x.editor.loaded.options.suppressDialogs,false);
  x.setUser('bob');await assert.rejects(x.client.open(saved.documentId),isCode('ACCOUNT_CHANGED'));
  await x.client.connect();assert.deepEqual((await x.client.list()).documents,[]);
  await assert.rejects(x.client.open(saved.documentId));
  assert.equal((await x.rpc('bob','download_document',{document_id:saved.documentId})).isError,true);
});
test('lost response after storage commit reports unknown and does not retry',async()=>{
  const x=harness();await x.client.connect();x.failAfterCommit();
  await assert.rejects(x.client.saveCopy('사본.hwp'),isCode('SAVE_OUTCOME_UNKNOWN'));
  assert.equal(x.records.size,1);assert.equal((await x.client.list()).documents.length,1);
});
test('server error after commit also reports an unknown outcome',async()=>{
  const x=harness();await x.client.connect();x.serverErrorAfterCommit();
  await assert.rejects(x.client.saveCopy('사본.hwp'),isCode('SAVE_OUTCOME_UNKNOWN'));
  assert.equal(x.records.size,1);
});
test('server blocks an account switch between the last check and upload',async()=>{
  const x=harness();await x.client.connect();x.changeBeforePost('bob');
  await assert.rejects(x.client.saveCopy('사본.hwp'),isCode('ACCOUNT_CHANGED'));
  assert.equal(x.records.size,0);assert.equal(x.client.state().connected,false);
});
test('anonymous account is refused',async()=>{
  const x=harness();x.setUser(null);await assert.rejects(x.client.connect(), e=>e instanceof DocumentTransportError && e.code==='AUTH_REQUIRED');
});
test('fixed HTTPS origin is required and token or document content is never sent cross-origin',()=>{
  assert.throws(()=>createHttpDocuments({origin:'https://user:pass@editor.example'}));
  assert.throws(()=>createHttpDocuments({origin:'https://editor.example/path'}));
  assert.throws(()=>createHttpDocuments({origin:'http://editor.example'}));
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  try {Object.defineProperty(globalThis,'location',{value:{origin},configurable:true});assert.throws(()=>createHttpDocuments({origin:'https://different.example'}));}
  finally {if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;}
});
test('invalid or excessively large account responses are rejected',async()=>{
  for(const body of ['null',JSON.stringify({authenticated:true,accountTag:'a'.repeat(64),csrfToken:'invalid',csrfExpiresAt:1}),' '.repeat(6*1024*1024+1)]){
    const api=createHttpDocuments({origin,fetchImpl:async()=>new Response(body,{headers:{'content-type':'application/json'}})});
    await assert.rejects(api.account(),e=>e instanceof DocumentTransportError && e.code==='INVALID_RESPONSE');
  }
});
const fixture=process.env.HWP_TEST_FIXTURE;
test('a real HWP saved by the adapter can be downloaded by MCP', {skip:!fixture}, async()=>{
  const root=new URL('../../public/rhwp/',import.meta.url), source=await readFile(new URL('rhwp.js',root));
  const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
  const wasm=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root)))));
  await engine.default({module_or_path:wasm}); const bytes=await readFile(fixture), x=harness(engine);
  x.editor.exportHwp=async()=>new Uint8Array(bytes);await x.client.connect();const copy=await x.client.saveCopy('fixture.hwp');
  const result=await x.rpc('alice','download_document',{document_id:copy.documentId});
  assert.deepEqual(Buffer.from(JSON.parse(result.content[0].text).data_base64,'base64'),bytes);
});

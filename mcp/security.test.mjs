import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from './remote.mjs';

const approved=new Set(['alice','bob']);
const storage=new Map();
const bucket={
 async put(k,b,o){if(storage.has(k))return null;storage.set(k,{bytes:Uint8Array.from(b),meta:o.customMetadata});return {etag:'a'}},
 async list({prefix}){return {objects:[...storage].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,uploaded:new Date(0),customMetadata:v.meta})),truncated:false}},
 async get(k){const x=storage.get(k);return x?{body:true,size:x.bytes.length,customMetadata:x.meta,arrayBuffer:async()=>x.bytes.slice().buffer}:null},
};
class FakeDoc{pageCount(){return 1}free(){}}
const ctx={bucket,getEngine:async()=>({HwpDocument:FakeDoc}),allowedOrigins:['https://trusted.example'],authorizeUser:async id=>approved.has(id)};
function request(user,body={jsonrpc:'2.0',id:1,method:'tools/list'},origin){
 const headers={'Content-Type':'application/json'};if(user!==null)headers['oai-authenticated-user-id']=user;if(origin!==undefined)headers.Origin=origin;
 return new Request('https://site.example/mcp',{method:'POST',headers,body:JSON.stringify(body)});
}
const rpc=(user,name,args={},origin)=>request(user,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},origin);
async function call(user,name,args={}){const r=await handleMcp(rpc(user,name,args),ctx);const b=await r.json();return {status:r.status,result:b.result?.isError?b.result:JSON.parse(b.result.content[0].text)}}

test('valid origin and absent origin work for authorized clients',async()=>{
 assert.equal((await handleMcp(request('alice',undefined,'https://trusted.example'),ctx)).status,200);
 assert.equal((await handleMcp(request('alice'),ctx)).status,200);
});
test('untrusted, opaque, malformed, and host-confusion origins fail before auth or tools',async()=>{
 let checked=0;const c={...ctx,authorizeUser:async()=>{checked++;return true}};
 for(const origin of ['null','https://evil.example','https://trusted.example.evil.test','https://trusted.example@evil.example','https://trusted.example/path','http://trusted.example','https://trusted.example, https://evil.example','']){
  assert.equal((await handleMcp(request('alice',undefined,origin),c)).status,403,origin);
 }
 assert.equal(checked,0);
 assert.equal((await handleMcp(new Request('https://site.example/mcp',{method:'GET',headers:{Origin:'https://evil.example'}}),ctx)).status,403);
});
test('configured allowlist is exact and absent configuration denies browser origins',async()=>{
 for(const allowedOrigins of [undefined,[],['*'],['https://trusted.example.evil.test']]){
  assert.equal((await handleMcp(request('alice',undefined,'https://trusted.example'),{...ctx,allowedOrigins})).status,403);
 }
});
test('missing identity, missing authorizer, false, nonboolean and exceptions fail closed',async()=>{
 assert.equal((await handleMcp(request(null),ctx)).status,401);
 for(const authorizeUser of [undefined,async()=>false,async()=>1,async()=>{throw Error('internal secret')}]){
  const r=await handleMcp(request('alice'),{...ctx,authorizeUser});assert.equal(r.status,403);assert.doesNotMatch(await r.text(),/internal secret/);
 }
 assert.equal((await handleMcp(request('charlie'),ctx)).status,403);
});
test('approved accounts have separate files and revocation applies to next request',async()=>{
 const hwp=Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]).toString('base64');
 const a=await call('alice','upload_document',{name:'a.hwp',data_base64:hwp});
 const b=await call('bob','upload_document',{name:'b.hwp',data_base64:hwp});
 assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(a.result.document_id,b.result.document_id);
 const al=await call('alice','list_documents'),bl=await call('bob','list_documents');
 assert.deepEqual(al.result.documents.map(x=>x.document_id),[a.result.document_id]);assert.deepEqual(bl.result.documents.map(x=>x.document_id),[b.result.document_id]);
 const no=await call('bob','download_document',{document_id:a.result.document_id});assert.equal(no.result.isError,true);
 approved.delete('bob');try{assert.equal((await handleMcp(rpc('bob','list_documents'),ctx)).status,403);assert.equal((await call('alice','list_documents')).result.documents.length,1)}finally{approved.add('bob')}
});
test('explicitly demonstrates why the gateway must strip forged identity headers',async()=>{
 // This handler cannot authenticate headers by itself. A caller with direct
 // access and a forged approved ID would be accepted. Never expose it without
 // a proven trusted authentication proxy.
 assert.equal((await handleMcp(request('alice'),ctx)).status,200);
});

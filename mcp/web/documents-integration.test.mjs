import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleWebDocuments} from './documents.mjs';
import {handleMcp as guardedHandleMcp} from '../remote.mjs';
// Test fixture only; production must verify identity and explicit approval.
const handleMcp=(request,ctx)=>guardedHandleMcp(request,{...ctx,authorizeUser:async()=>true});

const fixture=process.env.HWP_TEST_FIXTURE;
test('actual HWP crosses web/MCP boundary without crossing accounts', {skip:!fixture}, async()=>{
 const root=new URL('../../public/rhwp/',import.meta.url);
 const source=await readFile(new URL('rhwp.js',root));
 const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
 const wasm=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root)))));
 await engine.default({module_or_path:wasm});const input=await readFile(fixture);
 const records=new Map();const bucket={async put(k,b,o){if(records.has(k))return null;records.set(k,{bytes:Uint8Array.from(b),metadata:o.customMetadata});return {etag:'a'}},async get(k){const o=records.get(k);return o?{body:true,size:o.bytes.length,customMetadata:o.metadata,arrayBuffer:async()=>o.bytes.slice().buffer}:null},async list({prefix}){return {objects:[...records].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,customMetadata:v.metadata})),truncated:false}}};
 const origin='https://editor.example', secret='0123456789abcdef0123456789abcdef';
 const ctx=id=>({identity:id,origin,bucket,csrfSecret:secret,getEngine:async()=>engine,authorizeUser:async()=>true});
 const web=async(id,path,init={})=>{const res=await handleWebDocuments(new Request(origin+path,init),ctx(id));return {status:res.status,data:await res.json()}};
 const alice=(await web('alice','/api/documents/account')).data,bob=(await web('bob','/api/documents/account')).data;
 const upload=await web('alice','/api/documents/copies',{method:'POST',headers:{'content-type':'application/json','origin':origin,'sec-fetch-site':'same-origin','x-expected-account':alice.accountTag,'x-csrf-token':alice.csrfToken},body:JSON.stringify({name:'fixture.hwp',data_base64:input.toString('base64')})});
 assert.equal(upload.status,201);const id=upload.data.documentId;
 async function rpc(user,name,args){const req=new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':user},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});return (await (await handleMcp(req,{bucket,getEngine:async()=>engine})).json()).result}
 const own=await rpc('alice','download_document',{document_id:id});assert.ok(!own.isError);const ownDoc=JSON.parse(own.content[0].text);assert.deepEqual(Buffer.from(ownDoc.data_base64,'base64'),input);
 const other=await rpc('bob','download_document',{document_id:id});assert.equal(other.isError,true);
 const fromMcp=await rpc('alice','upload_document',{name:'copy.hwp',data_base64:input.toString('base64')});assert.ok(!fromMcp.isError);const copyId=JSON.parse(fromMcp.content[0].text).document_id;
 const read=await web('alice','/api/documents/'+copyId,{headers:{'x-expected-account':alice.accountTag}});assert.equal(read.status,200);assert.deepEqual(Buffer.from(read.data.data_base64,'base64'),input);
 const wrong=await web('bob','/api/documents/'+copyId,{headers:{'x-expected-account':bob.accountTag}});assert.equal(wrong.status,404);
 const document=new engine.HwpDocument(input);let hwpx;try{hwpx=Buffer.from(document.exportHwpx())}finally{document.free()}
 const archive=await web('alice','/api/documents/copies',{method:'POST',headers:{'content-type':'application/json','origin':origin,'sec-fetch-site':'same-origin','x-expected-account':alice.accountTag,'x-csrf-token':alice.csrfToken},body:JSON.stringify({name:'fixture.hwpx',data_base64:hwpx.toString('base64')})});assert.equal(archive.status,201);
 const archived=await rpc('alice','download_document',{document_id:archive.data.documentId});assert.ok(!archived.isError);assert.deepEqual(Buffer.from(JSON.parse(archived.content[0].text).data_base64,'base64'),hwpx);
});

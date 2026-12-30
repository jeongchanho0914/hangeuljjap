import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleMcp} from './remote.mjs';
import {handleWebDocuments} from './web/documents.mjs';

const fixturePath=process.env.HWP_TEST_FIXTURE;
test('one approval service protects web and originless MCP, with real files and revocation', {skip:!fixturePath}, async()=>{
 const root=new URL('../public/rhwp/',import.meta.url),src=await readFile(new URL('rhwp.js',root));
 const engine=await import('data:text/javascript;base64,'+src.toString('base64'));
 await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,root))))) });
 const bytes=await readFile(fixturePath),records=new Map(),users=new Set(['alice','bob']);
 let reads=0,writes=0;
 const bucket={
  async put(key,body,opt){writes++;if(records.has(key))return null;records.set(key,{bytes:Uint8Array.from(body),metadata:opt.customMetadata});return {etag:'tag'}},
  async get(key){reads++;const x=records.get(key);return x?{body:true,size:x.bytes.length,customMetadata:x.metadata,arrayBuffer:async()=>x.bytes.slice().buffer}:null},
  async list({prefix}){reads++;return {objects:[...records].filter(([k])=>k.startsWith(prefix)).map(([key,x])=>({key,size:x.bytes.length,customMetadata:x.metadata,uploaded:'2026-01-01'})),truncated:false}}
 };
 const authorizeUser=async id=>users.has(id),origin='https://editor.example';
 const context={origin,bucket,csrfSecret:'0123456789abcdef0123456789abcdef',getEngine:async()=>engine,authorizeUser};
 const web=async(id,path,init={})=>handleWebDocuments(new Request(origin+path,init),{...context,identity:id});
 const rpc=async(id,method,params={})=>handleMcp(new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':id},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),context);
 const mcpCall=(id,name,args)=>rpc(id,'tools/call',{name,arguments:args});
 let r=await mcpCall('alice','upload_document',{name:'fixture.hwp',data_base64:bytes.toString('base64')});
 assert.equal(r.status,200);let b=await r.json();assert.equal(!!b.result.isError,false);const id=JSON.parse(b.result.content[0].text).document_id;
 r=await web('alice','/api/documents/account');assert.equal(r.status,200);const account=await r.json();
 r=await web('alice','/api/documents/'+id,{headers:{'x-expected-account':account.accountTag}});assert.equal(r.status,200);assert.deepEqual(Buffer.from((await r.json()).data_base64,'base64'),bytes);
 r=await mcpCall('bob','download_document',{document_id:id});assert.equal((await r.json()).result.isError,true);
 r=await web('bob','/api/documents/account');const bob=await r.json();r=await web('bob','/api/documents/'+id,{headers:{'x-expected-account':bob.accountTag}});assert.equal(r.status,404);
 users.delete('alice');const count=[reads,writes];
 for(const path of ['/api/documents/account','/api/documents','/api/documents/'+id])assert.equal((await web('alice',path)).status,403);
 assert.equal((await mcpCall('alice','download_document',{document_id:id})).status,403);
 assert.deepEqual([reads,writes],count,'revoked requests must not reach storage');
 assert.equal((await web('bob','/api/documents/account')).status,200);
});

test('web approval failures deny before account data, while unknown paths remain unhandled',async()=>{
 let accesses=0;const origin='https://editor.example',base={origin,identity:'alice',csrfSecret:'0123456789abcdef0123456789abcdef',bucket:{list(){accesses++}},getEngine:async()=>({})};
 for(const authorizeUser of [undefined,async()=>false,async()=>1,async()=>{throw Error('private database details')}]){
  const r=await handleWebDocuments(new Request(origin+'/api/documents/account'),{...base,authorizeUser});assert.equal(r.status,403);assert.doesNotMatch(await r.text(),/private database details/);
 }
 assert.equal(accesses,0);
 assert.equal(await handleWebDocuments(new Request(origin+'/unrelated'),base),null);
 assert.equal((await handleWebDocuments(new Request(origin+'/api/documents/account',{headers:{'oai-authenticated-user-id':'alice'}}),{...base,identity:null,authorizeUser:async()=>true})).status,401);
});

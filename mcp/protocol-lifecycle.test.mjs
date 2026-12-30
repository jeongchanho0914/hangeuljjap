import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleMcp} from './remote.mjs';
const root=new URL('../public/rhwp/',import.meta.url).pathname;
const js=await readFile(root+'rhwp.js');
const engine=await import('data:text/javascript;base64,'+js.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))))});
const objects=new Map();let approvals=new Set(['alice','bob']);
const bucket={async put(key,body,options){objects.set(key,{bytes:Uint8Array.from(body),customMetadata:options.customMetadata});return {etag:'test'}},async get(key){const x=objects.get(key);if(!x)return null;return {body:true,size:x.bytes.length,customMetadata:x.customMetadata,arrayBuffer:async()=>x.bytes.slice().buffer}},async list({prefix}){return {objects:[...objects].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,uploaded:new Date(0),customMetadata:v.customMetadata})),truncated:false}}};
const ctx={bucket,getEngine:async()=>engine,authorizeUser:async user=>approvals.has(user),allowedOrigins:['https://trusted.example']};
function req(user,message,{version,origin}={}){const headers={'content-type':'application/json','accept':'application/json, text/event-stream','oai-authenticated-user-id':user};if(version)headers['MCP-Protocol-Version']=version;if(origin)headers.origin=origin;return new Request('https://example.invalid/mcp',{method:'POST',headers,body:JSON.stringify(message)})}
test('2025 lifecycle and real document tools maintain account isolation and revocation',async()=>{
 const version='2025-11-25';let response=await handleMcp(req('alice',{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:version,capabilities:{},clientInfo:{name:'test',version:'1'}}}),ctx);assert.equal(response.status,200);assert.equal((await response.json()).result.protocolVersion,version);
 response=await handleMcp(req('alice',{jsonrpc:'2.0',method:'notifications/initialized'},{version}),ctx);assert.equal(response.status,202);assert.equal(await response.text(),'');
 response=await handleMcp(req('alice',{jsonrpc:'2.0',id:2,method:'tools/list',params:{}},{version}),ctx);let result=await response.json();assert.ok(result.result.tools.find(x=>x.name==='upload_document'));
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'검증용 문서');const bytes=doc.exportHwp();doc.free();
 response=await handleMcp(req('alice',{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'upload_document',arguments:{name:'검증.hwp',data_base64:Buffer.from(bytes).toString('base64')}}},{version}),ctx);result=await response.json();assert.notEqual(result.result.isError,true);const id=JSON.parse(result.result.content[0].text).document_id;
 response=await handleMcp(req('alice',{jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'read_document',arguments:{document_id:id}}},{version}),ctx);result=await response.json();assert.notEqual(result.result.isError,true);assert.match(JSON.parse(result.result.content[0].text).text,/검증용 문서/);
 response=await handleMcp(req('bob',{jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'read_document',arguments:{document_id:id}}},{version}),ctx);assert.equal((await response.json()).result.isError,true);
 approvals.delete('alice');response=await handleMcp(req('alice',{jsonrpc:'2.0',id:6,method:'tools/list'},{version}),ctx);assert.equal(response.status,403);
});
test('origin denial and invalid protocol header fail before accessing document services',async()=>{
 let touches=0;const local={...ctx,bucket:{async list(){touches++;return {objects:[]}}}};
 const msg={jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'list_documents',arguments:{}}};
 let response=await handleMcp(req('bob',msg,{version:'2025-11-25',origin:'https://evil.example'}),local);assert.equal(response.status,403);assert.equal(touches,0);
 response=await handleMcp(req('bob',msg,{version:'bogus'}),local);assert.equal(response.status,400);assert.equal(touches,0);
 response=await handleMcp(req('bob',msg,{version:'2025-11-25',origin:'https://trusted.example'}),local);assert.equal(response.status,200);assert.equal(touches,1);
});

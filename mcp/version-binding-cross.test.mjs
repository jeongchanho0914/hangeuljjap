import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from './remote.mjs';

const key='io.modelcontextprotocol/protocolVersion';
let accesses=0;
const ctx={authorizeUser:async u=>u==='alice',allowedOrigins:['https://trusted.example'],bucket:{async list(){accesses++;return {objects:[],truncated:false}}},getEngine:async()=>{throw Error('unexpected engine')}};
function request({header='2025-11-25',bodyVersion,meta,method='tools/call',notification=false,origin='https://trusted.example',user='alice'}={}) {
 const headers={'content-type':'application/json','oai-authenticated-user-id':user,'origin':origin};
 if(header!==null)headers['MCP-Protocol-Version']=header;
 headers['Mcp-Method']=method; headers['Mcp-Name']='list_documents';
 const params=method==='tools/call'?{name:'list_documents',arguments:{}}:{};
 if(meta!==undefined) params._meta=meta;
 if(bodyVersion!==undefined) params._meta={...params._meta,[key]:bodyVersion};
 return new Request('https://example.invalid/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',...(notification?{}:{id:1}),method,params})});
}

test('mixed versions fail before account-scoped document storage access',async()=>{
 accesses=0;
 for(const opts of [
  {header:'2025-11-25',bodyVersion:'2026-07-28'},
  {header:'2025-11-25',bodyVersion:'2099-01-01'},
  {header:'2025-11-25',bodyVersion:'2025-06-18'},
  {header:'2025-11-25',bodyVersion:null},
  {header:'2025-11-25',bodyVersion:42},
  {header:'2025-06-18',bodyVersion:'2025-11-25'},
  {header:'2026-07-28',bodyVersion:'2025-11-25'},
  {header:null,bodyVersion:'2025-11-25'},
  {header:null,bodyVersion:'2026-07-28'},
 ]){
  const r=await handleMcp(request(opts),ctx);assert.equal(r.status,400,JSON.stringify(opts));assert.equal((await r.json()).error.code,-32020,JSON.stringify(opts));
 }
 assert.equal(accesses,0);
});
test('matching legacy versions and 2025 clients with ordinary or no metadata retain access',async()=>{
 accesses=0;
 for(const opts of [
  {header:'2025-11-25'},
  {header:'2025-11-25',meta:{'example.org/token':'abc'}},
  {header:'2025-11-25',bodyVersion:'2025-11-25'},
  {header:'2025-06-18'},
  {header:null},
  {header:null,bodyVersion:'2025-03-26'},
 ]){
  const r=await handleMcp(request(opts),ctx);assert.equal(r.status,200,JSON.stringify(opts));assert.equal((await r.json()).result.isError,undefined);
 }
 assert.equal(accesses,6);
});
test('modern properly bound requests work and mismatched notifications fail',async()=>{
 const meta={'io.modelcontextprotocol/clientCapabilities':{}};
 let r=await handleMcp(request({header:'2026-07-28',bodyVersion:'2026-07-28',meta}),ctx);assert.equal(r.status,200);assert.equal((await r.json()).result.resultType,'complete');
 for(const opts of [
  {header:'2025-11-25',bodyVersion:'2099-01-01',method:'notifications/cancelled',notification:true},
  {header:'2025-11-25',bodyVersion:'2026-07-28',method:'notifications/cancelled',notification:true},
  {header:'2026-07-28',bodyVersion:'2025-11-25',method:'notifications/cancelled',notification:true},
 ]){r=await handleMcp(request(opts),ctx);assert.equal(r.status,400);assert.equal((await r.json()).error.code,-32020)}
 r=await handleMcp(request({header:'2025-11-25',method:'notifications/initialized',notification:true}),ctx);assert.equal(r.status,202);
 r=await handleMcp(request({header:'2026-07-28',method:'notifications/cancelled',notification:true}),ctx);assert.equal(r.status,202);
});
test('origin and owner approval still block even apparently valid metadata',async()=>{
 accesses=0;
 const meta={'io.modelcontextprotocol/clientCapabilities':{}};
 for(const opts of [{origin:'https://evil.example'},{user:'bob'}]){
  const r=await handleMcp(request({...opts,header:'2026-07-28',bodyVersion:'2026-07-28',meta}),ctx);assert.equal(r.status,403);
 }
 assert.equal(accesses,0);
});

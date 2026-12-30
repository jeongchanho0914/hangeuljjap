import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from './remote.mjs';

const ctx={authorizeUser:async()=>true,bucket:{},getEngine:async()=>({})};
function request(method,params={},version){
 const headers={'content-type':'application/json','oai-authenticated-user-id':'test-user'};
 if(version!==undefined)headers['MCP-Protocol-Version']=version;
 return new Request('https://example.invalid/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
}

test('initialization negotiates each supported client version',async()=>{
 for(const version of ['2026-07-28','2025-11-25','2025-06-18','2025-03-26']){
  const response=await handleMcp(request('initialize',{protocolVersion:version}),ctx);
  assert.equal(response.status,200);
  assert.equal((await response.json()).result.protocolVersion,version);
 }
});
test('unsupported client version receives the server default',async()=>{
 const response=await handleMcp(request('initialize',{protocolVersion:'2024-01-01'}),ctx);
 assert.equal((await response.json()).result.protocolVersion,'2026-07-28');
});
test('supported and absent HTTP protocol headers work; unknown headers are rejected',async()=>{
 for(const version of [undefined,'2025-11-25','2025-03-26']){
  const response=await handleMcp(request('ping',{},version),ctx);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).result,{});
 }
 for(const version of ['2024-01-01','2025-11-25, 2025-03-26','garbage']){
  const response=await handleMcp(request('ping',{},version),ctx);
  assert.equal(response.status,400);
 }
});
test('version handling does not bypass account approval',async()=>{
 const response=await handleMcp(request('initialize',{protocolVersion:'2025-11-25'}),{authorizeUser:async()=>false});
 assert.equal(response.status,403);
});

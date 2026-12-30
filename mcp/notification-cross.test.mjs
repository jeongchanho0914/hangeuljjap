import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from './remote.mjs';
let approved=true,touches=0;
const ctx={authorizeUser:async()=>approved,allowedOrigins:['https://trusted.example'],bucket:{async list(){touches++;return {objects:[],truncated:false}}},getEngine:async()=>{throw Error('unexpected')}};
function req({version='2026-07-28',method='notifications/cancelled',methodHeader=method,meta,origin='https://trusted.example',user='alice'}={}) {
 const headers={'content-type':'application/json','oai-authenticated-user-id':user};
 if(version!==null)headers['MCP-Protocol-Version']=version;
 if(methodHeader!==null)headers['Mcp-Method']=methodHeader;
 if(origin!==null)headers.origin=origin;
 const params={requestId:42};if(meta!==undefined)params._meta=meta;
 return new Request('https://example.invalid/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params})});
}
test('2026 accepts optional notification metadata while validating routing',async()=>{
 for(const meta of [undefined,{}, {'io.modelcontextprotocol/protocolVersion':'2026-07-28'}]){
  const r=await handleMcp(req({meta}),ctx);assert.equal(r.status,202);assert.equal(await r.text(),'');
 }
 for(const opts of [{methodHeader:null},{methodHeader:'ping'},{meta:{'io.modelcontextprotocol/protocolVersion':'2025-11-25'}},{meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28'},version:null}]){
  const r=await handleMcp(req(opts),ctx);assert.equal(r.status,400);assert.equal((await r.json()).error.code,-32020);
 }
 const badMeta=await handleMcp(req({meta:null}),ctx);assert.equal(badMeta.status,400);assert.equal((await badMeta.json()).error.code,-32602);
 assert.equal(touches,0);
});
test('2025 initialized notification keeps compatibility',async()=>{
 const r=await handleMcp(req({version:'2025-11-25',method:'notifications/initialized',methodHeader:null}),ctx);
 assert.equal(r.status,202);assert.equal(await r.text(),'');
});
test('notifications enforce Origin and approval before acceptance',async()=>{
 let r=await handleMcp(req({origin:'https://evil.example'}),ctx);assert.equal(r.status,403);
 r=await handleMcp(req({origin:'null'}),ctx);assert.equal(r.status,403);
 approved=false;try{r=await handleMcp(req(),ctx);assert.equal(r.status,403)}finally{approved=true}
 assert.equal(touches,0);
});

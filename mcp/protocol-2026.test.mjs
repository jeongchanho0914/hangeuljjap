import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMcp} from './remote.mjs';

const version='2026-07-28';
const meta=()=>({'io.modelcontextprotocol/protocolVersion':version,'io.modelcontextprotocol/clientCapabilities':{},'io.modelcontextprotocol/clientInfo':{name:'test-client',version:'1'}});
let touches=0;
const ctx={authorizeUser:async user=>user==='approved',allowedOrigins:['https://trusted.example'],bucket:{async list(){touches++;return {objects:[],truncated:false}}},getEngine:async()=>{throw Error('unexpected engine')}};
function make(method,params={},overrides={}){
 const message={jsonrpc:'2.0',id:1,method,params:{_meta:meta(),...params},...overrides.message};
 const headers={'content-type':'application/json','oai-authenticated-user-id':'approved','MCP-Protocol-Version':version,'Mcp-Method':method,...overrides.headers};
 for(const key of Object.keys(headers))if(headers[key]===undefined)delete headers[key];
 return new Request('https://example.invalid/mcp',{method:'POST',headers,body:JSON.stringify(message)});
}
async function call(method,params={},opts={}){const r=await handleMcp(make(method,params,opts),ctx);return [r.status,await r.json()]}

test('2026 discover, ping and list responses contain schema fields',async()=>{
 let [status,r]=await call('server/discover');assert.equal(status,200);assert.equal(r.result.resultType,'complete');assert.ok(r.result.supportedVersions.includes('2025-11-25'));assert.equal(r.result.cacheScope,'private');assert.equal(typeof r.result.ttlMs,'number');assert.equal(r.result._meta['io.modelcontextprotocol/serverInfo'].name,'hangul-workbench');
 [status,r]=await call('ping');assert.equal(status,200);assert.deepEqual(r.result,{resultType:'complete'});
 [status,r]=await call('tools/list');assert.equal(status,200);assert.equal(r.result.resultType,'complete');assert.ok(r.result.tools.some(t=>t.name==='list_documents'));
});
test('2026 validates all routing headers and required metadata before execution',async()=>{
 touches=0;const params={name:'list_documents',arguments:{}};
 for(const headers of [
  {'Mcp-Name':'list_documents','Mcp-Method':undefined},
  {'Mcp-Name':'list_documents','Mcp-Method':'tools/list'},
  {'Mcp-Name':undefined},
  {'Mcp-Name':'upload_document'},
  {'Mcp-Name':'=?base64?%%%?='},
  {'Mcp-Name':'list_documents','MCP-Protocol-Version':undefined},
  {'Mcp-Name':'list_documents','MCP-Protocol-Version':'2025-11-25'},
 ]){const [status,r]=await call('tools/call',params,{headers});assert.equal(status,400);assert.equal(r.error.code,-32020)}
 let [status,r]=await call('tools/call',{...params,_meta:{'io.modelcontextprotocol/protocolVersion':version}},{headers:{'Mcp-Name':'list_documents'}});assert.equal(status,400);assert.equal(r.error.code,-32602);
 [status,r]=await call('tools/call',{...params,_meta:{...meta(),'io.modelcontextprotocol/clientInfo':{name:'missing-version'}}},{headers:{'Mcp-Name':'list_documents'}});assert.equal(status,400);assert.equal(r.error.code,-32602);
 assert.equal(touches,0);
 [status,r]=await call('tools/call',params,{headers:{'Mcp-Name':'=?base64?bGlzdF9kb2N1bWVudHM=?='}});assert.equal(status,200);assert.equal(r.result.resultType,'complete');assert.equal(touches,1);
});
test('2026 allows optional client info, rejects unsupported versions and reports unknown methods',async()=>{
 const m=meta();delete m['io.modelcontextprotocol/clientInfo'];let [status,r]=await call('ping',{_meta:m});assert.equal(status,200);assert.equal(r.result.resultType,'complete');
 [status,r]=await call('ping',{}, {headers:{'MCP-Protocol-Version':'2099-01-01'}});assert.equal(status,400);assert.equal(r.error.code,-32022);assert.equal(r.error.data.requested,'2099-01-01');assert.ok(r.error.data.supported.includes(version));
 [status,r]=await call('unknown/method');assert.equal(status,404);assert.equal(r.error.code,-32601);
});
test('origin and account approval remain enforced for modern requests',async()=>{
 touches=0;let response=await handleMcp(make('tools/call',{name:'list_documents',arguments:{}},{headers:{'Mcp-Name':'list_documents',origin:'https://evil.example'}}),ctx);assert.equal(response.status,403);
 response=await handleMcp(make('tools/call',{name:'list_documents',arguments:{}},{headers:{'Mcp-Name':'list_documents','oai-authenticated-user-id':'denied'}}),ctx);assert.equal(response.status,403);assert.equal(touches,0);
});

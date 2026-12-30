import test from 'node:test';
import assert from 'node:assert/strict';
import {handleWebDocuments} from './documents.mjs';

const origin='https://editor.example';
const secret='0123456789abcdef0123456789abcdef0123456789abcdef';
let now=1_760_000_000_000;
let records=new Map();
const bucket={
 async put(key,body,opts){if(records.has(key))return null;const bytes=Uint8Array.from(body);records.set(key,{bytes,metadata:opts.customMetadata});return {etag:'etag'}},
 async get(key){const o=records.get(key);if(!o)return null;return {body:true,size:o.bytes.length,customMetadata:o.metadata,arrayBuffer:async()=>o.bytes.slice().buffer}},
 async list({prefix}){return {objects:[...records].filter(([key])=>key.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,customMetadata:v.metadata,uploaded:'2026-01-01'})),truncated:false}}
};
let parsed=0,freed=0;
class FakeDoc {constructor(bytes){if(bytes.at(-1)!==42)throw Error('bad file');parsed++}pageCount(){return 1}free(){freed++}}
const ctx=(identity='alice', extra={})=>({identity,origin,bucket,csrfSecret:secret,getEngine:async()=>({HwpDocument:FakeDoc}),now:()=>now,authorizeUser:async()=>true,...extra});
const ole=Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1,42]);
const req=(path,options={})=>new Request(origin+path,options);
async function run(identity,path,options={},extra={}) {const res=await handleWebDocuments(req(path,options),ctx(identity,extra));return {status:res.status,headers:res.headers,data:await res.json()}}
async function account(identity='alice'){return (await run(identity,'/api/documents/account')).data}
const tagged=tag=>({'x-expected-account':tag});
const post=(tag,token,body,extra={})=>({method:'POST',headers:{...tagged(tag),origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-csrf-token':token,...extra},body:JSON.stringify(body)});
let alice,bob,id;

test('unrelated path is not handled',async()=>assert.equal(await handleWebDocuments(req('/other'),ctx()),null));
test('fails closed on invalid server configuration or absent identity',async()=>{assert.equal((await run('alice','/api/documents/account',{}, {csrfSecret:'short'})).status,503);assert.equal((await run(null,'/api/documents/account')).status,401)});
test('authenticated account returns uncacheable opaque tag and token',async()=>{const a=await run('alice','/api/documents/account');assert.equal(a.status,200);assert.match(a.headers.get('cache-control'),/no-store/);assert.equal(a.headers.get('access-control-allow-origin'),null);assert.match(a.data.accountTag,/^[0-9a-f]{64}$/);assert.ok(a.data.csrfToken);alice=a.data;bob=await account('bob');assert.notEqual(alice.accountTag,bob.accountTag)});
test('requires current server-derived account tag',async()=>{assert.equal((await run('alice','/api/documents')).status,409);assert.equal((await run('bob','/api/documents',{headers:tagged(alice.accountTag)})).status,409)});
test('rejects CSRF attacks before parsing or writing',async()=>{const body={name:'a.hwp',data_base64:ole.toString('base64')};for(const options of [post(alice.accountTag,alice.csrfToken,body,{origin:'https://evil.example'}),post(alice.accountTag,alice.csrfToken,body,{'sec-fetch-site':'cross-site'}),post(alice.accountTag,'not-a-token',body),post(bob.accountTag,alice.csrfToken,body)]){const who=options.headers['x-expected-account']===bob.accountTag?'bob':'alice';assert.equal((await run(who,'/api/documents/copies',options)).status,403)}assert.equal(records.size,0)});
test('rejects expired and tampered tokens',async()=>{const body={name:'a.hwp',data_base64:ole.toString('base64')};assert.equal((await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken.slice(0,-1)+'x',body))).status,403);now+=31*60*1000;assert.equal((await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,body))).status,403);now-=31*60*1000});
test('valid copy is stored using same user prefix and UUID scheme as MCP',async()=>{const r=await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,{name:'시험.hwp',data_base64:ole.toString('base64')}));assert.equal(r.status,201);id=r.data.documentId;assert.match(id,/^[0-9a-f-]{36}$/);assert.ok(records.has(`users/${alice.accountTag}/documents/${id}`));assert.equal(parsed,1);assert.equal(freed,1)});
test('lists and reads own copy, but another account cannot list or read it',async()=>{const own=await run('alice','/api/documents',{headers:tagged(alice.accountTag)});assert.equal(own.data.documents[0].documentId,id);const read=await run('alice','/api/documents/'+id,{headers:tagged(alice.accountTag)});assert.equal(read.data.name,'시험.hwp');assert.equal(read.data.data_base64,ole.toString('base64'));const list=await run('bob','/api/documents',{headers:tagged(bob.accountTag)});assert.deepEqual(list.data.documents,[]);assert.equal((await run('bob','/api/documents/'+id,{headers:tagged(bob.accountTag)})).status,404)});
test('denies forged identity headers when trusted context has no identity',async()=>{const r=await run(null,'/api/documents/account',{headers:{'oai-authenticated-user-id':'alice'}});assert.equal(r.status,401)});
test('rejects bad data, file magic and invalid names without write',async()=>{const n=records.size;for(const body of [{name:'../evil.hwp',data_base64:ole.toString('base64')},{name:'a.hwpx',data_base64:ole.toString('base64')},{name:'a.hwp',data_base64:'%%%'},{name:'a.hwp',data_base64:Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1,0]).toString('base64')}])assert.notEqual((await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,body))).status,201);assert.equal(records.size,n)});
test('rejects non-JSON, oversized bodies and suspicious account ids',async()=>{const body={name:'a.hwp',data_base64:ole.toString('base64')};assert.equal((await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,body,{'content-type':'text/plain'}))).status,400);assert.equal((await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,body,{'content-length':'9000000'}))).status,413);assert.equal((await run('alice','/api/documents/not-a-uuid',{headers:tagged(alice.accountTag)})).status,404)});
test('copies never overwrite an existing original',async()=>{const old=records.get(`users/${alice.accountTag}/documents/${id}`).bytes.slice();const r=await run('alice','/api/documents/copies',post(alice.accountTag,alice.csrfToken,{name:'새 사본.hwp',data_base64:ole.toString('base64')}));assert.equal(r.status,201);assert.notEqual(r.data.documentId,id);assert.deepEqual(records.get(`users/${alice.accountTag}/documents/${id}`).bytes,old)});

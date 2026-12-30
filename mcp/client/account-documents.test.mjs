import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountDocuments,AccountDocumentError} from './account-documents.mjs';
const ALICE='a'.repeat(64), BOB='b'.repeat(64);
const FIRST='11111111-1111-4111-8111-111111111111', SECOND='22222222-2222-4222-8222-222222222222';
function setup(){
  let account=ALICE, creates=[], loads=[], calls=[];
  const api={
    async account(){ return account ? {authenticated:true,accountTag:account}: {authenticated:false}; },
    async list({expectedAccountTag}) {calls.push(['list',expectedAccountTag]); if(expectedAccountTag!==account) throw Error('mismatch'); return {accountTag:account,documents:[{documentId:FIRST,name:'과제.hwp'}],nextCursor:null}},
    async read({expectedAccountTag,documentId}){ calls.push(['read',expectedAccountTag]); if(expectedAccountTag!==account)throw Error('mismatch');return {accountTag:account,documentId,name:'과제.hwp',bytes:new Uint8Array([1,2,3])} },
    async createCopy({expectedAccountTag,name,bytes}){ if(expectedAccountTag!==account)throw Error('mismatch');creates.push({expectedAccountTag,name,bytes});return {accountTag:account,documentId:SECOND,name} }
  };
  const editor={async loadFile(bytes,name,opts){loads.push({bytes,name,opts});return {pageCount:1}},async exportHwp(){return new Uint8Array([4,5])},async exportHwpx(){return new Uint8Array([6,7])}};
  const client=createAccountDocuments({api,editor});
  return {client,api,editor,creates,loads,calls,setAccount:v=>{account=v}};
}
const code = expected => e => e instanceof AccountDocumentError && e.code === expected;
test('anonymous connect is refused without making file requests',async()=>{const x=setup();x.setAccount(null);await assert.rejects(x.client.connect(),code('AUTH_REQUIRED'));assert.equal(x.client.state().connected,false);assert.equal(x.calls.length,0)});
test('open validates account and leaves unsaved-work confirmation enabled',async()=>{const x=setup();await x.client.connect();const result=await x.client.open(FIRST);assert.equal(result.pageCount,1);assert.deepEqual(x.loads[0].opts,{suppressDialogs:false});assert.deepEqual([...x.loads[0].bytes],[1,2,3]);assert.equal(x.client.state().current.name,'과제.hwp')});
test('only new copy is created, with format chosen by extension',async()=>{const x=setup();await x.client.connect();await x.client.open(FIRST);let saved=await x.client.saveCopy('수정.hwpx');assert.equal(saved.documentId,SECOND);assert.deepEqual([...x.creates[0].bytes],[6,7]);assert.equal(x.creates[0].expectedAccountTag,ALICE);assert.equal(x.client.state().current.name,'수정.hwpx')});
test('account switch before request prevents reading or uploading',async()=>{const x=setup();await x.client.connect();x.setAccount(BOB);await assert.rejects(x.client.open(FIRST),code('ACCOUNT_CHANGED'));assert.equal(x.calls.length,0);assert.equal(x.loads.length,0);assert.equal(x.client.state().connected,false)});
test('account change while a download is in flight never passes data into editor',async()=>{const x=setup();await x.client.connect();x.api.read=async ({documentId})=>{x.setAccount(BOB);return {accountTag:ALICE,documentId,name:'과제.hwp',bytes:new Uint8Array([1])}};await assert.rejects(x.client.open(FIRST),code('ACCOUNT_CHANGED'));assert.equal(x.loads.length,0)});
test('server must check expectedAccountTag, even if account changes during export',async()=>{const x=setup();await x.client.connect();x.editor.exportHwp=async()=>{x.setAccount(BOB);return new Uint8Array([1])};await assert.rejects(x.client.saveCopy('새 문서.hwp'),code('ACCOUNT_CHANGED'));assert.equal(x.creates.length,0)});
test('session change after creation returns unknown outcome, not false success',async()=>{const x=setup();await x.client.connect();x.api.createCopy=async({name})=>{x.setAccount(BOB);return {accountTag:ALICE,documentId:SECOND,name}};await assert.rejects(x.client.saveCopy('새 문서.hwp'),code('SAVE_OUTCOME_UNKNOWN'));assert.equal(x.client.state().connected,false)});
test('canceled editor open leaves current association intact',async()=>{const x=setup();await x.client.connect();await x.client.open(FIRST);x.editor.loadFile=async()=>({cancelled:true});await assert.rejects(x.client.open(SECOND),code('OPEN_CANCELLED'));assert.equal(x.client.state().current.documentId,FIRST)});
test('invalid filenames, IDs and empty exported documents are rejected',async()=>{const x=setup();await x.client.connect();await assert.rejects(x.client.open('../x'),code('INVALID_ID'));await assert.rejects(x.client.saveCopy('../bad.hwp'),code('INVALID_NAME'));x.editor.exportHwp=async()=>new Uint8Array();await assert.rejects(x.client.saveCopy('empty.hwp'),code('INVALID_FILE'));assert.equal(x.creates.length,0)});
test('disconnect while request is in flight prevents disclosure to editor',async()=>{const x=setup();await x.client.connect();let resolve;x.api.read=({documentId})=>new Promise(r=>{resolve=()=>r({accountTag:ALICE,documentId,name:'과제.hwp',bytes:new Uint8Array([1])})});const action=x.client.open(FIRST);await new Promise(r=>setTimeout(r,0));x.client.disconnect();resolve();await assert.rejects(action,code('ACCOUNT_CHANGED'));assert.equal(x.loads.length,0)});
test('concurrent operations are blocked',async()=>{const x=setup();await x.client.connect();let resolve;x.api.list=()=>new Promise(r=>{resolve=()=>r({accountTag:ALICE,documents:[],nextCursor:null})});const action=x.client.list();await new Promise(r=>setTimeout(r,0));await assert.rejects(x.client.list(),code('BUSY'));resolve();await action});

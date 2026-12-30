import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {beginSave} from '../public/rhwp/save-fence.mjs';
const root=new URL('../public/rhwp/',import.meta.url),source=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(p=>readFile(new URL('assets/'+p,root))))) });
function between(a,b){let i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,`missing ${a}`);return source.slice(i,j)}
const code=between('function nw(e){','function rw(e,t){')+between('async function dw(e,t,n,r,i,a){','function fw(e,t,n,r){')+between('function fw(e,t,n,r){','function mw(')+between('function hw(e,t){','async function gw(')+between('async function vw(e,t){','function yw(')+between('async function bw(e){','function Cw(')+between('function nl(e,t){','var al=new Map');
class Bus{map=new Map;on(k,f){const v=this.map.get(k)??new Set;v.add(f);this.map.set(k,v);return()=>v.delete(f)}emit(k){for(const f of this.map.get(k)??[])f()}}
function setup(format='hwp',method='fallback'){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'원본😀 내용');const alerts=[],loss=[],bus=new Bus,state={dirty:true,markDirty(){this.dirty=true},markClean(){this.dirty=false},isDirty(){return this.dirty}},original={name:'원본.hwp'};
 const wasm={documentGeneration:1,fileName:'원본.hwp',currentFileHandle:original,recoveryCipher:null,requiresPasswordForSave:false,getSourceFormat:()=>format,setRecoveryCipher(){}};
 const editor={wasm,eventBus:bus,documentState:state,refreshDocumentStatus(){},getContext:()=>({hasDocument:true,isDirty:state.isDirty()})};let requested=0,blob=null;
 const cx=vm.createContext({DOMException,Blob,window:{},console:{warn(){},error(){}},__rhwpBeginSave:e=>beginSave(e,m=>alerts.push(m)),__styleSave:async()=>null,CC:()=>[],OC:()=>'.'+format,
  MC:async()=>({method,handle:method==='file-system'?{name:'saved.'+format}:null,fileName:'saved.'+format}),
  document:{createElement:()=>({click(){requested++}})},URL:{createObjectURL(b){blob=b;return 'blob:test'},revokeObjectURL(){}},setTimeout(){},
  _w:async()=>({fileName:'다른이름.'+format,password:null}),iw(){},ow:()=>({blob:new Blob([doc[format==='hwp'?'exportHwp':'exportHwpx']()]),contentLoss:null}),
  sw:x=>loss.push(x),YC:async()=>{},ES(){},wS(){},yw:(_e,err)=>{throw err},jS:()=>({format,forceSaveAs:false,suggestedName:'원본.'+format}),AS:()=>false,lw:()=>true,aw:async()=>format,b:{create:async()=>null},cw:x=>x,kS:x=>x,LS:async()=>null,gw:async()=> '원본.'+format,zS:async()=> 'save'});
 vm.runInContext(code,cx);return {doc,editor,state,wasm,original,alerts,getBlob:()=>blob,getRequests:()=>requested,cx};
}
for(const format of ['hwp','hwpx']){
 test(`${format} download initiation never proves storage or marks edits clean`,async()=>{const s=setup(format);try{assert.equal(await s.cx.bw(s.editor),'cancelled');assert.equal(s.getRequests(),1);assert.equal(s.state.dirty,true);assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.wasm.fileName,'원본.hwp');assert.match(s.alerts[0],/다운로드/);const reopened=new engine.HwpDocument(new Uint8Array(await s.getBlob().arrayBuffer()));try{assert.match(JSON.parse(reopened.getTextFileUnicode()),/원본😀 내용/)}finally{reopened.free()}await s.cx.bw(s.editor);assert.equal(s.getRequests(),2);assert.equal(s.state.dirty,true)}finally{s.doc.free()}});
 test(`${format} download save-as does not rebind the original document or mark clean`,async()=>{const s=setup(format);try{await s.cx.vw(s.editor,format);assert.equal(s.getRequests(),1);assert.equal(s.wasm.fileName,'원본.hwp');assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.state.dirty,true);assert.match(s.alerts[0],/다운로드/)}finally{s.doc.free()}});
 test(`${format} unconfirmed download cannot dismiss the unsaved-document prompt`,async()=>{const s=setup(format);try{assert.equal(await s.cx.Sw(s.editor),false);assert.equal(s.getRequests(),1);assert.equal(s.state.dirty,true)}finally{s.doc.free()}});
 test(`${format} confirmed file-system write still marks the document clean`,async()=>{const s=setup(format,'file-system');try{assert.equal(await s.cx.bw(s.editor),'saved');assert.equal(s.state.dirty,false);assert.equal(s.getRequests(),0);assert.equal(s.alerts.length,0)}finally{s.doc.free()}});
 test(`${format} confirmed file-system save-as still rebinds the file and marks clean`,async()=>{const s=setup(format,'file-system');try{await s.cx.vw(s.editor,format);assert.equal(s.state.dirty,false);assert.equal(s.wasm.fileName,'saved.'+format);assert.notEqual(s.wasm.currentFileHandle,s.original);assert.equal(s.getRequests(),0)}finally{s.doc.free()}});
 test(`${format} saving a clean existing document as a download does not falsely mark it dirty`,async()=>{const s=setup(format);try{s.state.dirty=false;await s.cx.vw(s.editor,format);assert.equal(s.getRequests(),1);assert.equal(s.state.dirty,false);assert.equal(s.wasm.currentFileHandle,s.original);assert.match(s.alerts[0],/저장 상태는 바뀌지 않았습니다/)}finally{s.doc.free()}});
 test(`${format} a new document remains unsaved when download completion is unknown`,async()=>{const s=setup(format);try{s.state.dirty=false;s.wasm.isNewDocument=true;await s.cx.vw(s.editor,format);assert.equal(s.getRequests(),1);assert.equal(s.state.dirty,true);assert.match(s.alerts[0],/저장되지 않은 상태/)}finally{s.doc.free()}});
}

test('blocked download preserves document and handle and reports error',async()=>{
 const s=setup();try{let error=null;s.cx.document.createElement=()=>({click(){throw new Error('blocked')}});s.cx.yw=(_where,e)=>{error=e};assert.equal(await s.cx.bw(s.editor),'failed');assert.match(error.message,/blocked/);assert.equal(s.state.dirty,true);assert.equal(s.wasm.fileName,'원본.hwp');assert.equal(s.wasm.currentFileHandle,s.original)}finally{s.doc.free()}
});
test('failed native filesystem write falls back without marking the original saved',async()=>{
 const s=setup('hwp','file-system');try{s.cx.MC=async()=>{throw new Error('denied')};assert.equal(await s.cx.bw(s.editor),'cancelled');assert.equal(s.getRequests(),1);assert.match(s.alerts[0],/다운로드/);assert.equal(s.state.dirty,true);assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.wasm.fileName,'원본.hwp')}finally{s.doc.free()}
});
test('unconfirmed encrypted save-as keeps original encryption and releases temporary cipher',async()=>{
 const s=setup();try{let disposed=0;const cipher={dispose(){disposed++}};s.cx._w=async()=>({fileName:'보호.hwp',password:'암호'});s.cx.b={create:async()=>cipher};await s.cx.vw(s.editor,'hwp');assert.equal(disposed,1);assert.equal(s.wasm.requiresPasswordForSave,false);assert.equal(s.wasm.recoveryCipher,null);assert.equal(s.wasm.fileName,'원본.hwp');assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.state.dirty,true)}finally{s.doc.free()}
});
test('unconfirmed download during newer edit never marks changed document clean',async()=>{
 const s=setup();try{s.cx.MC=async()=>{s.editor.eventBus.emit('document-mutated');return {method:'fallback',fileName:'원본.hwp'}};assert.equal(await s.cx.bw(s.editor),'cancelled');assert.equal(s.state.dirty,true);assert.match(s.alerts[0],/추가 변경/)}finally{s.doc.free()}
});
test('document swap during fallback never clears new document state or rebinds name',async()=>{
 const s=setup();try{let error=null;s.cx.MC=async()=>{s.wasm.documentGeneration++;return {method:'fallback',fileName:'원본.hwp'}};s.cx.yw=(_where,e)=>{error=e};assert.equal(await s.cx.bw(s.editor),'failed');assert.match(error.message,/DOCUMENT_CHANGED/);assert.equal(s.getRequests(),0);assert.equal(s.state.dirty,true);assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.wasm.fileName,'원본.hwp')}finally{s.doc.free()}
});
test('explicit discard remains available when download confirmation is unavailable',async()=>{
 const s=setup();try{s.cx.zS=async()=>'discard';assert.equal(await s.cx.Sw(s.editor),true);assert.equal(s.getRequests(),0);assert.equal(s.state.dirty,true)}finally{s.doc.free()}
});
test('user cancellation of filesystem picker never initiates a download or clears edits',async()=>{
 const s=setup('hwpx','file-system');try{s.cx.MC=async()=>{throw new DOMException('cancel','AbortError')};assert.equal(await s.cx.bw(s.editor),'cancelled');assert.equal(s.getRequests(),0);assert.equal(s.state.dirty,true);assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.wasm.fileName,'원본.hwp')}finally{s.doc.free()}
});
test('protected HWPX fallback downloads only the guarded copy name and stays dirty',async()=>{
 const s=setup('hwpx');try{let chosen='',clicked=0,calls=0;s.cx.__styleSave=async()=>({method:'fallback',protectedName:true,fileName:'안전한 사본.hwpx'});s.cx.MC=async()=>{calls++;throw new Error('guard bypass')};s.cx.document.createElement=()=>({set download(v){chosen=v},click(){clicked++}});assert.equal(await s.cx.bw(s.editor),'cancelled');assert.equal(calls,0);assert.equal(clicked,1);assert.equal(chosen,'안전한 사본.hwpx');assert.equal(s.state.dirty,true);assert.equal(s.wasm.currentFileHandle,s.original);assert.equal(s.wasm.fileName,'원본.hwp')}finally{s.doc.free()}
});

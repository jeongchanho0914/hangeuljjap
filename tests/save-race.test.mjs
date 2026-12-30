import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {beginSave} from '../public/rhwp/save-fence.mjs';

const source=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
function between(start,end){const i=source.indexOf(start),j=source.indexOf(end,i+start.length);assert.ok(i>=0&&j>i,`missing ${start}`);return source.slice(i,j)}
const code=between('async function rl(', 'var al=new Map')
  +between('function fw(', 'function mw(')
  +between('async function vw(', 'function yw(')
  +between('async function bw(', 'async function xw(')
  +between('async function xw(', 'async function Sw(')
  +between('async function Sw(', 'function Cw(');
class Bus{listeners=new Map();on(name,fn){const set=this.listeners.get(name)??new Set;set.add(fn);this.listeners.set(name,set);return()=>set.delete(fn)}emit(name){for(const fn of this.listeners.get(name)??[])fn()}}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
class MockDoc {
 constructor(bytes){this.text=new TextDecoder().decode(bytes)}
 setCaretPosition(){} free(){}
 report(format){const bytes=new TextEncoder().encode(this.text);return {contentLoss:()=>JSON.stringify({outputFormat:format,count:0}),takeBytes:()=>Uint8Array.from(bytes),free(){}}}
 exportHwpWithReport(){return this.report('hwp')} exportHwpxWithReport(){return this.report('hwpx')}
}
function setup({format='hwp',nameChoice=null,writeChoice=null,writeError=null}={}){
 const bus=new Bus,alerts=[],errors=[],writes=[],fileName='문서.'+format;let chooser=0,write=writeChoice??deferred();
 const doc={dirty:true,markDirty(){this.dirty=true},markClean(){this.dirty=false},isDirty(){return this.dirty}};
 const raw=new MockDoc(new TextEncoder().encode('OLD'));
 const wasm={documentGeneration:1,fileName,getSourceFormat:()=>format,currentFileHandle:null,recoveryCipher:null,requiresPasswordForSave:false,setRecoveryCipher(){},borrowDocumentHandle:()=>raw};
 Object.defineProperty(wasm,'text',{get:()=>raw.text,set:value=>{raw.text=value}});
 const editor={wasm,eventBus:bus,documentState:doc,refreshDocumentStatus(){},getContext:()=>({hasDocument:true,isDirty:doc.isDirty()})};
 const context=vm.createContext({__rhwpBeginSave:e=>beginSave(e,m=>alerts.push(m)),
  _w:async()=>{chooser++;return nameChoice?await nameChoice.promise:{fileName,password:null}},
  iw:()=>{},ow:e=>({blob:e.wasm.text,contentLoss:null}),dw:async(_e,_fmt,blob)=>{writes.push(blob);if(writeError)throw writeError;return await write.promise},
  nl:()=>{},sw:()=>{},YC:async()=>{},ES:()=>{},wS:()=>{},yw:(_op,e)=>errors.push(String(e)),
  jS:()=>({format,forceSaveAs:false,suggestedName:fileName}),AS:()=>false,lw:()=>true,aw:async()=>format,
  b:{create:async()=>null},cw:x=>x,kS:x=>x,LS:async()=>null,gw:async()=>fileName,hw:(blob,name)=>writes.push({download:blob,name}),
  zS:async()=> 'save',});
 vm.runInContext(code,context);
 return {editor,bus,doc,alerts,errors,writes,context,write,chooser:()=>chooser};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const result=()=>({method:'file-system',handle:{},fileName:'문서.hwp'});
for(const action of ['save','save-as'])test(`${action}: newer edits remain dirty after the older bytes are written`,async()=>{
 const s=setup(),p=action==='save'?s.context.bw(s.editor):s.context.vw(s.editor,'hwp');await tick();assert.deepEqual(s.writes,['OLD']);
 s.editor.wasm.text='NEW';s.doc.markDirty();s.bus.emit('document-mutated');s.write.resolve(result());const answer=await p;
 assert.equal(s.editor.wasm.text,'NEW');assert.equal(s.doc.isDirty(),true);assert.match(s.alerts[0],/추가 변경/);if(action==='save')assert.equal(answer,'cancelled');
});
test('save-before-opening does not discard a newer edit',async()=>{
 const s=setup(),p=s.context.Sw(s.editor);await tick();s.editor.wasm.text='NEW';s.doc.markDirty();s.bus.emit('document-changed');s.write.resolve(result());assert.equal(await p,false);assert.equal(s.doc.isDirty(),true);
});
test('without subsequent edits a successful save is clean',async()=>{const s=setup(),p=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await p,'saved');assert.equal(s.doc.isDirty(),false);assert.deepEqual(s.alerts,[])});
test('an edit triggered synchronously by a clean-state observer remains dirty',async()=>{
 const s=setup();s.doc.markClean=function(){this.dirty=false;s.editor.wasm.text='NEW';this.markDirty();s.bus.emit('document-mutated')};
 const p=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await p,'cancelled');assert.equal(s.editor.wasm.text,'NEW');assert.equal(s.doc.isDirty(),true);assert.match(s.alerts[0],/추가 변경/);
});
test('edits before capture are included in the saved bytes',async()=>{const choice=deferred(),s=setup({nameChoice:choice}),p=s.context.vw(s.editor,'hwp');await tick();s.editor.wasm.text='NEW';s.bus.emit('document-mutated');choice.resolve({fileName:'문서.hwp',password:null});await tick();assert.deepEqual(s.writes,['NEW']);s.write.resolve(result());await p;assert.equal(s.doc.isDirty(),false);assert.deepEqual(s.alerts,[])});
test('concurrent save and save-as are rejected before a second file write',async()=>{const s=setup(),p=s.context.bw(s.editor);await tick();assert.equal(await s.context.bw(s.editor),'cancelled');await s.context.vw(s.editor,'hwp');assert.equal(s.chooser(),0);assert.deepEqual(s.writes,['OLD']);assert.equal(s.alerts.length,2);s.write.resolve(result());assert.equal(await p,'saved');const second=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await second,'saved')});
test('cancelled picker and failed write retain dirty state and release the lock',async()=>{for(const mode of ['cancel','error']){const s=setup({writeError:mode==='error'?Error('I/O'):null}),p=s.context.bw(s.editor);await tick();if(mode==='cancel')s.write.resolve('cancelled');assert.equal(await p,mode==='error'?'failed':'cancelled');assert.equal(s.doc.isDirty(),true);const again=s.context.bw(s.editor);await tick();if(mode==='error')assert.equal(await again,'failed');else assert.equal(await again,'cancelled')}});
test('save-as cancellation releases the lock and never writes a file',async()=>{const choice=deferred(),s=setup({nameChoice:choice}),p=s.context.vw(s.editor,'hwp');choice.resolve(null);await p;assert.deepEqual(s.writes,[]);assert.equal(s.doc.isDirty(),true);const next=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await next,'saved')});
test('password cancellation or encryption preparation failure does not write or clear edits',async()=>{for(const mode of ['cancel','error']){const s=setup();s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=>mode==='cancel'?null:'pass';if(mode==='error')s.context.b.create=async()=>{throw Error('cipher failed')};assert.equal(await s.context.bw(s.editor),mode==='cancel'?'cancelled':'failed');assert.deepEqual(s.writes,[]);assert.equal(s.doc.isDirty(),true);s.editor.wasm.requiresPasswordForSave=false;const next=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await next,'saved')}});
for(const action of ['save','save-as'])test(`${action}: deferred pagination is flushed after waiting for encryption`,async()=>{
 const s=setup(),gate=deferred(),cipher={dispose(){}};let pending=false,flushes=0,exportPending=null;
 s.context.iw=()=>{flushes++;pending=false};s.context.ow=()=>{exportPending=pending;return {blob:'OLD',contentLoss:null}};
 s.context.b.create=()=>gate.promise;s.context.LS=async()=> 'pass';s.context._w=async()=>({fileName:'문서.hwp',password:'pass'});s.editor.wasm.requiresPasswordForSave=true;
 const p=action==='save'?s.context.bw(s.editor):s.context.vw(s.editor,'hwp');await tick();pending=true;s.doc.markDirty();s.bus.emit('document-mutated');gate.resolve(cipher);await tick();
 assert.equal(exportPending,false);assert.equal(flushes,2);s.write.resolve(result());await p;assert.equal(s.doc.isDirty(),false);
});
test('pagination failure after waiting prevents export and retains edits',async()=>{
 const s=setup(),gate=deferred();let flushes=0;s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=> 'pass';s.context.b.create=()=>gate.promise;
 s.context.iw=()=>{if(++flushes===2)throw Error('pagination pending')};s.context.ow=()=>assert.fail('must not export');const p=s.context.bw(s.editor);await tick();gate.resolve({dispose(){}});
 assert.equal(await p,'failed');assert.equal(s.doc.isDirty(),true);assert.deepEqual(s.writes,[]);assert.ok(s.errors.some(x=>x.includes('pagination pending')));
});
test('document replacement during write never marks the new document clean',async()=>{const s=setup(),p=s.context.bw(s.editor);await tick();s.editor.wasm.documentGeneration=2;s.editor.wasm.text='OTHER';s.bus.emit('document-swapped');s.doc.markDirty();s.write.resolve(result());assert.equal(await p,'failed');assert.equal(s.doc.isDirty(),true);assert.equal(s.editor.wasm.text,'OTHER');assert.ok(s.errors.some(x=>x.includes('DOCUMENT_CHANGED_DURING_SAVE')))});
test('document replacement during fallback name prompt does not rename the new document',async()=>{
 const s=setup(),name=deferred(),originalHandle={newDocument:true};s.editor.wasm.isNewDocument=true;s.context.gw=()=>name.promise;
 const p=s.context.bw(s.editor);await tick();s.write.resolve({method:'fallback'});await tick();
 s.editor.wasm.documentGeneration=2;s.editor.wasm.fileName='다른 문서.hwp';s.editor.wasm.currentFileHandle=originalHandle;s.bus.emit('document-swapped');name.resolve('이전 문서.hwp');
 assert.equal(await p,'failed');assert.equal(s.editor.wasm.fileName,'다른 문서.hwp');assert.equal(s.editor.wasm.currentFileHandle,originalHandle);assert.deepEqual(s.writes,['OLD']);
});
test('download fallback keeps later edits dirty and prevents save-before-open',async()=>{const s=setup(),p=s.context.Sw(s.editor);await tick();s.editor.wasm.text='NEW';s.doc.markDirty();s.bus.emit('document-mutated');s.write.resolve({method:'fallback'});assert.equal(await p,false);assert.equal(s.doc.isDirty(),true);assert.deepEqual(s.writes,['OLD',{download:'OLD',name:'문서.hwp'}]);assert.match(s.alerts[0],/다시 저장/)});
test('save-as download fallback preserves subsequent formatting changes',async()=>{const s=setup(),p=s.context.vw(s.editor,'hwp');await tick();s.doc.markDirty();s.bus.emit('document-changed');s.write.resolve({method:'fallback'});await p;assert.equal(s.doc.isDirty(),true);assert.deepEqual(s.writes,['OLD',{download:'OLD',name:'문서.hwp'}]);assert.match(s.alerts[0],/추가 변경/)});
test('save protection uses the real editor event bus and releases every subscription',()=>{
 const from=source.indexOf('kl=class{handlers=new Map;'),to=source.indexOf(',Al=[',from);assert.ok(from>=0&&to>from);
 const context=vm.createContext({console});vm.runInContext('var '+source.slice(from,to)+';',context);const bus=new context.kl,alerts=[];
 const documentState={dirty:true,markDirty(){this.dirty=true},markClean(){this.dirty=false}},service={eventBus:bus,documentState,wasm:{documentGeneration:1}};
 const ticket=beginSave(service,x=>alerts.push(x));ticket.capture();bus.emit('document-mutated','text');assert.equal(ticket.markClean('save'),false);assert.equal(documentState.dirty,true);
 ticket.close();assert.equal([...bus.handlers.values()].reduce((n,set)=>n+set.size,0),0);assert.equal(alerts.length,1);
});
test('different service wrappers for the same document cannot save concurrently',()=>{
 const a=setup(),alias={...a.editor};const ticket=beginSave(a.editor);const alerts=[];assert.equal(beginSave(alias,x=>alerts.push(x)),null);assert.match(alerts[0],/이미 저장/);ticket.close();const after=beginSave(alias);after.close();
});
test('protected save with newer edits reschedules actual automatic recovery',async()=>{
 const s=setup(),cx=vm.createContext({console,setTimeout,clearTimeout,wP:x=>x,SP:(x,d)=>typeof x==='string'?x:d,xP:600000,bP:10000,mP:()=> 'draft-test'});
 const ix=source.indexOf('WN=class{dirty=!1'),iy=source.indexOf(';function GN(',ix);assert.ok(ix>=0&&iy>ix);vm.runInContext('var '+source.slice(ix,iy)+';',cx);
 const jx=source.indexOf('CP=class{storageTail='),jy=source.indexOf(';function wP(',jx);assert.ok(jx>=0&&jy>jx);vm.runInContext('var '+source.slice(jx,jy)+';',cx);
 const deletes=[],doc=new cx.WN(s.bus),autosave=new cx.CP({exportBytes:()=>new Uint8Array([1]),idFactory:()=> 'draft-test',store:{saveDraft:async()=>{},deleteDraft:async id=>deletes.push(id)},logger:{debug(){},warn(){}}});
 autosave.connect(s.bus);await autosave.beginDocument({fileName:'doc.hwp',sourceFormat:'hwp'});doc.markDirty('initial');s.editor.documentState=doc;
 s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=> 'pass';const cipher={dispose(){}};s.context.b.create=async()=>cipher;s.editor.wasm.setRecoveryCipher=c=>{s.editor.wasm.recoveryCipher=c;void autosave.discardCurrentDraft('protection-changed')};
 try{const p=s.context.bw(s.editor);await tick();s.bus.emit('document-mutated','user-edit');assert.ok(autosave.idleTimer);s.write.resolve(result());assert.equal(await p,'cancelled');await tick();assert.equal(doc.isDirty(),true);assert.ok(autosave.idleTimer);assert.ok(deletes.includes('draft-test'))}finally{autosave.dispose()}
});
test('delayed deletion cannot erase a newer protected automatic recovery',async()=>{
 const s=setup(),cx=vm.createContext({console,setTimeout,clearTimeout,wP:x=>x,SP:(x,d)=>typeof x==='string'?x:d,xP:600000,bP:10000,mP:()=> 'draft-test'});
 const ix=source.indexOf('WN=class{dirty=!1'),iy=source.indexOf(';function GN(',ix);assert.ok(ix>=0&&iy>ix);vm.runInContext('var '+source.slice(ix,iy)+';',cx);
 const jx=source.indexOf('CP=class{storageTail='),jy=source.indexOf(';function wP(',jx);assert.ok(jx>=0&&jy>jx);vm.runInContext('var '+source.slice(jx,jy)+';',cx);
 const gate=deferred(),stored=new Map([['draft-test','old']]),doc=new cx.WN(s.bus);
 const autosave=new cx.CP({exportBytes:()=>new Uint8Array([1]),idFactory:()=> 'draft-test',schedule:{idleEnabled:true,idleDelayMs:5,recoveryEnabled:false,recoveryIntervalMs:600000},store:{saveDraft:async x=>stored.set(x.id,'new'),deleteDraft:async id=>{await gate.promise;stored.delete(id)}},logger:{debug(){},warn(){}}});
 autosave.connect(s.bus);await autosave.beginDocument({fileName:'doc.hwp',sourceFormat:'hwp'});doc.markDirty('initial');s.editor.documentState=doc;
 s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=> 'pass';const cipher={dispose(){}};s.context.b.create=async()=>cipher;s.editor.wasm.setRecoveryCipher=c=>{s.editor.wasm.recoveryCipher=c;void autosave.discardCurrentDraft('protection-changed')};
 try{const p=s.context.bw(s.editor);await tick();s.bus.emit('document-mutated','user-edit');s.write.resolve(result());assert.equal(await p,'cancelled');await new Promise(r=>setTimeout(r,30));assert.equal(stored.get('draft-test'),'old');gate.resolve();await new Promise(r=>setTimeout(r,30));assert.equal(stored.get('draft-test'),'new');assert.equal(doc.isDirty(),true)}finally{gate.resolve();autosave.dispose()}
});
test('newer automatic recovery uses the new protection after delayed cleanup',async()=>{
 const s=setup(),cx=vm.createContext({console,setTimeout,clearTimeout,wP:x=>x,SP:(x,d)=>typeof x==='string'?x:d,xP:600000,bP:10000,mP:()=> 'draft-test'});
 const ix=source.indexOf('WN=class{dirty=!1'),iy=source.indexOf(';function GN(',ix);assert.ok(ix>=0&&iy>ix);vm.runInContext('var '+source.slice(ix,iy)+';',cx);
 const jx=source.indexOf('CP=class{storageTail='),jy=source.indexOf(';function wP(',jx);assert.ok(jx>=0&&jy>jx);vm.runInContext('var '+source.slice(jx,jy)+';',cx);
 const gate=deferred(),stored=new Map(),doc=new cx.WN(s.bus);
 const autosave=new cx.CP({exportBytes:()=>new TextEncoder().encode('new-secret'),idFactory:()=> 'draft-test',schedule:{idleEnabled:true,idleDelayMs:5,recoveryEnabled:false,recoveryIntervalMs:600000},protectDraft:async entry=>{const cipher=s.editor.wasm.recoveryCipher;if(!cipher)throw Error('RECOVERY_LOCKED');return cipher.protect(entry)},store:{saveDraft:async x=>stored.set(x.id,x),deleteDraft:async id=>{await gate.promise;stored.delete(id)}},logger:{debug(){},warn(){}}});
 autosave.connect(s.bus);await autosave.beginDocument({fileName:'doc.hwp',sourceFormat:'hwp'});doc.markDirty('initial');s.editor.documentState=doc;
 s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=> 'pass';const cipher={dispose(){},async protect(entry){return {...entry,data:new Uint8Array([9,8,7]),protection:{encrypted:true}}}};s.context.b.create=async()=>cipher;s.editor.wasm.setRecoveryCipher=c=>{s.editor.wasm.recoveryCipher=c;void autosave.discardCurrentDraft('protection-changed')};
 try{const p=s.context.bw(s.editor);await tick();s.bus.emit('document-mutated','user-edit');s.write.resolve(result());assert.equal(await p,'cancelled');gate.resolve();await new Promise(r=>setTimeout(r,35));const saved=stored.get('draft-test');assert.equal(saved?.protection?.encrypted,true);assert.deepEqual([...saved.data],[9,8,7]);assert.equal(doc.isDirty(),true)}finally{gate.resolve();autosave.dispose()}
});
test('an in-flight older draft, deletion and new draft execute in order',async()=>{
 const s=setup(),cx=vm.createContext({console,setTimeout,clearTimeout,wP:x=>x,SP:(x,d)=>typeof x==='string'?x:d,xP:600000,bP:10000,mP:()=> 'draft-test'});
 const jx=source.indexOf('CP=class{storageTail='),jy=source.indexOf(';function wP(',jx);assert.ok(jx>=0&&jy>jx);vm.runInContext('var '+source.slice(jx,jy)+';',cx);
 const gate=deferred(),stored=new Map(),calls=[];let saveCount=0;
 const autosave=new cx.CP({exportBytes:()=>new Uint8Array([1]),idFactory:()=> 'draft-test',schedule:{idleEnabled:true,idleDelayMs:5,recoveryEnabled:false,recoveryIntervalMs:600000},store:{saveDraft:async x=>{saveCount++;calls.push('save'+saveCount);if(saveCount===1)await gate.promise;stored.set(x.id,saveCount===1?'old':'new')},deleteDraft:async id=>{calls.push('delete');stored.delete(id)}},logger:{debug(){},warn(){}}});
 autosave.connect(s.bus);await autosave.beginDocument({fileName:'doc.hwp',sourceFormat:'hwp'});try{
  const old=autosave.flushNow('old');await tick();const deletion=autosave.discardCurrentDraft('protection-changed');s.bus.emit('document-mutated','new');await new Promise(r=>setTimeout(r,20));gate.resolve();await old;await deletion;await new Promise(r=>setTimeout(r,30));assert.equal(stored.get('draft-test'),'new');assert.equal(calls[0],'save1');assert.ok(calls.indexOf('delete')<calls.lastIndexOf('save2'));
 }finally{gate.resolve();autosave.dispose()}
});
test('HML and oversized outputs still save without content-verification limits',async()=>{
 for(const [format,large] of [['hml',false],['hwp',true]]){const s=setup({format});if(large)s.context.ow=()=>({blob:{size:17*1024*1024},contentLoss:null});const p=s.context.bw(s.editor);await tick();s.write.resolve(result());assert.equal(await p,'saved');assert.equal(s.doc.isDirty(),false);assert.equal(s.alerts.length,0)}
});

const root=new URL('../public/rhwp/',import.meta.url);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,root))))) });
for(const format of ['hwp','hwpx'])test(`real ${format.toUpperCase()} bytes retain old content and newer editor content stays dirty`,async()=>{
 const s=setup({format}),d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'OLD');
 try{
  s.context.ow=()=>({blob:Uint8Array.from(format==='hwp'?d.exportHwp():d.exportHwpx()),contentLoss:null});
  const p=s.context.bw(s.editor);await tick();d.insertText(0,0,3,' NEW');s.doc.markDirty();s.bus.emit('document-mutated');s.write.resolve(result());assert.equal(await p,'cancelled');
  const reopened=new engine.HwpDocument(s.writes[0]);try{assert.equal(JSON.parse(reopened.getTextFileUnicode()),'OLD')}finally{reopened.free()}
  assert.equal(JSON.parse(d.getTextFileUnicode()),'OLD NEW');assert.equal(s.doc.isDirty(),true);
 }finally{d.free()}
});
for(const format of ['hwp','hwpx'])test(`real ${format.toUpperCase()} copy retains table, hyperlinks, memo and picture during a save race`,{skip:!process.env.HWP_TEST_FIXTURE},async()=>{
 const s=setup({format}),d=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9S0AAAAASUVORK5CYII=','base64');
 try{
  const picture=JSON.parse(d.insertPicture(0,2,0,'[]',image,7200,7200,1,1,'png',''));assert.equal(picture.ok,true);
  assert.equal(JSON.parse(d.insertMemo(0,2,1,3,JSON.stringify({author:'test',text:'memo test'}))).ok,true);
  const cell=JSON.parse(d.searchAllText('금융',true,true)).find(hit=>hit.cellContext)?.cellContext;assert.ok(cell);
  const linkSummary=doc=>JSON.parse(doc.getFieldList()).filter(x=>x.fieldType==='hyperlink').map(({fieldId,command,value})=>({fieldId,command,value}));
  const cellText=doc=>doc.getTextInCell(0,cell.parentPara,cell.ctrlIdx,cell.cellIdx,cell.cellPara,0,doc.getCellParagraphLength(0,cell.parentPara,cell.ctrlIdx,cell.cellIdx,cell.cellPara));
  const expected={text:JSON.parse(d.getTextFileUnicode()),links:linkSummary(d),cell:cellText(d)};assert.ok(expected.links.length);
  s.context.ow=()=>({blob:Uint8Array.from(format==='hwp'?d.exportHwp():d.exportHwpx()),contentLoss:null});
  const p=s.context.bw(s.editor);await tick();d.insertText(0,2,0,'추가');s.doc.markDirty();s.bus.emit('document-mutated');s.write.resolve(result());assert.equal(await p,'cancelled');
  const copy=new engine.HwpDocument(s.writes[0]);try{
   assert.equal(JSON.parse(copy.getTextFileUnicode()),expected.text);assert.deepEqual(linkSummary(copy),expected.links);assert.equal(cellText(copy),expected.cell);
   assert.equal(JSON.parse(copy.getMemoList())[0].text,'memo test');assert.deepEqual(Buffer.from(copy.getControlImageData(0,picture.paraIdx,'[]',picture.controlIdx)),image);
  }finally{copy.free()}
  assert.match(JSON.parse(d.getTextFileUnicode()),/추가/);assert.equal(s.doc.isDirty(),true);
 }finally{d.free()}
});
for(const format of ['hwp','hwpx'])test(`encrypted ${format.toUpperCase()} save race retains newer edits and a readable older file`,async()=>{
 const s=setup({format}),d=engine.HwpDocument.createEmpty(),password='local-test-only';d.createBlankDocument();d.insertText(0,0,0,'OLD');
 try{
  s.editor.wasm.requiresPasswordForSave=true;s.context.LS=async()=>password;
  const cipher={dispose(){}};s.context.b.create=async()=>cipher;s.editor.wasm.setRecoveryCipher=c=>{s.editor.wasm.recoveryCipher=c};
  s.context.ow=(_editor,_format,pass)=>({blob:Uint8Array.from(format==='hwp'?d.exportHwpWithPassword(pass):d.exportHwpxWithPassword(pass)),contentLoss:null});
  const p=s.context.bw(s.editor);await tick();d.insertText(0,0,3,' NEW');s.doc.markDirty();s.bus.emit('document-mutated');s.write.resolve(result());assert.equal(await p,'cancelled');assert.equal(s.doc.isDirty(),true);
  const copy=engine.HwpDocument.openWithPassword(s.writes[0],password);try{assert.equal(JSON.parse(copy.getTextFileUnicode()),'OLD')}finally{copy.free()};assert.equal(JSON.parse(d.getTextFileUnicode()),'OLD NEW');
 }finally{d.free()}
});

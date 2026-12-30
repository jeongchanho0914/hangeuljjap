import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const base=new URL('../public/rhwp/',import.meta.url);const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',base),'utf8');
const context=vm.createContext({k:x=>x,aA:()=>0,iA:()=> '#000000',Mj:null,document:{body:{appendChild(el){el.visible=true}}},setTimeout:()=>0,clearTimeout:()=>{},console});
const eqStart=bundle.indexOf('rA=class{'),eqEnd=bundle.indexOf(';function iA(',eqStart);assert.ok(eqStart>=0&&eqEnd>eqStart);vm.runInContext('var '+bundle.slice(eqStart,eqEnd)+';',context);
context.rA.prototype.build=function(){this.overlay={visible:false,remove(){this.visible=false}};this.scriptArea={value:''};this.scriptErrorLabel={textContent:'',style:{}};this.fontSizeInput={value:''};this.colorInput={value:''};this.searchInput={value:''};this.searchResults={style:{}}};
context.rA.prototype.setMode=function(){};context.rA.prototype.hideAutocomplete=function(){};
const commandStart=bundle.indexOf('{id:`insert:equation`,opensDialog:!0'),commandEnd=bundle.indexOf('},{id:`insert:field`',commandStart);assert.ok(commandStart>=0&&commandEnd>commandStart);const command=vm.runInContext('('+bundle.slice(commandStart,commandEnd+1)+')',context);
const snapshotStart=bundle.indexOf('Mm=class{'),snapshotEnd=bundle.indexOf(',Nm=class',snapshotStart);assert.ok(snapshotStart>=0&&snapshotEnd>snapshotStart);vm.runInContext('var '+bundle.slice(snapshotStart,snapshotEnd)+';',context);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',base))).toString('base64'));await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base))))) });
class Bus{map=new Map();on(name,f){const l=this.map.get(name)||[];l.push(f);this.map.set(name,l);return()=>this.map.set(name,(this.map.get(name)||[]).filter(x=>x!==f))}emit(name){for(const f of this.map.get(name)||[])f()}}
function setup(){
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'abcdef');let current=d,mode='normal',allowed=true,deny=false,fail=false;const bus=new Bus(),history=[],pos={sectionIndex:0,paragraphIndex:0,charOffset:3};
 const wasm={documentGeneration:1,borrowDocumentHandle:()=>current,saveSnapshot:()=>current.saveSnapshot(),restoreSnapshot:id=>current.restoreSnapshot(id),discardSnapshot:id=>current.discardSnapshot(id),
  insertEquation(...a){if(fail)throw Error('simulated insertion failure');return JSON.parse(current.insertEquation(...a))},
  getEquationProperties:(s,p,c,cell,cellPara)=>JSON.parse(current.getEquationProperties(s,p,c,cell??-1,cellPara??-1)),
  setEquationProperties:(s,p,c,cell,cellPara,props)=>JSON.parse(current.setEquationProperties(s,p,c,cell??-1,cellPara??-1,JSON.stringify(props))),
 };
 const handler={getPosition:()=>pos,getCursorPosition:()=>pos,canEditHyperlink:()=>allowed,executeOperation(options){if(deny)return;const cmd=new context.Mm(options.operationType,pos,pos,options.operation);try{cmd.execute(wasm);history.push(cmd);bus.emit('document-mutated')}catch{}}};
 const services={wasm,eventBus:bus,getInputHandler:()=>handler,getContext:()=>({hasDocument:!!current,isEditable:mode==='normal',isFormMode:mode==='form'})};context.Mj=null;
 return {d,wasm,bus,services,history,dialog:()=>context.Mj,mode:v=>{mode=v;bus.emit('edit-mode-changed')},deny:v=>deny=v,fail:v=>fail=v,allow:v=>allowed=v,swap(doc){current=doc;wasm.documentGeneration++;bus.emit('document-swapped')}};
}
const controls=d=>JSON.parse(d.getPageControlLayout(0)).controls.filter(x=>x.type==='equation');
const props=(d,ref)=>JSON.parse(d.getEquationProperties(0,ref.paraIdx,ref.controlIdx,-1,-1));

test('opening and cancelling a new equation does not mutate the document or create undo history',()=>{const s=setup();try{const before=controls(s.d);command.execute(s.services);assert.equal(s.dialog().overlay.visible,true);assert.deepEqual(controls(s.d),before);assert.equal(s.history.length,0);s.dialog().hide();assert.deepEqual(controls(s.d),before);assert.equal(s.history.length,0)}finally{s.d.free()}});
test('empty input and a rejected or failed operation leave the document and dialog intact',()=>{const s=setup();try{command.execute(s.services);const dialog=s.dialog();dialog.handleOk();assert.equal(controls(s.d).length,0);assert.match(dialog.scriptErrorLabel.textContent,/입력/);assert.equal(dialog.overlay.visible,true);
 dialog.scriptArea.value='x+y';s.deny(true);dialog.handleOk();assert.equal(controls(s.d).length,0);assert.match(dialog.scriptErrorLabel.textContent,/거절/);assert.equal(dialog.overlay.visible,true);
 s.deny(false);s.fail(true);dialog.handleOk();assert.equal(controls(s.d).length,0);assert.equal(dialog.overlay.visible,true)
 }finally{s.d.free()}});
test('confirm inserts one equation, preserves it in HWP/HWPX, and undo/redo is a single snapshot',()=>{const s=setup();try{command.execute(s.services);const dialog=s.dialog();dialog.scriptArea.value='x+y';dialog.handleOk();assert.equal(dialog.overlay.visible,false);assert.equal(s.history.length,1);let shape=controls(s.d)[0];assert.ok(shape);const ref={paraIdx:shape.paraIdx,controlIdx:shape.controlIdx};assert.equal(props(s.d,ref).script,'x+y');
 for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d[`export${type}`]());try{assert.equal(props(copy,ref).script,'x+y')}finally{copy.free()}}
 s.history[0].undo(s.wasm);s.bus.emit('document-mutated');assert.equal(controls(s.d).length,0);s.history[0].execute(s.wasm);s.bus.emit('document-mutated');assert.equal(props(s.d,ref).script,'x+y')
 }finally{s.d.free()}});
test('changing the document or edit mode while the dialog is open rejects stale insertion',()=>{const s=setup(),other=engine.HwpDocument.createEmpty();other.createBlankDocument();other.insertText(0,0,0,'second');try{
 command.execute(s.services);let dialog=s.dialog();dialog.scriptArea.value='x+y';s.d.insertText(0,0,0,'z');s.bus.emit('document-mutated');dialog.handleOk();assert.equal(controls(s.d).length,0);assert.equal(JSON.parse(s.d.getTextFileUnicode()),'zabcdef');assert.match(dialog.scriptErrorLabel.textContent,/문서나 편집 상태/);dialog.hide();
 command.execute(s.services);dialog=s.dialog();dialog.scriptArea.value='x+y';s.swap(other);dialog.handleOk();assert.equal(controls(other).length,0);assert.match(dialog.scriptErrorLabel.textContent,/문서나 편집 상태/);dialog.hide();
 command.execute(s.services);dialog=s.dialog();dialog.scriptArea.value='x+y';s.mode('form');dialog.handleOk();assert.equal(controls(other).length,0);assert.match(dialog.scriptErrorLabel.textContent,/문서나 편집 상태/)
 }finally{s.d.free();other.free()}});
test('existing equation editing and cancel preserve undo/redo and saved content',()=>{const s=setup();try{
 const ref=JSON.parse(s.d.insertEquation(0,0,2,'a+b',1000,0));assert.equal(ref.ok,true);const dialog=new context.rA(s.wasm,s.bus,s.services);dialog.open(0,ref.paraIdx,ref.controlIdx);dialog.scriptArea.value='c+d';dialog.hide();assert.equal(props(s.d,ref).script,'a+b');
 dialog.open(0,ref.paraIdx,ref.controlIdx);dialog.scriptArea.value='c+d';dialog.handleOk();assert.equal(props(s.d,ref).script,'c+d');assert.equal(s.history.length,1);
 for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d[`export${type}`]());try{assert.equal(props(copy,ref).script,'c+d')}finally{copy.free()}}
 s.history[0].undo(s.wasm);assert.equal(props(s.d,ref).script,'a+b');s.history[0].execute(s.wasm);assert.equal(props(s.d,ref).script,'c+d')
 }finally{s.d.free()}});
test('menu is disabled for form, table and object selections',()=>{assert.equal(command.canExecute({hasDocument:true,isEditable:true}),true);for(const flags of [{isFormMode:true},{inTable:true},{inCellSelectionMode:true},{inPictureObjectSelection:true},{inTableObjectSelection:true},{isEditable:false}])assert.equal(command.canExecute({hasDocument:true,isEditable:true,...flags}),false)});

test('after an insertion succeeds but refresh fails, a warning prevents duplicate insertion',()=>{const s=setup();try{
 let executions=0;const handler=s.services.getInputHandler();handler.executeOperation=options=>{executions++;const pos=handler.getCursorPosition(),cmd=new context.Mm(options.operationType,pos,pos,options.operation);cmd.execute(s.wasm);s.history.push(cmd);s.bus.emit('document-mutated');throw Error('refresh failed')};
 command.execute(s.services);const dialog=s.dialog();dialog.scriptArea.value='x+y';dialog.handleOk();
 assert.equal(controls(s.d).length,1);assert.equal(dialog.overlay.visible,true);assert.match(dialog.scriptErrorLabel.textContent,/추가되었을 수 있지만/);assert.match(dialog.scriptErrorLabel.textContent,/실행 취소/);
 dialog.handleOk();assert.equal(executions,1);assert.equal(controls(s.d).length,1);assert.match(dialog.scriptErrorLabel.textContent,/추가되었을 수 있지만/);
 s.history[0].undo(s.wasm);assert.equal(controls(s.d).length,0);dialog.hide();
 }finally{s.d.free()}});

test('after editing succeeds but refresh fails, a warning prevents applying it twice',()=>{const s=setup();try{
 const ref=JSON.parse(s.d.insertEquation(0,0,2,'a+b',1000,0));let executions=0;const handler=s.services.getInputHandler();handler.executeOperation=options=>{executions++;const pos=handler.getCursorPosition(),cmd=new context.Mm(options.operationType,pos,pos,options.operation);cmd.execute(s.wasm);s.history.push(cmd);s.bus.emit('document-mutated');throw Error('refresh failed')};
 const dialog=new context.rA(s.wasm,s.bus,s.services);dialog.open(0,ref.paraIdx,ref.controlIdx);dialog.scriptArea.value='c+d';dialog.handleOk();
 assert.equal(props(s.d,ref).script,'c+d');assert.equal(dialog.overlay.visible,true);assert.match(dialog.scriptErrorLabel.textContent,/변경이 적용되었을 수 있지만/);assert.match(dialog.scriptErrorLabel.textContent,/실행 취소/);
 dialog.handleOk();assert.equal(executions,1);assert.equal(props(s.d,ref).script,'c+d');s.history[0].undo(s.wasm);assert.equal(props(s.d,ref).script,'a+b');dialog.hide();
 }finally{s.d.free()}});

import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {installMemoUI} from '../public/rhwp/memo-ui.mjs';import {listMemos,insertMemo} from '../public/rhwp/memo-service.mjs';
class Element{
 constructor(tag,owner){this.tagName=tag.toUpperCase();this.ownerDocument=owner;this.children=[];this.listeners={};this.attributes={};this.hidden=false;this.className='';this.value='';this._text='';this.parent=null}
 set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
 set innerHTML(_){throw Error('unsafe HTML rendering')}setAttribute(k,v){this.attributes[k]=String(v)}
 append(...els){for(const el of els){el.parent=this;this.children.push(el)}}replaceChildren(...els){this.children=[];this._text='';this.append(...els)}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}click(){for(const fn of this.listeners.click??[])fn({target:this})}focus(){this.ownerDocument.activeElement=this}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
}
class Document{constructor(){this.body=new Element('body',this)}createElement(tag){return new Element(tag,this)}}
class Bus{callbacks=new Map();on(event,fn){let a=this.callbacks.get(event)||[];a.push(fn);this.callbacks.set(event,a);return()=>this.callbacks.set(event,(this.callbacks.get(event)||[]).filter(x=>x!==fn))}emit(event){for(const f of this.callbacks.get(event)||[])f()}}
function walk(root){return [root,...root.children.flatMap(walk)]}function by(root,cls){const x=walk(root).find(e=>e.className.split(' ').includes(cls));assert.ok(x,`missing ${cls}`);return x}function clickText(root,text){const x=walk(root).find(e=>e.tagName==='BUTTON'&&e.textContent===text);assert.ok(x,`missing button ${text}`);x.click()}
const base=new URL('../public/rhwp/',import.meta.url);const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',base))).toString('base64'));await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base))))) });
const pos=n=>({sectionIndex:0,paragraphIndex:0,charOffset:n});const selection={start:pos(1),end:pos(3)};
function setup({existing=false}={}){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'abcdefgh');
 if(existing)insertMemo(doc,selection,{author:'a',text:'기존 <img src=x onerror=alert(1)>'});
 let current=doc,generation=1;const dom=new Document(),bus=new Bus(),history=[];
 const ui=installMemoUI({document:dom,eventBus:bus,getDocument:()=>current,getSelection:()=>selection,getGeneration:()=>generation,confirmDelete:()=>true,
   runSnapshot:(label,fn)=>{const before=current.saveSnapshot();fn();const after=current.saveSnapshot();history.push({label,before,after});bus.emit('document-mutated')}});
 return {doc,dom,bus,ui,history,swap(d){current=d;generation++;bus.emit('document-swapped')},generationChange(){generation++}};
}
test('existing document automatically shows safe, visible note content',()=>{const s=setup({existing:true});try{assert.equal(s.ui.panel.hidden,false);assert.equal(s.ui.launcher.textContent,'메모 1');assert.equal(by(s.ui.panel,'memo-content').textContent,'기존 <img src=x onerror=alert(1)>');assert.equal(walk(s.ui.panel).some(e=>e.tagName==='IMG'),false)}finally{s.ui.dispose();s.doc.free()}});
test('create, edit, delete use snapshot operations and update visible list',()=>{const s=setup();try{
 assert.equal(s.ui.openNew(),true);by(s.ui.panel,'memo-input').value='<script>not markup</script>';by(s.ui.panel,'memo-author').value='학생';clickText(s.ui.panel,'저장');
 assert.equal(listMemos(s.doc)[0].text,'<script>not markup</script>');assert.equal(by(s.ui.panel,'memo-content').textContent,'<script>not markup</script>');
 clickText(s.ui.panel,'수정');by(s.ui.panel,'memo-input').value='수정됨';clickText(s.ui.panel,'저장');assert.equal(listMemos(s.doc)[0].text,'수정됨');
 clickText(s.ui.panel,'삭제');assert.equal(listMemos(s.doc).length,0);assert.equal(s.ui.launcher.hidden,true);assert.deepEqual(s.history.map(x=>x.label),['insertMemo','editMemo','deleteMemo']);
 s.doc.restoreSnapshot(s.history[2].before);s.bus.emit('document-mutated');assert.equal(listMemos(s.doc)[0].text,'수정됨');assert.equal(s.ui.launcher.hidden,false);
 }finally{s.ui.dispose();s.doc.free()}});
test('stale draft is rejected after another edit or document generation change',()=>{const s=setup();try{
 s.ui.openNew();by(s.ui.panel,'memo-input').value='stale';s.doc.insertText(0,0,0,'z');s.bus.emit('document-mutated');clickText(s.ui.panel,'저장');
 assert.equal(listMemos(s.doc).length,0);assert.match(by(s.ui.panel,'memo-status').textContent,/문서가 변경/);
 s.ui.openNew();by(s.ui.panel,'memo-input').value='stale generation';s.generationChange();clickText(s.ui.panel,'저장');assert.equal(listMemos(s.doc).length,0);
 }finally{s.ui.dispose();s.doc.free()}});
test('opening a different document discards the old draft and displays the new document notes',()=>{const s=setup();const other=engine.HwpDocument.createEmpty();other.createBlankDocument();other.insertText(0,0,0,'other document');insertMemo(other,{start:pos(0),end:pos(1)},{text:'다른 문서 메모'});try{
 s.ui.openNew();by(s.ui.panel,'memo-input').value='old draft';s.swap(other);assert.equal(s.ui.panel.hidden,false);assert.equal(by(s.ui.panel,'memo-content').textContent,'다른 문서 메모');assert.equal(listMemos(s.doc).length,0);
 }finally{s.ui.dispose();s.doc.free();other.free()}});

test('real bundled menu command and snapshot class open, save, undo, redo and refresh after file load',async()=>{
 const {connectMemoEditor}=await import('../public/rhwp/memo-ui.mjs');const vm=await import('node:vm');
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('Mm=class{'),end=bundle.indexOf(',Nm=class',start);assert.ok(start>=0&&end>start);
 const env=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end)+';',env);
 let current=engine.HwpDocument.createEmpty();current.createBlankDocument();current.insertText(0,0,0,'abcdefgh');let mode='normal',deny=false,history=[];
 const dom=new Document(),bus=new Bus(),wasm={documentGeneration:1,borrowDocumentHandle:()=>current,saveSnapshot:()=>current.saveSnapshot(),restoreSnapshot:id=>current.restoreSnapshot(id),discardSnapshot:id=>current.discardSnapshot(id)};
 const handler={canEditHyperlink:()=>true,getSelection:()=>selection,getCursorPosition:()=>selection.start,executeOperation(options){if(deny)return;assert.equal(options.kind,'snapshot');let command=new env.Mm(options.operationType,this.getCursorPosition(),this.getCursorPosition(),options.operation);command.execute(wasm);history.push(command);bus.emit('document-mutated')}};
 const ui=connectMemoEditor({document:dom,eventBus:bus,wasm,getInputHandler:()=>handler,getContext:()=>({hasDocument:!!current,isFormMode:mode==='form'}),confirmDelete:()=>true});
 const a=bundle.indexOf('{id:`insert:comment`,label:'),z=bundle.indexOf('},{id:`insert:footnote`',a);assert.ok(a>=0&&z>a);
 const cmdEnv=vm.createContext({k:x=>x,__rhwpMemoUI:ui});const cmd=vm.runInContext('('+bundle.slice(a,z+1)+')',cmdEnv);
 let next;try{
  assert.equal(cmd.canExecute({hasDocument:true,isFormMode:false}),true);assert.equal(cmd.canExecute({hasDocument:true,isFormMode:true}),false);
  cmd.execute();by(ui.panel,'memo-input').value='테스트';clickText(ui.panel,'저장');assert.equal(listMemos(current).length,1);
  history[0].undo(wasm);bus.emit('document-mutated');assert.equal(listMemos(current).length,0);assert.equal(ui.launcher.hidden,true);
  history[0].execute(wasm);bus.emit('document-mutated');assert.equal(listMemos(current).length,1);assert.equal(ui.launcher.hidden,false);
  ui.openNew();by(ui.panel,'memo-input').value='거부할 메모';deny=true;clickText(ui.panel,'저장');assert.equal(listMemos(current).length,1);assert.match(by(ui.panel,'memo-status').textContent,/완료하지 못했|거절/);deny=false;
  ui.openNew();by(ui.panel,'memo-input').value='양식 모드';mode='form';bus.emit('edit-mode-changed');clickText(ui.panel,'저장');assert.equal(listMemos(current).length,1);assert.match(by(ui.panel,'memo-status').textContent,/편집 상태/);
  mode='normal';const saved=current.exportHwpx(),previous=current;next=new engine.HwpDocument(saved);current=next;previous.free();wasm.documentGeneration++;bus.emit('document-swapped');assert.equal(ui.panel.hidden,false);assert.equal(by(ui.panel,'memo-content').textContent,'테스트');
 }finally{ui.dispose();if(next)next.free();else current.free()}
});

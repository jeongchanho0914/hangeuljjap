import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
import {preserveTableDialogProperties as preserve,executeTableDialogChanges as single} from '../public/rhwp/preserve-table-dialog.mjs';
import {captureMultiCellDialog as capture,executeMultiCellDialogChanges as multi} from '../public/rhwp/multi-dialog.mjs';
const root=new URL('../public/rhwp/',import.meta.url),bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root))))) });
const cs=bundle.indexOf('xA=class extends A{'),ce=bundle.indexOf('},SA=',cs),ms=bundle.indexOf('{id:`table:cell-props`,opensDialog:!0'),me=bundle.indexOf('},{id:`table:border-each`',ms),ss=bundle.indexOf('Mm=class{'),se=bundle.indexOf(',Nm=class',ss);
assert.ok(cs>=0&&ce>cs&&ms>=0&&me>ms&&ss>=0&&se>ss);
const es=bundle.indexOf('kl=class{handlers=new Map;'),ee=bundle.indexOf('},Al=[',es);assert.ok(es>=0&&ee>es);
let alerts=[],lastDialog;
class A{constructor(){this.dialog={classList:{add(){}}}}show(){}}
const context=vm.createContext({A,k:x=>x,console,alert:x=>alerts.push(x),hA:x=>Math.round(x*7200/25.4),_A:x=>Math.round(x*7200/25.4),__rhwpPreserveTableDialogProperties:preserve,__rhwpCaptureMultiCellDialog:capture,__rhwpExecuteMultiCellDialogChanges:(d,c,t)=>multi(d,c,t,x=>alerts.push(x))});
vm.runInContext('var '+bundle.slice(cs,ce+1)+';',context);vm.runInContext('var '+bundle.slice(ss,se)+';',context);vm.runInContext('var '+bundle.slice(es,ee+1)+';',context);
const command=vm.runInContext('('+bundle.slice(ms,me+1)+')',context);
const eventful=base=>Object.assign(base,{events:{},addEventListener(type,fn){(this.events[type]??=[]).push(fn)},dispatch(type){for(const fn of this.events[type]??[])fn({target:this})}});
const input=v=>eventful({value:String(v)}),checked=v=>eventful({checked:!!v}),mm=x=>(Math.round(x*25.4/7200*10)/10).toFixed(1),keys=['paddingLeft','paddingRight','paddingTop','paddingBottom'];
const inputs=vals=>Object.fromEntries(['left','right','top','bottom'].map((side,i)=>[side,input(mm(vals[i]))])),buttons=index=>[0,1,2].map(i=>({classList:{contains:()=>i===index}}));
context.xA.prototype.populateFields=function(){
 const cp=this.cellProps,tp=this.tableProps;lastDialog=this;
 Object.assign(this,{cellApplySizeCheck:checked(false),cellWidthInput:input(mm(cp.width)),cellHeightInput:input(mm(cp.height)),cellPaddingCheck:checked(cp.applyInnerMargin),cellPaddingInputs:inputs(keys.map(x=>cp[x])),cellVAlignBtns:buttons(cp.verticalAlign),cellTextDirBtns:buttons(cp.textDirection),cellHeaderCheck:checked(cp.isHeader),cellProtectCheck:checked(cp.cellProtect),cellFieldNameInput:input(cp.fieldName),cellEditableCheck:checked(cp.editableInForm),tablePageBreakSelect:input(tp.pageBreak),treatAsCharCheck:checked(tp.treatAsChar),getSelectedWrap:()=>tp.textWrap,vertRelSelect:input(tp.vertRelTo),vertAlignSelect:input(tp.vertAlign),vertOffsetInput:input(mm(tp.vertOffset)),horzRelSelect:input(tp.horzRelTo),horzAlignSelect:input(tp.horzAlign),horzOffsetInput:input(mm(tp.horzOffset)),restrictInPageCheck:checked(tp.restrictInPage),allowOverlapCheck:checked(tp.allowOverlap),keepWithAnchorCheck:checked(tp.keepWithAnchor),tableRepeatHeaderCheck:checked(tp.repeatHeader),tablePaddingInputs:inputs(keys.map(x=>tp[x])),borderCellSpacingInput:input(mm(tp.cellSpacing)),marginOuterInputs:inputs(['outerLeft','outerRight','outerTop','outerBottom'].map(x=>tp[x])),captionPosBtns:[{classList:{contains:()=>true},dataset:{dir:'-1',sub:'0'}}],captionDirSelect:input(0),captionSpacingInput:input(3),captionWidthInput:input(30)});
 if(this.__rhwpMultiMode)Object.assign(this,{borderTarget:'cell',borderEdits:['borderLeft','borderRight','borderTop','borderBottom'].map(k=>({...cp[k]})),borderSelectedLineType:cp.borderLeft.type,borderWidthSelect:input(cp.borderLeft.width),borderColorInput:input(cp.borderLeft.color),updateBorderPreview(){},bgTarget:'cell',bgNoneRadio:checked(cp.fillType!=='solid'),bgColorRadio:checked(cp.fillType==='solid'),bgColorPicker:input(cp.fillColor),bgPatternColorPicker:input(cp.patternColor),bgPatternTypeSelect:input(cp.patternType)});
};
function setup({nested=false,format='hwp',seedStyles=false,complex=false}={}){
 alerts=[];lastDialog=null;let doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();
 if(complex){doc.insertText(0,0,0,'BODYTEXT');const fn=JSON.parse(doc.insertFootnote(0,0,1));doc.insertTextInFootnote(0,0,fn.controlIdx,0,0,'FOOTNOTE');doc.createHeaderFooter(0,true,0);doc.insertTextInHeaderFooter(0,true,0,0,0,'HEADER');const split=JSON.parse(doc.splitSection(0,0,4));assert.equal(split.ok,true)}
 const {paraIdx:ppi,controlIdx:ci}=JSON.parse(doc.createTable(0,0,0,2,2));
 for(let i=0;i<4;i++){doc.insertTextInCell(0,ppi,ci,i,0,0,`CELL-${i}`);doc.setCellProperties(0,ppi,ci,i,JSON.stringify({applyInnerMargin:true,paddingLeft:141+i*19,paddingRight:143+i*19,paddingTop:145+i*19,paddingBottom:147+i*19,verticalAlign:i%3}))}
 if(seedStyles)for(let i=0;i<4;i++){const line={type:1,width:i%3,color:['#112233','#445566','#778899','#aabbcc'][i]};doc.setCellProperties(0,ppi,ci,i,JSON.stringify({borderLeft:line,borderRight:line,borderTop:line,borderBottom:line,fillType:'solid',fillColor:['#113355','#224466','#335577','#446688'][i],patternColor:['#110000','#220000','#330000','#440000'][i],patternType:1}))}
 if(format==='hwpx'){const previous=doc;doc=new engine.HwpDocument(previous.exportHwpx());previous.free()}
 let block={sec:0,ppi,ci,cellIndices:[0,1,3],...(nested?{cellPath:[{},{}]}:{})},failAt=0,postFailure=false,writes=0,mode=true,generation=1;
 const wasm={get documentGeneration(){return generation},borrowDocumentHandle:()=>doc,getTableDimensions:(...a)=>JSON.parse(doc.getTableDimensions(...a)),getCellInfo:(...a)=>JSON.parse(doc.getCellInfo(...a)),getCellProperties:(...a)=>JSON.parse(doc.getCellProperties(...a)),getTableProperties:(...a)=>JSON.parse(doc.getTableProperties(...a)),setCellProperties:(sec,p,c,i,obj)=>++writes===failAt?{ok:false}:JSON.parse(doc.setCellProperties(sec,p,c,i,JSON.stringify(obj))),setTableProperties:(sec,p,c,obj)=>JSON.parse(doc.setTableProperties(sec,p,c,JSON.stringify(obj))),saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>doc.restoreSnapshot(id),discardSnapshot:id=>doc.discardSnapshot(id)};
 const history=[],cursor={sectionIndex:0,paragraphIndex:0,parentParaIndex:ppi,controlIndex:ci,cellIndex:0,cellParaIndex:0,charOffset:0};
 const bus=new context.kl();
 const handler={isInTableObjectSelection:()=>false,isInCellSelectionMode:()=>mode,getSelectedCellBlock:()=>block,getCursorPosition:()=>cursor,executeOperation({operationType,operation}){const cmd=new context.Mm(operationType,cursor,cursor,operation);cmd.execute(wasm);history.push(cmd);bus.emit('document-mutated');if(postFailure)throw Error('refresh failed')}};
 const service={wasm,eventBus:bus,getInputHandler:()=>handler};command.execute(service);assert.ok(lastDialog);return {doc,ppi,ci,wasm,bus,handler,history,dialog:lastDialog,props:()=>Array.from({length:4},(_,i)=>wasm.getCellProperties(0,ppi,ci,i)),setBlock:v=>block=v,failAt:v=>failAt=v,postFailure:v=>postFailure=v,mode:v=>mode=v,bump:()=>generation++,get writes(){return writes}};
}
test('actual menu and dialog apply only changed padding to selected cells, with undo/redo and HWP/HWPX',()=>{
 const s=setup();try{const before=s.props();s.dialog.cellPaddingInputs.left.value='1.0';s.dialog.onConfirm();assert.equal(s.history.length,1);const after=s.props();for(const i of [0,1,3]){assert.equal(after[i].paddingLeft,Math.round(7200/25.4));for(const key of keys.slice(1))assert.equal(after[i][key],before[i][key])}assert.deepEqual(after[2],before[2]);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.doc['export'+format]());try{for(let i=0;i<4;i++){const p=JSON.parse(copy.getCellProperties(0,s.ppi,s.ci,i));for(const key of keys)assert.equal(p[key],after[i][key])}}finally{copy.free()}}
  s.history[0].undo(s.wasm);assert.deepEqual(s.props(),before);s.history[0].execute(s.wasm);assert.deepEqual(s.props(),after);s.history[0].discard(s.wasm);
 }finally{s.doc.free()}
});
test('unchanged confirmation is a no-op and leaves undo history empty',()=>{const s=setup();try{const before=s.props();assert.equal(s.dialog.onConfirm(),undefined);assert.equal(s.history.length,0);assert.equal(s.writes,0);assert.deepEqual(s.props(),before)}finally{s.doc.free()}});
test('changed cell selection or document generation blocks changes',()=>{
 for(const action of [s=>s.setBlock({sec:0,ppi:s.ppi,ci:s.ci,cellIndices:[0,1]}),s=>s.bump(),s=>s.mode(false),s=>{s.wasm.fileName='renamed.hwp'},s=>{s.wasm.currentFileHandle={}}]){const s=setup();try{const before=s.props();s.dialog.cellPaddingInputs.left.value='1.0';action(s);assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.deepEqual(s.props(),before);assert.match(alerts.at(-1),/변경/)}finally{s.doc.free()}}
});
test('a changed selected cell or table is detected before any further writes',()=>{
 for(const change of [s=>s.doc.setCellProperties(0,s.ppi,s.ci,1,JSON.stringify({verticalAlign:2})),s=>s.doc.setTableProperties(0,s.ppi,s.ci,JSON.stringify({outerLeft:377}))]){const s=setup();try{s.dialog.cellPaddingInputs.left.value='1.0';change(s);const before=s.props();assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.deepEqual(s.props(),before);assert.match(alerts.at(-1),/변경/)}finally{s.doc.free()}}
});
test('a failed later cell update rolls back earlier updates and retains dialog',()=>{const s=setup();try{const before=s.props();s.dialog.cellPaddingInputs.left.value='1.0';s.failAt(2);assert.equal(s.dialog.onConfirm(),false);assert.deepEqual(s.props(),before);assert.equal(s.history.length,0);assert.match(alerts.at(-1),/변경하지 못했습니다/)}finally{s.doc.free()}});
test('post-change refresh failure closes dialog with an undo warning',()=>{const s=setup();try{s.dialog.cellPaddingInputs.left.value='1.0';s.postFailure(true);assert.equal(s.dialog.onConfirm(),undefined);assert.equal(s.history.length,1);assert.match(alerts.at(-1),/실행 취소/)}finally{s.doc.free()}});
test('multi-cell size changes are refused before mutation',()=>{const s=setup();try{const before=s.props();s.dialog.cellApplySizeCheck.checked=true;s.dialog.cellWidthInput.value='30';assert.equal(s.dialog.onConfirm(),false);assert.deepEqual(s.props(),before);assert.equal(s.writes,0);assert.match(alerts.at(-1),/크기/)}finally{s.doc.free()}});
test('explicitly choosing the first displayed value standardizes the other selected cells',()=>{const s=setup();try{
 const before=s.props(),field=s.dialog.cellPaddingInputs.left;assert.equal(field.value,mm(before[0].paddingLeft));assert.notEqual(before[1].paddingLeft,before[0].paddingLeft);field.dispatch('input');s.dialog.onConfirm();const after=s.props();
 for(const i of [0,1,3])assert.equal(after[i].paddingLeft,Math.round(Number(field.value)*7200/25.4));assert.equal(after[2].paddingLeft,before[2].paddingLeft);assert.equal(s.history.length,1);
}finally{s.doc.free()}});
test('actual dialog cancel preserves all selected cells',()=>{
 const from=bundle.indexOf('A=class{afterClose;'),to=bundle.indexOf(',Et=class extends A',from);assert.ok(from>=0&&to>from);
 const elements=[];class E{constructor(){this.children=[];this.style={};this.classList={add(){}};this.events={}}appendChild(e){this.children.push(e);return e}addEventListener(k,fn){this.events[k]=fn}remove(){this.removed=true}querySelector(){return null}}
 const document={createElement:()=>{const e=new E();elements.push(e);return e},body:new E(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},dispatchEvent(){}};
 const ctx=vm.createContext({document,Ke(){},k:x=>x,Event:class{},Tt:'close'});vm.runInContext('var '+bundle.slice(from,to)+';',ctx);
 const s=setup();try{const before=s.props();s.dialog.cellPaddingInputs.left.value='1.0';s.dialog.cellPaddingInputs.left.dispatch('input');
  const shell=new ctx.A('table',480);shell.createBody=()=>new E();shell.onConfirm=()=>s.dialog.onConfirm();shell.build();
  const cancel=elements.find(e=>e.className==='dialog-btn');assert.ok(cancel);cancel.events.click();assert.equal(s.writes,0);assert.equal(s.history.length,0);assert.deepEqual(s.props(),before);
 }finally{s.doc.free()}
});
test('an unsupported nested selection can be closed unchanged but cannot be edited',()=>{
 const s=setup({nested:true});try{const before=s.props();assert.equal(s.dialog.onConfirm(),undefined);assert.deepEqual(alerts,[]);
  s.dialog.cellPaddingInputs.left.value='1.0';assert.equal(s.dialog.onConfirm(),false);assert.match(alerts.at(-1),/확인/);assert.equal(s.writes,0);assert.deepEqual(s.props(),before)
 }finally{s.doc.free()}
});
for(const format of ['hwp','hwpx'])test(`silent text changes in ${format} documents are detected even without an event`,()=>{
 const s=setup({format});try{
  s.doc.deleteTextInCell(0,s.ppi,s.ci,1,0,0,6);s.doc.deleteTextInCell(0,s.ppi,s.ci,2,0,0,6);
  s.doc.insertTextInCell(0,s.ppi,s.ci,1,0,0,'CELL-2');s.doc.insertTextInCell(0,s.ppi,s.ci,2,0,0,'CELL-1');
  const before=s.props(),text=JSON.parse(s.doc.getTextFileUnicode());s.dialog.cellPaddingInputs.left.value='1.0';
  assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.equal(s.history.length,0);assert.deepEqual(s.props(),before);assert.equal(JSON.parse(s.doc.getTextFileUnicode()),text);assert.match(alerts.at(-1),/문서가 변경/);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});
for(const format of ['hwp','hwpx'])test(`silent picture insertion in ${format} documents invalidates an open dialog`,()=>{
 const s=setup({format});try{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z14AAAAASUVORK5CYII=','base64');
  const result=JSON.parse(s.doc.insertPicture(0,0,0,'[]',png,1000,1000,1,1,'png','',undefined,undefined));assert.equal(result.ok,true);
  const before=s.props();s.dialog.cellPaddingInputs.left.value='1.0';assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.deepEqual(s.props(),before);assert.match(alerts.at(-1),/문서가 변경/);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});
for(const format of ['hwp','hwpx'])test(`silent changes to document sections in ${format} invalidate an open dialog`,()=>{
 const s=setup({format});try{const result=JSON.parse(s.doc.splitSection(0,0,0));assert.equal(result.ok,true);s.dialog.cellPaddingInputs.left.value='1.0';assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.match(alerts.at(-1),/문서가 변경/)}finally{s.dialog.afterClose?.();s.doc.free()}
});
for(const format of ['hwp','hwpx'])test(`checking ${format} complex multi-section content preserves notes and detects edits in another section`,()=>{
 const s=setup({format,complex:true});try{assert.equal(s.doc.getSectionCount(),2);const visible=()=>Array.from({length:s.doc.pageCount()},(_,i)=>JSON.parse(s.doc.getPageTextLayout(i)).runs.map(r=>r.text).join('')).join('');
  const before=visible();assert.match(before,/HEADER/);assert.match(before,/FOOTNOTE/);assert.equal(s.dialog.onConfirm(),undefined);assert.equal(visible(),before);
  s.doc.insertText(1,0,0,'CHANGED-OTHER-SECTION');s.dialog.cellPaddingInputs.left.value='1.0';assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.match(alerts.at(-1),/문서가 변경/);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});
for(const event of ['document-mutated','document-changed','document-swapped','edit-mode-changed','account-changed','document-account-changed'])test(`${event} invalidates and dialog close unsubscribes`,()=>{
 const s=setup();try{const before=s.props(),revision=s.dialog.__rhwpMultiCell.revision;s.dialog.cellPaddingInputs.left.value='1.0';s.bus.emit(event);
  assert.equal(s.dialog.onConfirm(),false);assert.equal(s.writes,0);assert.deepEqual(s.props(),before);assert.match(alerts.at(-1),/문서가 변경/);
  s.dialog.afterClose();assert.equal(revision.bytes,null);assert.equal(revision.disposed,true);for(const handlers of s.bus.handlers.values())assert.equal(handlers.size,0);
 }finally{s.doc.free()}
});
test('serialization verification rejects reported loss and oversized documents',()=>{
 const fake=(count,size,format='hwp')=>({getSourceFormat:()=>format,exportHwpWithReport:()=>({contentLoss:()=>JSON.stringify({count}),takeBytes:()=>new Uint8Array(size),free(){}})});
 const make=doc=>{const bus=new context.kl(),props={verticalAlign:0},wasm={documentGeneration:1,borrowDocumentHandle:()=>doc,getTableDimensions:()=>({cellCount:2}),getCellProperties:()=>props},handler={isInCellSelectionMode:()=>true,getSelectedCellBlock:()=>({sec:0,ppi:0,ci:0,cellIndices:[0,1]})};return {dialog:{wasm,eventBus:bus,services:{getInputHandler:()=>handler},tableCtx:{sec:0,ppi:0,ci:0},cellIdx:0,cellProps:props,tableProps:{}},bus}};
 for(const doc of [fake(1,1),fake(0,16*1024*1024+1),fake(0,1,'hml')]){const {dialog,bus}=make(doc),state=capture(dialog);assert.ok(state.error);for(const h of bus.handlers.values())assert.equal(h.size,0)}
});
test('actual dialog body exposes border and background tabs for selected cells',()=>{
 class E{constructor(){this.children=[];this.dataset={};this.classList={toggle(){},add(){}}}appendChild(x){this.children.push(x);return x}addEventListener(){} }
 context.document={createElement:()=>new E()};const names=['buildBasicTab','buildMarginTab','buildBorderTab','buildBackgroundTab','buildTableTab','buildCellTab'],saved=names.map(name=>context.xA.prototype[name]);
 try{for(const name of names)context.xA.prototype[name]=()=>new E();
  const multiDialog=new context.xA({},new context.kl(),{sec:0,ppi:0,ci:0},0,'cell',{getInputHandler:()=>({isInCellSelectionMode:()=>true})});multiDialog.createBody();assert.ok(multiDialog.panels.some(x=>x.dataset.tab==='border'));assert.ok(multiDialog.panels.some(x=>x.dataset.tab==='background'));
  const singleDialog=new context.xA({},new context.kl(),{sec:0,ppi:0,ci:0},0,'cell',{getInputHandler:()=>({isInCellSelectionMode:()=>false})});singleDialog.createBody();assert.equal(singleDialog.panels.some(x=>x.dataset.tab==='border'),false);
 }finally{names.forEach((name,i)=>context.xA.prototype[name]=saved[i])}
});
test('actual background controls apply selected color while keeping each pattern',()=>{
 const s=setup({seedStyles:true});try{const before=s.props();s.dialog.bgColorPicker.value='#abcdef';s.dialog.bgColorPicker.dispatch('input');s.dialog.onConfirm();const after=s.props();
  for(const i of [0,1,3]){assert.equal(after[i].fillColor,'#abcdef');assert.equal(after[i].patternColor,before[i].patternColor);assert.equal(after[i].patternType,before[i].patternType)}assert.deepEqual(after[2],before[2]);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.doc['export'+format]());try{for(const i of [0,1,3]){const p=JSON.parse(copy.getCellProperties(0,s.ppi,s.ci,i));assert.equal(p.fillColor,'#abcdef');assert.equal(p.patternColor,before[i].patternColor)}}finally{copy.free()}}
 }finally{s.dialog.afterClose?.();s.doc.free()}
});
test('actual border control applies the chosen edge and its shared neighbors',()=>{
 const s=setup({seedStyles:true});try{const before=s.props();s.dialog.borderWidthSelect.value=String((before[0].borderLeft.width+1)%3);s.dialog.applyBorderToDirection(0);s.dialog.onConfirm();const after=s.props();
  for(const i of [0,1,3])assert.equal(after[i].borderLeft.width,Number(s.dialog.borderWidthSelect.value));assert.deepEqual(after[0].borderRight,after[1].borderLeft);assert.deepEqual(after[2].borderRight,after[3].borderLeft);
  for(const key of ['borderLeft','borderTop','borderBottom','fillColor','patternColor'])assert.deepEqual(after[2][key],before[2][key]);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});

test('reselecting displayed background color applies it to every selected cell without changing patterns',()=>{
 const s=setup({seedStyles:true});try{
  const before=s.props(),field=s.dialog.bgColorPicker;assert.equal(field.value,before[0].fillColor);assert.notEqual(before[1].fillColor,field.value);
  field.dispatch('input');s.dialog.onConfirm();const after=s.props();
  for(const i of [0,1,3]){assert.equal(after[i].fillColor,before[0].fillColor);assert.equal(after[i].patternColor,before[i].patternColor)}assert.equal(after[2].fillColor,before[2].fillColor);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});

test('reapplying displayed border applies it to every selected left edge',()=>{
 const s=setup({seedStyles:true});try{
  const before=s.props();assert.notDeepEqual(before[3].borderLeft,before[0].borderLeft);s.dialog.applyBorderToDirection(0);s.dialog.onConfirm();const after=s.props();
  for(const i of [0,1,3])assert.deepEqual(after[i].borderLeft,before[0].borderLeft);assert.deepEqual(after[0].borderRight,after[1].borderLeft);assert.deepEqual(after[2].borderRight,after[3].borderLeft);
 }finally{s.dialog.afterClose?.();s.doc.free()}
});

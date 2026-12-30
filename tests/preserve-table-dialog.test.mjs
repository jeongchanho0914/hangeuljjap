import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {preserveTableDialogProperties as preserve,executeTableDialogChanges as execute} from '../public/rhwp/preserve-table-dialog.mjs';
import {executeMultiCellDialogChanges as executeMulti} from '../public/rhwp/multi-dialog.mjs';

const root=new URL('../public/rhwp/',import.meta.url);
const source=await readFile(new URL('rhwp.js',root));
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(n=>readFile(new URL('assets/'+n,root))))) });
const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');
const start=bundle.indexOf('onConfirm(){let{sec:e,ppi:t,ci:n}=this.tableCtx'), end=bundle.indexOf('}buildAllSpinner(',start);
assert.ok(start>=0 && end>start,'table dialog confirmation exists');
let method=bundle.slice(start,end+1);
assert.ok(method.includes('__rhwpPreserveTableDialogProperties(this,r,s)'), 'dialog applies preservation');
let alerts=[];globalThis.alert=value=>alerts.push(value);
const scope=vm.createContext({__rhwpPreserveTableDialogProperties:preserve,__rhwpExecuteTableDialogChanges:execute,__rhwpExecuteMultiCellDialogChanges:executeMulti});
vm.runInContext('var pA=7200/25.4;function hA(e){return Math.round(e*pA)}function _A(e){return Math.round(e*pA)} class ActualTableDialog{'+method+'};globalThis.Dialog=ActualTableDialog;',scope);
const snapStart=bundle.indexOf('Mm=class{'),snapEnd=bundle.indexOf(',Nm=class',snapStart);
assert.ok(snapStart>=0&&snapEnd>snapStart,'real snapshot operation exists');
vm.runInContext('var '+bundle.slice(snapStart,snapEnd)+';',scope);
const keys=['paddingLeft','paddingRight','paddingTop','paddingBottom'];
const tableKeys=[...keys,'outerLeft','outerRight','outerTop','outerBottom','cellSpacing','horzOffset','vertOffset'];
const subset=(obj,fields)=>Object.fromEntries(fields.map(key=>[key,obj[key]]));
const input=v=>({value:String(v)}), checked=v=>({checked:!!v}), mm=x=>(Math.round(x*25.4/7200*10)/10).toFixed(1);
const inputs=vals=>Object.fromEntries(['left','right','top','bottom'].map((side,i)=>[side,input(mm(vals[i]))]));
const buttons=index=>[0,1,2].map(i=>({classList:{contains:()=>i===index}}));
function setup(){
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'BODY-KEEP');
 const {paraIdx:p,controlIdx:c}=JSON.parse(d.createTable(0,0,0,2,2));
 for(let i=0;i<4;i++)d.insertTextInCell(0,p,c,i,0,0,'CELL-'+i+'-KEEP');
 d.setCellProperties(0,p,c,0,JSON.stringify({applyInnerMargin:true,paddingLeft:141,paddingRight:143,paddingTop:145,paddingBottom:147}));
 d.setTableProperties(0,p,c,JSON.stringify({paddingLeft:141,paddingRight:143,paddingTop:145,paddingBottom:147,outerLeft:141,outerRight:143,outerTop:145,outerBottom:147,cellSpacing:141,horzOffset:143,vertOffset:145}));
 const cp=JSON.parse(d.getCellProperties(0,p,c,0)),tp=JSON.parse(d.getTableProperties(0,p,c));let calls=[];
 const dlg=new scope.Dialog();Object.assign(dlg,{tableCtx:{sec:0,ppi:p,ci:c},cellIdx:0,mode:'cell',cellProps:cp,tableProps:tp,cellApplySizeCheck:checked(false),cellWidthInput:input(mm(cp.width)),cellHeightInput:input(mm(cp.height)),cellPaddingCheck:checked(cp.applyInnerMargin),cellPaddingInputs:inputs(keys.map(x=>cp[x])),cellVAlignBtns:buttons(cp.verticalAlign),cellTextDirBtns:buttons(cp.textDirection),cellHeaderCheck:checked(cp.isHeader),cellProtectCheck:checked(cp.cellProtect),cellFieldNameInput:input(cp.fieldName),cellEditableCheck:checked(cp.editableInForm),tablePageBreakSelect:input(tp.pageBreak),treatAsCharCheck:checked(tp.treatAsChar),getSelectedWrap:()=>tp.textWrap,vertRelSelect:input(tp.vertRelTo),vertAlignSelect:input(tp.vertAlign),vertOffsetInput:input(mm(tp.vertOffset)),horzRelSelect:input(tp.horzRelTo),horzAlignSelect:input(tp.horzAlign),horzOffsetInput:input(mm(tp.horzOffset)),restrictInPageCheck:checked(tp.restrictInPage),allowOverlapCheck:checked(tp.allowOverlap),keepWithAnchorCheck:checked(tp.keepWithAnchor),tableRepeatHeaderCheck:checked(tp.repeatHeader),tablePaddingInputs:inputs(keys.map(x=>tp[x])),borderCellSpacingInput:input(mm(tp.cellSpacing)),marginOuterInputs:inputs(['outerLeft','outerRight','outerTop','outerBottom'].map(x=>tp[x])),captionPosBtns:[{classList:{contains:()=>true},dataset:{dir:'-1',sub:'0'}}],captionDirSelect:input(0),captionSpacingInput:input(3),captionWidthInput:input(30),wasm:{setCellProperties:(a,b,c,i,obj)=>{calls.push(['cell',JSON.parse(JSON.stringify(obj))]);return JSON.parse(d.setCellProperties(a,b,c,i,JSON.stringify(obj)))},setTableProperties:(a,b,c,obj)=>{calls.push(['table',JSON.parse(JSON.stringify(obj))]);return JSON.parse(d.setTableProperties(a,b,c,JSON.stringify(obj)))}},eventBus:{emit:()=>{}}});
 return {d,p,c,cp,tp,dlg,calls};
}
function assertRoundtrip(s,cellExpected,tableExpected){
 for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d['export'+format]());try{
  assert.deepEqual(subset(JSON.parse(copy.getCellProperties(0,s.p,s.c,0)),keys),cellExpected);
  assert.deepEqual(subset(JSON.parse(copy.getTableProperties(0,s.p,s.c)),tableKeys),tableExpected);
  assert.ok(JSON.parse(copy.getTextFileUnicode()).includes('CELL-0-KEEP'));
 }finally{copy.free()}}
}
test('confirming without edits preserves original precise cell and table values through HWP/HWPX',()=>{
 const s=setup();try{const a=subset(s.cp,keys),b=subset(s.tp,tableKeys);s.dlg.onConfirm();assert.deepEqual(s.calls,[]);assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),a);assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),b);assertRoundtrip(s,a,b)}finally{s.d.free()}
});
test('editing one cell padding keeps the other cell and table values',()=>{
 const s=setup();try{const old=subset(s.cp,keys),table=subset(s.tp,tableKeys);s.dlg.cellPaddingInputs.left.value='1.0';s.dlg.onConfirm();
  const expected={...old,paddingLeft:Math.round(7200/25.4)};assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),expected);assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),table);assertRoundtrip(s,expected,table);
 }finally{s.d.free()}
});
test('editing one outer margin keeps unrelated exact values and snapshot restores it',()=>{
 const s=setup();try{const cell=subset(s.cp,keys),before=subset(s.tp,tableKeys),snap=s.d.saveSnapshot();s.dlg.marginOuterInputs.bottom.value='2.0';s.dlg.onConfirm();const after={...before,outerBottom:Math.round(2*7200/25.4)};assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),after);assertRoundtrip(s,cell,after);s.d.restoreSnapshot(snap);assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),before);s.d.discardSnapshot(snap)}finally{s.d.free()}
});
test('changing alignment preserves all exact distance fields',()=>{
 const s=setup();try{const align=(s.cp.verticalAlign+1)%3;s.dlg.cellVAlignBtns=buttons(align);s.dlg.onConfirm();const cell=JSON.parse(s.d.getCellProperties(0,s.p,s.c,0));assert.equal(cell.verticalAlign,align);assert.deepEqual(subset(cell,keys),subset(s.cp,keys));assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),subset(s.tp,tableKeys))}finally{s.d.free()}
});
test('table-mode confirm does not rewrite unmodified borders and background',()=>{
 const s=setup();try{
  Object.assign(s.dlg,{mode:'table',borderTarget:'table',borderEdits:['borderLeft','borderRight','borderTop','borderBottom'].map(k=>({...s.tp[k]})),bgTarget:'table',bgColorRadio:checked(false)});
  s.dlg.onConfirm();assert.deepEqual(s.calls,[]);
 }finally{s.d.free()}
});
test('changing a single table border keeps cell values and other table borders',()=>{
 const s=setup();try{
  const borders=['borderLeft','borderRight','borderTop','borderBottom'],edits=borders.map(k=>({...s.tp[k]}));
  edits[0].width=2;Object.assign(s.dlg,{mode:'table',borderTarget:'table',borderEdits:edits,bgTarget:'table',bgColorRadio:checked(false)});
  s.dlg.onConfirm();const result=JSON.parse(s.d.getTableProperties(0,s.p,s.c));
  assert.equal(result.borderLeft.width,2);for(const k of borders.slice(1))assert.deepEqual(result[k],s.tp[k]);
  assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),subset(s.cp,keys));
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d['export'+format]());try{const p=JSON.parse(copy.getTableProperties(0,s.p,s.c));assert.equal(p.borderLeft.width,2);for(const k of borders.slice(1))assert.deepEqual(p[k],s.tp[k]);}finally{copy.free()}}
 }finally{s.d.free()}
});
test('unsupported gradient and image fills are not silently cleared',()=>{
 for(const target of ['cell','table'])for(const kind of ['gradient','image']){
  const d={cellProps:{},tableProps:{}};d[target+'Props'].fillType=kind;
  const result=preserve(d,target==='cell'?{fillType:'none'}:{},target==='table'?{fillType:'none'}:{});
  assert.deepEqual(result[target],{});
 }
});
test('changing a solid background color retains the fill and pattern',()=>{
 const s=setup();try{
  s.d.setTableProperties(0,s.p,s.c,JSON.stringify({fillType:'solid',fillColor:'#33aa55',patternColor:'#123456',patternType:1}));
  s.tp=JSON.parse(s.d.getTableProperties(0,s.p,s.c));s.dlg.tableProps=s.tp;
  Object.assign(s.dlg,{mode:'table',bgTarget:'table',bgColorRadio:checked(true),bgColorPicker:input('#dd3322'),bgPatternColorPicker:input(s.tp.patternColor),bgPatternTypeSelect:input(s.tp.patternType)});
  s.dlg.onConfirm();const result=JSON.parse(s.d.getTableProperties(0,s.p,s.c));
  assert.equal(result.fillType,'solid');assert.equal(result.fillColor,'#dd3322');assert.equal(result.patternColor,s.tp.patternColor);assert.equal(result.patternType,s.tp.patternType);
 }finally{s.d.free()}
});
test('changing caption alignment preserves its other properties and text',()=>{
 const s=setup();try{
  s.d.setTableProperties(0,s.p,s.c,JSON.stringify({hasCaption:true,captionDirection:0,captionVertAlign:0,captionSpacing:141,captionWidth:8511}));
  s.tp=JSON.parse(s.d.getTableProperties(0,s.p,s.c));s.dlg.tableProps=s.tp;
  Object.assign(s.dlg,{captionPosBtns:[{classList:{contains:()=>true},dataset:{dir:'0',sub:'1'}}],captionDirSelect:input(0),captionSpacingInput:input(mm(s.tp.captionSpacing)),captionWidthInput:input(mm(s.tp.captionWidth))});
  s.dlg.onConfirm();const actual=JSON.parse(s.d.getTableProperties(0,s.p,s.c));
  assert.equal(actual.hasCaption,true);assert.equal(actual.captionVertAlign,1);assert.equal(actual.captionSpacing,s.tp.captionSpacing);assert.equal(actual.captionWidth,s.tp.captionWidth);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d['export'+format]());try{const p=JSON.parse(copy.getTableProperties(0,s.p,s.c));assert.equal(p.hasCaption,true);assert.equal(p.captionVertAlign,1);assert.equal(p.captionSpacing,s.tp.captionSpacing);assert.equal(p.captionWidth,s.tp.captionWidth)}finally{copy.free()}}
 }finally{s.d.free()}
});
test('changing one selected cell leaves the other cells untouched',()=>{
 const s=setup();try{
  for(let i=1;i<4;i++)s.d.setCellProperties(0,s.p,s.c,i,JSON.stringify({applyInnerMargin:true,paddingLeft:140+i*19,paddingRight:141+i*19,paddingTop:142+i*19,paddingBottom:143+i*19}));
  const before=Array.from({length:3},(_,i)=>subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,i+1)),keys));
  s.dlg.cellPaddingInputs.left.value='1.1';s.dlg.onConfirm();
  const after=Array.from({length:3},(_,i)=>subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,i+1)),keys));assert.deepEqual(after,before);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.d['export'+format]());try{assert.deepEqual(Array.from({length:3},(_,i)=>subset(JSON.parse(copy.getCellProperties(0,s.p,s.c,i+1)),keys)),before)}finally{copy.free()}}
 }finally{s.d.free()}
});
test('a rejected table update rolls back a preceding cell update through the actual snapshot',()=>{
 const s=setup();try{
  const beforeCell=subset(s.cp,keys),beforeTable=subset(s.tp,tableKeys),originalSetter=s.dlg.wasm.setTableProperties;
  s.dlg.cellPaddingInputs.left.value='1.0';s.dlg.marginOuterInputs.bottom.value='2.0';
  const snapshot={saveSnapshot:()=>s.d.saveSnapshot(),restoreSnapshot:id=>s.d.restoreSnapshot(id),discardSnapshot:id=>s.d.discardSnapshot(id)};
  const cursor={sectionIndex:0,paragraphIndex:0,charOffset:0};
  s.dlg.services={getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:({operationType,operation})=>{const cmd=new scope.Mm(operationType,cursor,cursor,operation);cmd.execute(snapshot)}})};
  alerts=[];s.dlg.wasm.setTableProperties=()=>({ok:false});assert.equal(s.dlg.onConfirm(),false);assert.match(alerts.at(-1),/적용하지 못했습니다/);
  s.dlg.wasm.setTableProperties=originalSetter;
  assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),beforeCell);
  assert.deepEqual(subset(JSON.parse(s.d.getTableProperties(0,s.p,s.c)),tableKeys),beforeTable);
 }finally{s.d.free()}
});
test('a rejected editor operation leaves document and dialog unchanged',()=>{
 const s=setup();try{alerts=[];const before=subset(s.cp,keys);s.dlg.cellPaddingInputs.left.value='1.0';
  s.dlg.services={getInputHandler:()=>({executeOperation(){},getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0})})};
  assert.equal(s.dlg.onConfirm(),false);assert.match(alerts.at(-1),/변경할 수 없습니다/);assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),before);
 }finally{s.d.free()}
});
test('an error after applying a change closes the dialog and warns against duplicate retry',()=>{
 const s=setup();try{alerts=[];s.dlg.cellPaddingInputs.left.value='1.0';let count=0;
  const cursor={sectionIndex:0,paragraphIndex:0,charOffset:0};s.dlg.services={getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:({operation})=>{operation();count++;throw Error('refresh failed')}})};
  assert.equal(s.dlg.onConfirm(),undefined);assert.equal(count,1);assert.equal(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)).paddingLeft,Math.round(7200/25.4));assert.match(alerts.at(-1),/실행 취소/);
 }finally{s.d.free()}
});
test('actual menu chooses the current cell or selected table',()=>{
 const from=bundle.indexOf('{id:`table:cell-props`,opensDialog:!0'),to=bundle.indexOf('},{id:`table:border-each`',from);
 assert.ok(from>=0&&to>from);let shown=[];
 class FakeDialog{constructor(...args){this.args=args}show(){shown.push(this.args)}}
 const context=vm.createContext({xA:FakeDialog,k:key=>key});const command=vm.runInContext('('+bundle.slice(from,to+1)+')',context);
 const cursor={sectionIndex:0,parentParaIndex:2,controlIndex:3,cellIndex:4};
 let handler={isInTableObjectSelection:()=>false,getCursorPosition:()=>cursor};const service={wasm:{},eventBus:{},getInputHandler:()=>handler};
 assert.equal(command.canExecute({inTable:true}),true);command.execute(service);
 assert.equal(shown.length,1);assert.deepEqual(JSON.parse(JSON.stringify(shown[0][2])),{sec:0,ppi:2,ci:3});assert.equal(shown[0][3],4);assert.equal(shown[0][4],'cell');
 handler={isInTableObjectSelection:()=>true,getSelectedTableRef:()=>({sec:1,ppi:7,ci:8})};command.execute(service);
 assert.equal(shown.length,2);assert.deepEqual(JSON.parse(JSON.stringify(shown[1][2])),{sec:1,ppi:7,ci:8});assert.equal(shown[1][3],0);assert.equal(shown[1][4],'table');
});
test('actual base dialog cancel does not run the table confirmation',()=>{
 const from=bundle.indexOf('A=class{afterClose;'),to=bundle.indexOf(',Et=class extends A',from);assert.ok(from>=0&&to>from);
 const all=[];class Element{constructor(){this.children=[];this.style={};this.classList={add(){}};this.events={}}appendChild(e){this.children.push(e);return e}addEventListener(k,fn){this.events[k]=fn}remove(){this.removed=true}querySelector(){return null}}
 const document={createElement:()=>{const e=new Element();all.push(e);return e},body:new Element(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},dispatchEvent(){}};
 const context=vm.createContext({document,Ke(){},k:x=>x,Event:class{},Tt:'close'});vm.runInContext('var '+bundle.slice(from,to)+';',context);
 const s=setup();try{
  let confirmations=0;const dialog=new context.A('table',480);dialog.createBody=()=>new Element();dialog.onConfirm=()=>{confirmations++;s.dlg.onConfirm()};dialog.build();
  const cancel=all.find(e=>e.className==='dialog-btn');assert.ok(cancel);cancel.events.click();
  assert.equal(confirmations,0);assert.deepEqual(s.calls,[]);assert.deepEqual(subset(JSON.parse(s.d.getCellProperties(0,s.p,s.c,0)),keys),subset(s.cp,keys));
 }finally{s.d.free()}
});

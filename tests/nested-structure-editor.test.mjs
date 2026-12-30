// Exercises the real editor SnapshotCommand/history methods, the experimental
// UI adapter and the newly built engine together, without a browser.
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
import {guardNestedTableCommands} from '../public/rhwp/nested-table-guard.mjs';
import {serviceMethods} from './nested-binding-test-helper.mjs';
const src=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
const root=new URL('../public/rhwp/',import.meta.url).pathname;const js=await readFile(root+'rhwp.js');const engine=await import('data:text/javascript;base64,'+js.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))))});const J=JSON.parse;
const between=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i,`${a} missing`);return src.slice(i,j)};
const snapshot=between('Mm=class{cursorBefore;',',Nm=class extends Mm'),history=between('nh=class{lastFailureRecovery=', '};function rh(')+'}',handler=between('executeOperation(e){','async executeDocumentAgentOperation(e,t){'),undoRedo=between('handleUndo(){this.withCommandErrorBoundary','restoreEditContextAfterHistory(e,t){');
const service=serviceMethods()+`getCellInfoByPath(e,t,n){return JSON.parse(this.doc.getCellInfoByPath(e,t,n))}getTableDimensionsByPath(e,t,n){return JSON.parse(this.doc.getTableDimensionsByPath(e,t,n))}getTableCellBboxesByPath(e,t,n){return JSON.parse(this.doc.getTableCellBboxesByPath(e,t,n))}`;
assert.ok(src.includes(serviceMethods()),'experimental wrapper must be present in the exact editor bundle');
const context=vm.createContext({H:{},hp:{},Qm(){},th:()=>98,Pm:class{},Nm:class{}});
vm.runInContext('var '+snapshot+';var '+history+';class Service{'+service+'};this.Service=Service;class Input{'+handler+undoRedo+'};this.Input=Input;',context);
function setup(){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();const outer=J(doc.createTable(0,0,0,2,2));
 const parent=[{controlIndex:outer.controlIdx,cellIndex:3,cellParaIndex:0}],nested=J(doc.createTableInCellByPath(0,outer.paraIdx,JSON.stringify(parent),0,JSON.stringify({rowCount:2,colCount:2})));
 nested.cellPath.at(-1).cellIndex=3;doc.insertTextInCellByPath(0,outer.paraIdx,JSON.stringify(nested.cellPath),0,'안쪽글자');
 let pos={sectionIndex:0,parentParaIndex:outer.paraIdx,controlIndex:outer.controlIdx,cellIndex:3,cellParaIndex:0,charOffset:2,cellPath:nested.cellPath};
 const wasm=new context.Service();Object.assign(wasm,{doc,saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>J(doc.restoreSnapshot(id)),discardSnapshot:id=>doc.discardSnapshot(id)});
 const input=new context.Input();Object.assign(input,{wasm,history:new context.nh(),commandErrors:null,isOperationAllowedInEditMode:()=>true,withCommandErrorBoundary:(_type,run)=>run(),cursor:{getPosition:()=>pos,getRect:()=>({pageIndex:0}),moveTo:next=>{pos=next},resetPreferredX(){}},eventBus:{emit(){}},updateCaret(){},editMode:'edit',caretLayoutReveal:{requestFor(){}},refreshAfterOperation(){},flushDeferredPaginationIfNeeded(){},prepareTextMutationBeforeCursor:()=>false,clearTableResizeRuntimeCache(){},resetDerivedStateAfterHistoryJump(){},restoreEditContextAfterHistory:(_cmd,p)=>{pos=p},restoreSelectionAfterUndo(){},restoreSelectionAfterRedo(){},afterEdit(){},handleCharFormatError:e=>{throw e},getCursorPosition:()=>pos,getSelectedTableRef:()=>null,isInCellSelectionMode:()=>false,textarea:{focus(){}}});
 return {doc,outer,nested,wasm,input,services:{wasm,getInputHandler:()=>input},pos:()=>pos};
}
function withAlerts(f){const old=globalThis.alert;let alerts=[];globalThis.alert=x=>alerts.push(x);try{return f(alerts)}finally{if(old===undefined)delete globalThis.alert;else globalThis.alert=old}}
const ops=[['table:insert-row-above',3,2],['table:insert-row-below',3,2],['table:insert-col-left',2,3],['table:insert-col-right',2,3],['table:delete-row',1,2],['table:delete-col',2,1]];
for(const [id,rows,cols] of ops)test(id+' uses actual editor history and targets nested table',()=>withAlerts(alerts=>{
 const x=setup();try{
  const before=Buffer.from(x.doc.exportHwp());let originalCalled=false;
  const cmd=guardNestedTableCommands([{id,execute(){originalCalled=true}}])[0];cmd.execute(x.services);
  assert.equal(originalCalled,false);assert.equal(alerts.length,0);
  let dim=J(x.doc.getTableDimensionsByPath(0,x.outer.paraIdx,JSON.stringify(x.nested.cellPath)));assert.equal(dim.rowCount,rows);assert.equal(dim.colCount,cols);
  assert.equal(J(x.doc.getTableDimensions(0,x.outer.paraIdx,x.outer.controlIdx)).rowCount,2);
  assert.equal(x.input.history.canUndo(),true);x.input.handleUndo();assert.deepEqual(Buffer.from(x.doc.exportHwp()),before);assert.equal(x.input.history.canRedo(),true);x.input.handleRedo();
  dim=J(x.doc.getTableDimensionsByPath(0,x.outer.paraIdx,JSON.stringify(x.nested.cellPath)));assert.equal(dim.rowCount,rows);assert.equal(dim.colCount,cols);
  const cellPath=x.pos().cellPath;assert.equal(x.pos().cellIndex,cellPath[0].cellIndex);assert.equal(x.pos().cellParaIndex,cellPath[0].cellParaIndex);const info=J(x.doc.getCellInfoByPath(0,x.outer.paraIdx,JSON.stringify(cellPath)));assert.ok(info.row<rows&&info.col<cols);
 }finally{x.doc.free()}
}));
test('actual history restores first mutation if a second insertion is rejected',()=>withAlerts(alerts=>{const x=setup();try{const before=Buffer.from(x.doc.exportHwp()),original=x.wasm.insertTableRowByPath.bind(x.wasm);let calls=0;x.wasm.insertTableRowByPath=(...args)=>++calls===2?{ok:false}:original(...args);const result=awaitImportPerform(x.services);assert.equal(result.status,'failed');assert.deepEqual(Buffer.from(x.doc.exportHwp()),before);assert.equal(x.input.history.lastFailureRecovery,'restored');assert.equal(alerts.length,1)}finally{x.doc.free()}}));
import {performNestedStructure} from '../public/rhwp/nested-structure-ui.mjs';
function awaitImportPerform(services){return performNestedStructure(services,'row-above',2)}

test('deeply nested consecutive insertion and deletion keep outer cursor context across undo and redo',()=>withAlerts(alerts=>{const x=setup();try{
 const before=Buffer.from(x.doc.exportHwp()),mid=structuredClone(x.nested.cellPath),inner=J(x.doc.createTableInCellByPath(0,x.outer.paraIdx,JSON.stringify(mid),0,JSON.stringify({rowCount:2,colCount:2}))).cellPath;
 x.doc.insertTextInCellByPath(0,x.outer.paraIdx,JSON.stringify(inner),0,'깊은글');
 x.input.cursor.moveTo({...x.pos(),cellPath:inner,cellIndex:inner[0].cellIndex,cellParaIndex:inner[0].cellParaIndex,paragraphIndex:0,charOffset:1});
 const assertOuter=()=>{const pos=x.pos();assert.equal(pos.cellIndex,pos.cellPath[0].cellIndex);assert.equal(pos.cellParaIndex,pos.cellPath[0].cellParaIndex);assert.equal(pos.controlIndex,pos.cellPath[0].controlIndex);return pos};
 const p0=assertOuter();assert.equal(p0.cellPath.length,3);assert.equal(performNestedStructure(x.services,'row-above').status,'applied');let p1=assertOuter();assert.equal(J(x.doc.getCellInfoByPath(0,x.outer.paraIdx,JSON.stringify(p1.cellPath))).row,1);
 x.input.handleUndo();assertOuter();x.input.handleRedo();assertOuter();assert.equal(performNestedStructure(x.services,'col').status,'applied');assertOuter();x.input.handleUndo();assertOuter();x.input.handleRedo();assertOuter();assert.equal(alerts.length,0);
 }finally{x.doc.free()}}));

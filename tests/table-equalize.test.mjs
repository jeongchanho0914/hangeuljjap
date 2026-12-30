import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createEqualizeTableOperation,executeEqualizeTableSelection} from '../public/rhwp/table-equalize.mjs';
const base=new URL('../public/rhwp/',import.meta.url);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',base))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,base))))) });
const parse=JSON.parse;
function setup(){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();
 const {paraIdx:p,controlIdx:c}=parse(doc.createTable(0,0,0,2,3));
 for(let i=0;i<6;i++)doc.insertTextInCell(0,p,c,i,0,0,`Equalize-${i}`);
 const context={sec:0,ppi:p,ci:c},range={startRow:0,startCol:0,endRow:1,endCol:2};
 const cursor={sectionIndex:0,paragraphIndex:p,charOffset:0,parentParaIndex:p,controlIndex:c,cellIndex:1,cellParaIndex:0,cellPath:[{controlIndex:c,cellIndex:1,cellParaIndex:0}]};
 const service={doc,getTableDimensions:(sec,para,ctrl)=>parse(doc.getTableDimensions(sec,para,ctrl))};
 return {doc,p,c,context,range,cursor,service};
}
function sizes(doc,p,c,key){return Array.from({length:6},(_,i)=>parse(doc.getCellProperties(0,p,c,i))[key]);}
function contents(doc){const text=parse(doc.getTextFileUnicode());return Array.from({length:6},(_,i)=>text.includes(`Equalize-${i}`));}
function roundtrip(doc,p,c,axis,expected){
 for(const type of ['Hwp','Hwpx']){
  const copy=new engine.HwpDocument(doc[`export${type}`]());try{assert.deepEqual(sizes(copy,p,c,axis),expected);assert.deepEqual(contents(copy),Array(6).fill(true))}finally{copy.free()}
 }
}

test('equalizing width preserves text and sizes through save; snapshot restores previous widths',()=>{
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,3].map(cellIdx=>({cellIdx,widthDelta:1000})).concat([1,4].map(cellIdx=>({cellIdx,widthDelta:-1000})))));
  const before=sizes(doc,p,c,'width'),snapshot=doc.saveSnapshot();assert.notEqual(before[0],before[1]);
  const operation=createEqualizeTableOperation({axis:'width',context,range,cursor});assert.ok(operation);
  const afterCursor=operation(service),after=sizes(doc,p,c,'width');
  assert.ok(Math.max(...after)-Math.min(...after)<=1);assert.equal(afterCursor.cellIndex,afterCursor.cellPath[0].cellIndex);
  roundtrip(doc,p,c,'width',after);doc.restoreSnapshot(snapshot);assert.deepEqual(sizes(doc,p,c,'width'),before);doc.discardSnapshot(snapshot);
 }finally{doc.free()}
});

test('equalizing height preserves cell data through HWP and HWPX',()=>{
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,1,2].map(cellIdx=>({cellIdx,heightDelta:1000})).concat([3,4,5].map(cellIdx=>({cellIdx,heightDelta:2000})))));
  const before=sizes(doc,p,c,'height');assert.notEqual(before[0],before[3]);
  createEqualizeTableOperation({axis:'height',context,range,cursor})(service);
  const after=sizes(doc,p,c,'height');assert.ok(Math.max(...after)-Math.min(...after)<=1);roundtrip(doc,p,c,'height',after);
 }finally{doc.free()}
});

test('part of a row equalizes without altering dimensions of unselected cells',()=>{
 const {doc,p,c,context,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,3].map(cellIdx=>({cellIdx,widthDelta:1000})).concat([1,4].map(cellIdx=>({cellIdx,widthDelta:-1000})))));
  const before=sizes(doc,p,c,'width'),range={startRow:0,startCol:0,endRow:0,endCol:1};
  createEqualizeTableOperation({axis:'width',context,range,cursor})(service);
  const after=sizes(doc,p,c,'width');assert.ok(Math.abs(after[0]-after[1])<=1);assert.deepEqual(after.slice(2),before.slice(2));
  roundtrip(doc,p,c,'width',after);
 }finally{doc.free()}
});

test('unsupported selections are rejected before the document can be changed',()=>{
 const {doc,context,range,cursor}=setup();try{
  const common={axis:'width',context,range,cursor};
  assert.equal(createEqualizeTableOperation({...common,excluded:true}),null);
  assert.equal(createEqualizeTableOperation({...common,context:{...context,cellPath:[{},{}]}}),null);
  assert.equal(createEqualizeTableOperation({...common,range:{...range,endCol:0}}),null);
  assert.equal(createEqualizeTableOperation({...common,cursor:{...cursor,parentParaIndex:999}}),null);
  assert.throws(()=>createEqualizeTableOperation({...common,axis:'diagonal'}),/Invalid equalize axis/);
 }finally{doc.free()}
});

test('cursor follows the engine cell map and stale ranges fail closed',()=>{
 const common={axis:'width',context:{sec:0,ppi:1,ci:2},range:{startRow:0,startCol:0,endRow:0,endCol:1},cursor:{sectionIndex:0,parentParaIndex:1,controlIndex:2,cellIndex:1,cellParaIndex:0,cellPath:[{controlIndex:2,cellIndex:1,cellParaIndex:0}]}};
 const operation=createEqualizeTableOperation(common);
 const fake={getTableDimensions:()=>({rowCount:1,colCount:2,cellCount:2}),doc:{equalizeTableCellSizes:()=>JSON.stringify({ok:true,cellMap:[1,0]})}};
 const moved=operation(fake);assert.equal(moved.cellIndex,0);assert.equal(moved.cellPath[0].cellIndex,0);assert.equal(common.cursor.cellIndex,1);
 assert.throws(()=>operation({...fake,getTableDimensions:()=>({rowCount:1,colCount:1})}),/다시 선택/);
 assert.throws(()=>operation({...fake,doc:{equalizeTableCellSizes:()=>JSON.stringify({ok:true,cellMap:[]})}}),/변경을 취소/);
});


test('editor snapshot history rolls back engine mutations on failure and supports undo/redo',async()=>{
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('Mm=class{cursorBefore;'),end=bundle.indexOf(',Nm=class extends Mm',start);
 assert.ok(start>=0 && end>start,'the real editor snapshot command exists');
 const scope=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end)+';',scope);
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,3].map(cellIdx=>({cellIdx,widthDelta:1000})).concat([1,4].map(cellIdx=>({cellIdx,widthDelta:-1000})))));
  const initial=sizes(doc,p,c,'width');
  Object.assign(service,{saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>doc.restoreSnapshot(id),discardSnapshot:id=>doc.discardSnapshot(id)});
  const operation=createEqualizeTableOperation({axis:'width',context,range,cursor});let calls=0;
  const originalDimensions=service.getTableDimensions;
  service.getTableDimensions=(...args)=>++calls===1?originalDimensions(...args):{rowCount:2,colCount:3,cellCount:0};
  const failed=new scope.Mm('equalizeTableCellSizes',cursor,cursor,operation);
  assert.throws(()=>failed.execute(service),/변경을 취소/);assert.equal(failed.failureRecovery(),'restored');
  assert.deepEqual(sizes(doc,p,c,'width'),initial);assert.deepEqual(contents(doc),Array(6).fill(true));
  service.getTableDimensions=originalDimensions;
  const command=new scope.Mm('equalizeTableCellSizes',cursor,cursor,operation);
  command.execute(service);const changed=sizes(doc,p,c,'width');assert.notDeepEqual(changed,initial);
  command.undo(service);assert.deepEqual(sizes(doc,p,c,'width'),initial);
  command.execute(service);assert.deepEqual(sizes(doc,p,c,'width'),changed);command.discard(service);
 }finally{doc.free()}
});

test('selection is left intact if equalizing is unsupported, rejected, or fails',()=>{
 const {doc,context,range,cursor,service}=setup();try{
  let exits=0,focuses=0;
  const input={getCellTableContext:()=>context,getSelectedCellRange:()=>range,getCursorPosition:()=>cursor,
    hasExcludedCellSelection:()=>false,exitCellSelectionMode:()=>exits++,textarea:{focus:()=>focuses++},
    executeOperation:()=>{}};
  assert.equal(executeEqualizeTableSelection({...input,hasExcludedCellSelection:()=>true},'width').status,'unsupported');
  assert.equal(executeEqualizeTableSelection(input,'width').status,'rejected');
  assert.equal(executeEqualizeTableSelection({...input,executeOperation:()=>{throw Error('failure')}},'width').status,'failed');
  assert.equal(exits,0);assert.equal(focuses,0);
  const success={...input,executeOperation:job=>job.operation(service)};
  assert.equal(executeEqualizeTableSelection(success,'width').status,'applied');assert.equal(exits,1);assert.equal(focuses,1);
 }finally{doc.free()}
});

test('equalizing a selection containing merged cells preserves merge spans and cell text',()=>{
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.mergeTableCells(0,p,c,0,0,1,0);
  doc.resizeTableCells(0,p,c,JSON.stringify([{cellIdx:0,widthDelta:1000},{cellIdx:1,widthDelta:-1000},{cellIdx:3,widthDelta:-1000}]));
  const operation=createEqualizeTableOperation({axis:'width',context,range,cursor});operation(service);
  const dimensions=parse(doc.getTableDimensions(0,p,c));assert.equal(dimensions.cellCount,5);
  const infos=Array.from({length:dimensions.cellCount},(_,i)=>parse(doc.getCellInfo(0,p,c,i)));
  assert.ok(infos.some(info=>info.rowSpan===2 && info.colSpan===1));
  const widths=Array.from({length:dimensions.cellCount},(_,i)=>parse(doc.getCellProperties(0,p,c,i)).width);
  assert.ok(Math.max(...widths)-Math.min(...widths)<=1);
  for(const type of ['Hwp','Hwpx']){
    const copy=new engine.HwpDocument(doc[`export${type}`]());try{
      assert.deepEqual(parse(copy.getTableDimensions(0,p,c)),dimensions);
      assert.deepEqual(Array.from({length:dimensions.cellCount},(_,i)=>parse(copy.getCellInfo(0,p,c,i))),infos);
      assert.deepEqual(contents(copy),Array(6).fill(true));
    }finally{copy.free()}
  }
 }finally{doc.free()}
});


test('real editor operation boundary propagates refresh errors and preserves the selection',async()=>{
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const between=(a,b)=>{const i=bundle.indexOf(a),j=bundle.indexOf(b,i);assert.ok(i>=0&&j>i);return bundle.slice(i,j)};
 const scope=vm.createContext({structuredClone});
 vm.runInContext('var '+between('Mm=class{cursorBefore;',',Nm=class extends Mm')+';var Nm=class extends Mm{},Pm=class extends Mm{};class TestHandler{'+between('withCommandErrorBoundary(e,t){','handleCharFormatError(e){')+between('executeOperation(e){','async executeDocumentAgentOperation(e,t){')+'};globalThis.TestHandler=TestHandler;',scope);
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,3].map(cellIdx=>({cellIdx,widthDelta:1000})).concat([1,4].map(cellIdx=>({cellIdx,widthDelta:-1000})))));
  const before=sizes(doc,p,c,'width');
  Object.assign(service,{saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>doc.restoreSnapshot(id),discardSnapshot:id=>doc.discardSnapshot(id)});
  let exits=0,focuses=0;const h=new scope.TestHandler();
  Object.assign(h,{commandErrors:null,wasm:service,isOperationAllowedInEditMode:()=>true,
    cursor:{getPosition:()=>cursor,getRect:()=>null,moveTo:()=>{},resetPreferredX:()=>{}},
    history:{execute:command=>command.execute(service)},caretLayoutReveal:{requestFor:()=>{}},
    refreshAfterOperation:()=>{throw Error('render failed')},
    getCellTableContext:()=>context,getSelectedCellRange:()=>range,getCursorPosition:()=>cursor,
    hasExcludedCellSelection:()=>false,exitCellSelectionMode:()=>exits++,textarea:{focus:()=>focuses++}});
  const result=executeEqualizeTableSelection(h,'width');
  assert.equal(result.status,'failed_after_change');assert.match(result.error.message,/render failed/);
  assert.notDeepEqual(sizes(doc,p,c,'width'),before,'refresh failure occurs after mutation, so it cannot be called a rollback');
  assert.equal(exits,0);assert.equal(focuses,0);
 }finally{doc.free()}
});

async function getBundledEqualizeCommand(axis,helper,showAlert){
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const id=axis==='height'?'table:cell-height-equal':'table:cell-width-equal';
 const following=axis==='height'?'table:cell-width-equal':'table:formula';
 const start=bundle.indexOf('{id:`'+id+'`'),end=bundle.indexOf('},{id:`'+following+'`',start);
 assert.ok(start>=0&&end>start,`actual ${id} command exists`);
 const scope=vm.createContext({k:key=>key,__rhwpExecuteEqualizeTableSelection:helper,alert:showAlert});
 return vm.runInContext('('+bundle.slice(start,end+1)+')',scope);
}

test('actual table commands select the correct axis and display accurate error messages',async()=>{
 for(const axis of ['height','width']){
  let result='applied',lastAxis=null,alerts=[],handler={};
  const command=await getBundledEqualizeCommand(axis,(input,kind)=>{assert.equal(input,handler);lastAxis=kind;return {status:result}},text=>alerts.push(text));
  assert.equal(command.canExecute({inCellSelectionMode:true}),true);assert.equal(command.canExecute({inCellSelectionMode:false}),false);
  const invoke=()=>command.execute({getInputHandler:()=>handler});
  invoke();assert.equal(lastAxis,axis);assert.deepEqual(alerts,[]);
  result='unsupported';invoke();assert.match(alerts.pop(),/연속된 여러 셀/);
  result='failed';invoke();assert.match(alerts.pop(),/실패/);
  result='failed_after_change';invoke();assert.match(alerts.pop(),/변경되었을 수/);
  result='rejected';invoke();assert.match(alerts.pop(),/현재 편집 상태/);
 }
});

test('actual width command executes engine operation and exits selection only after success',async()=>{
 const {doc,p,c,context,range,cursor,service}=setup();try{
  doc.resizeTableCells(0,p,c,JSON.stringify([0,3].map(cellIdx=>({cellIdx,widthDelta:1000})).concat([1,4].map(cellIdx=>({cellIdx,widthDelta:-1000})))));
  let exited=0,focused=0,alerts=[];
  const input={getCellTableContext:()=>context,getSelectedCellRange:()=>range,getCursorPosition:()=>cursor,hasExcludedCellSelection:()=>false,
    exitCellSelectionMode:()=>exited++,textarea:{focus:()=>focused++},executeOperation:job=>job.operation(service)};
  const command=await getBundledEqualizeCommand('width',executeEqualizeTableSelection,text=>alerts.push(text));
  command.execute({getInputHandler:()=>input});const after=sizes(doc,p,c,'width');
  assert.ok(Math.max(...after)-Math.min(...after)<=1);assert.equal(exited,1);assert.equal(focused,1);assert.deepEqual(alerts,[]);
  assert.deepEqual(contents(doc),Array(6).fill(true));
 }finally{doc.free()}
});

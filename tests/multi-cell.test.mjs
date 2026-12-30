import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
import {captureSelectedCells,mergeSelectedCellPatch,planSelectedCellChanges,applySelectedCells} from '../public/rhwp/multi-cell.mjs';
const root=new URL('../public/rhwp/',import.meta.url);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root))))) });
const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8'),from=bundle.indexOf('Mm=class{'),to=bundle.indexOf(',Nm=class',from);assert.ok(from>=0&&to>from);
const ctx=vm.createContext({});vm.runInContext('var '+bundle.slice(from,to)+';',ctx);
const borders=['borderLeft','borderRight','borderTop','borderBottom'];
function setup(){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();
 const {paraIdx:ppi,controlIdx:ci}=JSON.parse(doc.createTable(0,0,0,2,2));
 for(let index=0;index<4;index++){
  doc.insertTextInCell(0,ppi,ci,index,0,0,`CELL-${index}`);
  const border=Object.fromEntries(borders.map((k,i)=>[k,{type:1,width:(index+i)%3,color:['#112233','#445566','#778899','#aabbcc'][index]}]));
  doc.setCellProperties(0,ppi,ci,index,JSON.stringify({...border,fillType:'solid',fillColor:['#113355','#224466','#335577','#446688'][index],patternColor:['#110000','#220000','#330000','#440000'][index],patternType:1,verticalAlign:index%3}));
 }
 const block={sec:0,ppi,ci,cellIndices:[0,1,3]},wasm={
  getTableDimensions:(...args)=>JSON.parse(doc.getTableDimensions(...args)),getCellInfo:(...args)=>JSON.parse(doc.getCellInfo(...args)),getCellProperties:(...args)=>JSON.parse(doc.getCellProperties(...args)),setCellProperties:(sec,p,c,i,obj)=>JSON.parse(doc.setCellProperties(sec,p,c,i,JSON.stringify(obj))),
  saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>doc.restoreSnapshot(id),discardSnapshot:id=>doc.discardSnapshot(id),
 };
 const props=()=>Array.from({length:4},(_,i)=>wasm.getCellProperties(0,ppi,ci,i));
 return {doc,ppi,ci,block,wasm,props};
}
test('selected cells change only requested attributes and retain each distinct border and fill through HWP/HWPX',()=>{
 const s=setup();try{
  const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),source=before[0];
  const patch={verticalAlign:2,...Object.fromEntries(borders.map(k=>[k,{...source[k]}])),fillType:'solid',fillColor:'#abcdef',patternColor:source.patternColor,patternType:source.patternType};patch.borderLeft.width=2;
  assert.notEqual(patch.borderLeft.width,source.borderLeft.width);assert.equal(applySelectedCells(s.wasm,capture,patch),3);
  const after=s.props();for(const i of [0,1,3]){
   assert.equal(after[i].verticalAlign,2);assert.equal(after[i].borderLeft.width,2);assert.equal(after[i].borderLeft.color,before[i].borderLeft.color);assert.equal(after[i].fillColor,'#abcdef');
   for(const k of ['borderTop','borderBottom'])assert.deepEqual(after[i][k],before[i][k]);assert.equal(after[i].patternColor,before[i].patternColor);assert.equal(after[i].patternType,before[i].patternType);
  }
  assert.deepEqual(after[0].borderRight,after[1].borderLeft);assert.deepEqual(after[2].borderRight,after[3].borderLeft);
  for(const k of Object.keys(before[2]))if(!['borderRight','borderFillId'].includes(k))assert.deepEqual(after[2][k],before[2][k]);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.doc['export'+format]());try{
   for(let i=0;i<4;i++){const p=JSON.parse(copy.getCellProperties(0,s.ppi,s.ci,i));for(const k of [...borders,'fillType','fillColor','patternColor','patternType','verticalAlign'])assert.deepEqual(p[k],after[i][k]);}
   const text=JSON.parse(copy.getTextFileUnicode());for(let i=0;i<4;i++)assert.match(text,new RegExp(`CELL-${i}`));
  }finally{copy.free()}}
 }finally{s.doc.free()}
});
test('one snapshot restores and reapplies a batch',()=>{
 const s=setup();try{const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),cursor={sectionIndex:0,paragraphIndex:0,charOffset:0};
  const command=new ctx.Mm('multiCellProps',cursor,cursor,wasm=>(applySelectedCells(wasm,capture,{verticalAlign:2}),cursor));command.execute(s.wasm);const after=s.props();assert.equal(after[0].verticalAlign,2);command.undo(s.wasm);assert.deepEqual(s.props(),before);command.execute(s.wasm);assert.deepEqual(s.props(),after);command.discard(s.wasm);
 }finally{s.doc.free()}
});
test('a failed later cell mutation restores earlier mutations through the actual snapshot command',()=>{
 const s=setup();try{const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),cursor={sectionIndex:0,paragraphIndex:0,charOffset:0},original=s.wasm.setCellProperties;let n=0;
  s.wasm.setCellProperties=(...args)=>++n===2?{ok:false}:original(...args);
  const command=new ctx.Mm('multiCellProps',cursor,cursor,wasm=>(applySelectedCells(wasm,capture,{verticalAlign:2}),cursor));assert.throws(()=>command.execute(s.wasm),/변경하지 못했습니다/);assert.deepEqual(s.props(),before);
 }finally{s.doc.free()}
});
test('stale, nested, invalid and dimension-changing requests fail before any write',()=>{
 const s=setup();try{const capture=captureSelectedCells(s.wasm,s.block,0);let writes=0;const setter=s.wasm.setCellProperties;s.wasm.setCellProperties=(...args)=>{writes++;return setter(...args)};
  assert.throws(()=>planSelectedCellChanges(s.wasm,capture,{width:100}),/크기/);assert.equal(writes,0);
  assert.throws(()=>captureSelectedCells(s.wasm,{...s.block,cellPath:[{},{}]},0),/확인/);assert.throws(()=>captureSelectedCells(s.wasm,{...s.block,cellIndices:[0,1,1]},0),/확인/);
  setter(0,s.ppi,s.ci,1,{verticalAlign:2});assert.throws(()=>applySelectedCells(s.wasm,capture,{verticalAlign:2}),/변경되었습니다/);assert.equal(writes,0);
 }finally{s.doc.free()}
});
test('unchanged properties cause no writes; a single color edit preserves target pattern',()=>{
 const a={fillType:'solid',fillColor:'#001122',patternColor:'#000000',patternType:1},b={fillType:'solid',fillColor:'#334455',patternColor:'#ffffff',patternType:2};
 assert.deepEqual(mergeSelectedCellPatch(a,b,{verticalAlign:undefined}),{});
 assert.deepEqual(mergeSelectedCellPatch(a,b,{...a,fillColor:'#abcdef'}),{...b,fillColor:'#abcdef'});
});
for(const side of borders)test(`shared ${side} changes keep other edges consistent`,()=>{
 const s=setup();try{const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),source=before[0];
  const patch=Object.fromEntries(borders.map(k=>[k,{...source[k]}]));patch[side].width=(source[side].width+1)%3;
  assert.equal(applySelectedCells(s.wasm,capture,patch),3);const after=s.props();
  for(const i of [0,1,3])assert.equal(after[i][side].width,patch[side].width);
 }finally{s.doc.free()}
});
test('conflicting settings for the same shared edge are rejected before writing',()=>{
 const s=setup();try{const capture=captureSelectedCells(s.wasm,s.block,0),original=s.props()[0],patch=Object.fromEntries(borders.map(k=>[k,{...original[k]}]));
  patch.borderLeft.width=(original.borderLeft.width+1)%3;patch.borderRight.width=(patch.borderLeft.width+1)%3;
  if(patch.borderRight.width===original.borderRight.width)patch.borderRight.width=(patch.borderRight.width+1)%3;
  let writes=0,fn=s.wasm.setCellProperties;s.wasm.setCellProperties=(...args)=>{writes++;return fn(...args)};
  assert.throws(()=>applySelectedCells(s.wasm,capture,patch),/같은 공유 테두리/);assert.equal(writes,0);
 }finally{s.doc.free()}
});
test('merged table shared-edge changes are rejected before writing',()=>{
 const s=setup();try{JSON.parse(s.doc.mergeTableCells(0,s.ppi,s.ci,0,0,0,1));const block={...s.block,cellIndices:[0,1]},capture=captureSelectedCells(s.wasm,block,0),original=s.wasm.getCellProperties(0,s.ppi,s.ci,0),patch=Object.fromEntries(borders.map(k=>[k,{...original[k]}]));patch.borderLeft.width=(original.borderLeft.width+1)%3;
  let writes=0,fn=s.wasm.setCellProperties;s.wasm.setCellProperties=(...args)=>{writes++;return fn(...args)};
  assert.throws(()=>applySelectedCells(s.wasm,capture,patch),/병합/);assert.equal(writes,0);
 }finally{s.doc.free()}
});
test('batch editing a copy of the supplied HWP preserves its text through HWP/HWPX',{skip:!process.env.HWP_TEST_FIXTURE},async()=>{
 const doc=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));try{
  const hit=JSON.parse(doc.searchAllText('금융',true,true)).find(x=>x.cellContext);assert.ok(hit,'fixture contains a table cell');
  const {parentPara:ppi,ctrlIdx:ci}=hit.cellContext,sec=hit.sec,dims=JSON.parse(doc.getTableDimensions(sec,ppi,ci));assert.ok(dims.cellCount>=3);
  const wasm={getTableDimensions:(...a)=>JSON.parse(doc.getTableDimensions(...a)),getCellInfo:(...a)=>JSON.parse(doc.getCellInfo(...a)),getCellProperties:(...a)=>JSON.parse(doc.getCellProperties(...a)),setCellProperties:(x,y,z,i,o)=>JSON.parse(doc.setCellProperties(x,y,z,i,JSON.stringify(o)))};
  const block={sec,ppi,ci,cellIndices:[0,1,2]},capture=captureSelectedCells(wasm,block,0),before=JSON.parse(doc.getTextFileUnicode()),align=(capture.cells[0].properties.verticalAlign+1)%3;
  applySelectedCells(wasm,capture,{verticalAlign:align});assert.equal(JSON.parse(doc.getTextFileUnicode()),before);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(doc['export'+format]());try{assert.equal(JSON.parse(copy.getTextFileUnicode()),before);for(const i of block.cellIndices)assert.equal(JSON.parse(copy.getCellProperties(sec,ppi,ci,i)).verticalAlign,align)}finally{copy.free()}}
 }finally{doc.free()}
});

test('explicitly reselecting the reference fill color standardizes selected cells without changing patterns',()=>{
 const s=setup();try{
  const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),reference=before[0];
  assert.notEqual(before[1].fillColor,reference.fillColor);
  const patch={fillType:'solid',fillColor:reference.fillColor,patternColor:reference.patternColor,patternType:reference.patternType};
  assert.equal(applySelectedCells(s.wasm,capture,patch,new Set(['fillColor'])),3);
  const after=s.props();for(const i of [0,1,3]){assert.equal(after[i].fillColor,reference.fillColor);assert.equal(after[i].patternColor,before[i].patternColor);assert.equal(after[i].patternType,before[i].patternType)}
  assert.equal(after[2].fillColor,before[2].fillColor);
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.doc['export'+format]());try{for(const i of [0,1,3]){const props=JSON.parse(copy.getCellProperties(0,s.ppi,s.ci,i));assert.equal(props.fillColor,reference.fillColor);assert.equal(props.patternColor,before[i].patternColor)}}finally{copy.free()}}
 }finally{s.doc.free()}
});

test('explicitly reapplying the reference left border standardizes selected edges and shared neighbors',()=>{
 const s=setup();try{
  const before=s.props(),capture=captureSelectedCells(s.wasm,s.block,0),reference=before[0];
  assert.notDeepEqual(before[3].borderLeft,reference.borderLeft);
  const patch=Object.fromEntries(borders.map(k=>[k,{...reference[k]}]));
  assert.equal(applySelectedCells(s.wasm,capture,patch,new Set(['borderLeft'])),3);
  const after=s.props();for(const i of [0,1,3])assert.deepEqual(after[i].borderLeft,reference.borderLeft);
  assert.deepEqual(after[0].borderRight,after[1].borderLeft);assert.deepEqual(after[2].borderRight,after[3].borderLeft);
  for(const i of [0,1,2,3]){assert.equal(after[i].fillColor,before[i].fillColor);assert.equal(after[i].patternColor,before[i].patternColor)}
  for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(s.doc['export'+format]());try{for(const i of [0,1,3])assert.deepEqual(JSON.parse(copy.getCellProperties(0,s.ppi,s.ci,i)).borderLeft,reference.borderLeft)}finally{copy.free()}}
 }finally{s.doc.free()}
});

// Future ByPath API contract: these tests are expected to fail on v41, where
// the row/column methods do not yet exist. Do not ship without real UI tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url).pathname;
const source=await readFile(process.env.RHWP_JS??root+'rhwp.js');
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const wasm=process.env.RHWP_WASM?await readFile(process.env.RHWP_WASM):Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))));
await engine.default({module_or_path:wasm});
const J=JSON.parse;
function make(){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();
 const out=J(doc.createTable(0,0,0,2,2));
 doc.insertTextInCell(0,out.paraIdx,out.controlIdx,0,0,0,'외부');
 const parent=[{controlIndex:out.controlIdx,cellIndex:3,cellParaIndex:0}];
 const nested=J(doc.createTableInCellByPath(0,out.paraIdx,JSON.stringify(parent),0,JSON.stringify({rowCount:2,colCount:2})));
 const path=nested.cellPath.map(x=>({...x}));path.at(-1).cellIndex=0;path.at(-1).cellParaIndex=0;
 doc.insertTextInCellByPath(0,out.paraIdx,JSON.stringify(path),0,'안쪽');
 return {doc,out,path};
}
const dims=(doc,out,path)=>J(doc.getTableDimensionsByPath(0,out.paraIdx,JSON.stringify(path)));
const outside=(doc,out)=>J(doc.getTableDimensions(0,out.paraIdx,out.controlIdx));
function texts(doc,out,path){const n=dims(doc,out,path).cellCount;return Array.from({length:n},(_,i)=>{const p=path.map(x=>({...x}));p.at(-1).cellIndex=i;return doc.getTextInCellByPath(0,out.paraIdx,JSON.stringify(p),0,100)});}
const methods=[
 ['insertTableRowByPath',[0,false],3,2],
 ['insertTableRowByPath',[1,true],3,2],
 ['insertTableColumnByPath',[0,false],2,3],
 ['insertTableColumnByPath',[1,true],2,3],
 ['deleteTableRowByPath',[1],1,2],
 ['deleteTableColumnByPath',[1],2,1],
];
for(const [name,args,rows,cols] of methods)test(name+' targets nested table, persists and undoes',()=>{
 const {doc,out,path}=make();const before=doc.exportHwp();
 try{
  assert.equal(typeof doc[name],'function',name+' must exist');
  const snap=doc.saveSnapshot();
  assert.equal(J(doc[name](0,out.paraIdx,JSON.stringify(path),...args)).ok,true);
  assert.equal(dims(doc,out,path).rowCount,rows);assert.equal(dims(doc,out,path).colCount,cols);
  assert.equal(outside(doc,out).rowCount,2);assert.equal(outside(doc,out).colCount,2);
  assert.equal(doc.getTextInCell(0,out.paraIdx,out.controlIdx,0,0,0,2),'외부');
  assert.ok(texts(doc,out,path).includes('안쪽'));
  for(const ext of ['Hwp','Hwpx']){const saved=new engine.HwpDocument(doc['export'+ext]());try{assert.equal(dims(saved,out,path).rowCount,rows);assert.equal(dims(saved,out,path).colCount,cols);assert.equal(outside(saved,out).rowCount,2);assert.ok(texts(saved,out,path).includes('안쪽'));}finally{saved.free()}}
  doc.restoreSnapshot(snap);assert.deepEqual(doc.exportHwp(),before);doc.discardSnapshot(snap);
 }finally{doc.free()}
});
test('invalid nested path or index rejects without changing document',()=>{
 const {doc,out,path}=make();try{assert.equal(typeof doc.insertTableRowByPath,'function');const before=doc.exportHwp();
  assert.throws(()=>doc.insertTableRowByPath(0,out.paraIdx,JSON.stringify(path),65535,false));
  assert.deepEqual(doc.exportHwp(),before);
  const bad=path.map(x=>({...x}));bad[0].cellIndex=65535;
  assert.throws(()=>doc.insertTableRowByPath(0,out.paraIdx,JSON.stringify(bad),0,false));
  assert.deepEqual(doc.exportHwp(),before);
 }finally{doc.free()}
});

test('out-of-range and empty paths do not change document',()=>{
 const {doc,out,path}=make();try{const before=doc.exportHwp();
  for(const [bad,idx] of [[[],0],[path,65536],[path.map((x,i)=>i===path.length-1?{...x,cellIndex:65535}:x),0],[path.map((x,i)=>i===path.length-1?{...x,cellParaIndex:65535}:x),0]])
   assert.throws(()=>doc.insertTableRowByPath(0,out.paraIdx,JSON.stringify(bad),idx,false));
  assert.deepEqual(doc.exportHwp(),before);
 }finally{doc.free()}
});

test('ancestor table zone causes explicit atomic rejection',()=>{
 const {doc,out,path}=make();try{
  assert.equal(J(doc.setCellZoneProperties(0,out.paraIdx,out.controlIdx,0,0,1,1,JSON.stringify({fillType:'solid',fillColor:'#ff0000'}))).ok,true);
  const before=doc.exportHwp();
  assert.throws(()=>doc.insertTableRowByPath(0,out.paraIdx,JSON.stringify(path),0,false),/지원하지/);
  assert.deepEqual(doc.exportHwp(),before);
 }finally{doc.free()}
});

test('three-level nested table changes only innermost and restores snapshot',()=>{
 const {doc,out,path}=make();try{
  const inner=J(doc.createTableInCellByPath(0,out.paraIdx,JSON.stringify(path),0,JSON.stringify({rowCount:2,colCount:2})));
  const target=inner.cellPath.map(x=>({...x}));target.at(-1).cellIndex=0;target.at(-1).cellParaIndex=0;
  doc.insertTextInCellByPath(0,out.paraIdx,JSON.stringify(target),0,'깊이');
  const before=doc.exportHwp(), snap=doc.saveSnapshot();
  assert.equal(J(doc.insertTableColumnByPath(0,out.paraIdx,JSON.stringify(target),0,true)).ok,true);
  assert.equal(dims(doc,out,target).colCount,3);assert.equal(dims(doc,out,path).colCount,2);assert.equal(outside(doc,out).colCount,2);
  for(const ext of ['Hwp','Hwpx']){const reopened=new engine.HwpDocument(doc['export'+ext]());try{assert.equal(dims(reopened,out,target).colCount,3);assert.equal(outside(reopened,out).colCount,2)}finally{reopened.free()}}
  doc.restoreSnapshot(snap);assert.deepEqual(doc.exportHwp(),before);doc.discardSnapshot(snap);
 }finally{doc.free()}
});

test('event reports nested path and operation',()=>{
 const {doc,out,path}=make();try{
  doc.insertTableRowByPath(0,out.paraIdx,JSON.stringify(path),0,false);
  const events=J(doc.getEventLog()).events;const event=events.findLast(e=>e.type==='CellTableStructureChanged');
  assert.ok(event);assert.equal(event.operation,'insertRow');assert.deepEqual(event.cellPath,path);
 }finally{doc.free()}
});

for(const name of ['zone','merged'])test(`target ${name} table rejects edit without touching document`,async()=>{
 const doc=new engine.HwpDocument(await readFile(new URL(`./fixtures/nested-${name}.hwpx`,import.meta.url)));
 try{
  const path=[{controlIndex:2,cellIndex:3,cellParaIndex:0},{controlIndex:0,cellIndex:0,cellParaIndex:0}];
  const initial=J(doc.getTableDimensionsByPath(0,0,JSON.stringify(path)));assert.equal(initial.rowCount,2);
  if(name==='merged')assert.equal(initial.cellCount,3);
  const before=doc.exportHwp();
  assert.throws(()=>doc.insertTableRowByPath(0,0,JSON.stringify(path),0,false),/지원하지/);
  assert.deepEqual(doc.exportHwp(),before);
 }finally{doc.free()}
});

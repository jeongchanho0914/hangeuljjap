import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {makeCharFormatCommand,getBodySelectionRects} from '../public/rhwp/cross-section-format.mjs';
import {planFontLanguageRuns} from '../public/rhwp/font-language-runs.mjs';
const root=new URL('../public/rhwp/',import.meta.url);
const source=await readFile(new URL('rhwp.js',root));
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const bytes=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,root)))));
await engine.default({module_or_path:bytes});
const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');
const x=bundle.indexOf('Xp=class{'),y=bundle.indexOf(';function Zp(e,t)',x),m=bundle.indexOf('Mm=class{cursorBefore;'),n=bundle.indexOf(',Nm=class extends Mm',m);
assert.ok(x>=0&&y>x&&m>=0&&n>m);
const notices=[];
const ctx=vm.createContext({U:p=>p.parentParaIndex!==undefined,Ep:p=>p.cellPath?.length?p.cellPath.at(-1).cellParaIndex:p.cellParaIndex,
 wp:(p,n)=>JSON.stringify(p.cellPath.map((x,i)=>i===p.cellPath.length-1?{...x,cellParaIndex:n}:x)),
 Ps:()=>false,Ms:class extends Error{},Ns:class extends AggregateError{},alert:m=>notices.push(m),__rhwpPlanFontLanguageRuns:planFontLanguageRuns});
vm.runInContext('var '+bundle.slice(x,y)+';var '+bundle.slice(m,n)+';',ctx);
const pos=(sectionIndex,paragraphIndex,charOffset)=>({sectionIndex,paragraphIndex,charOffset});
function setup(){
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'AAAABBBBCCCC');d.splitSection(0,0,4);d.splitSection(1,0,4);
 return {d,bridge:wrap(d)};
}
function wrap(d){return {borrowDocumentHandle:()=>d,getSectionCount:()=>d.getSectionCount(),getParagraphCount:s=>d.getParagraphCount(s),getParagraphLength:(s,p)=>d.getParagraphLength(s,p),getSelectionRects:(...x)=>JSON.parse(d.getSelectionRects(...x)),
  getTableDimensions:(...x)=>JSON.parse(d.getTableDimensions(...x)),getCellParagraphLengthByPath:(...x)=>d.getCellParagraphLengthByPath(...x),
  getCharShapeRunsInCellByPath:(...x)=>JSON.parse(d.getCharShapeRunsInCellByPath(...x)),applyCharFormatInCellByPath:(...x)=>JSON.parse(d.applyCharFormatInCellByPath(...x)),setCharShapeRunsInCellByPath:(s,p,path,a,b,r)=>d.setCharShapeRunsInCellByPath(s,p,path,a,b,JSON.stringify(r)),
  getCellCharPropertiesAtByPath:(...x)=>JSON.parse(d.getCellCharPropertiesAtByPath(...x)),
  getCharShapeRuns:(...x)=>JSON.parse(d.getCharShapeRuns(...x)),applyCharFormat:(...x)=>JSON.parse(d.applyCharFormat(...x)),setCharShapeRuns:(s,p,a,b,r)=>d.setCharShapeRuns(s,p,a,b,JSON.stringify(r)),
  getCharPropertiesAt:(...x)=>JSON.parse(d.getCharPropertiesAt(...x)),findOrCreateFontIdForLang:(...x)=>d.findOrCreateFontIdForLang(...x),
  saveSnapshot:()=>d.saveSnapshot(),restoreSnapshot:id=>d.restoreSnapshot(id),discardSnapshot:id=>d.discardSnapshot(id),
  runInBatch:f=>{d.beginBatch();try{return f()}finally{d.endBatch()}}};
}
const bolds=(d,s)=>Array.from({length:4},(_,i)=>JSON.parse(d.getCharPropertiesAt(s,0,i)).bold);
test('three body sections format exactly the selected text and survive both formats',()=>{
 const {d,bridge}=setup();try{const original=d.exportHwp(),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,2),pos(2,0,2),{bold:true});cmd.execute(bridge);
  assert.deepEqual(bolds(d,0),[false,false,true,true]);assert.deepEqual(bolds(d,1),[true,true,true,true]);assert.deepEqual(bolds(d,2),[true,true,false,false]);
  for(const type of ['Hwp','Hwpx']){const c=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(bolds(c,0),[false,false,true,true]);assert.deepEqual(bolds(c,1),[true,true,true,true]);assert.deepEqual(bolds(c,2),[true,true,false,false])}finally{c.free()}}
  cmd.undo(bridge);assert.deepEqual(d.exportHwp(),original);cmd.execute(bridge);assert.deepEqual(bolds(d,1),[true,true,true,true]);cmd.discard(bridge);
 }finally{d.free()}
});
test('failure in later section restores all earlier sections',()=>{
 const {d,bridge}=setup();try{const before=d.exportHwp(),original=bridge.applyCharFormat;bridge.applyCharFormat=(s,...rest)=>{if(s===1)throw Error('test failure');return original(s,...rest)};
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,2),pos(2,0,2),{bold:true});assert.throws(()=>cmd.execute(bridge));assert.equal(cmd.failureRecovery(),'restored');assert.deepEqual(d.exportHwp(),before);
 }finally{d.free()}
});
test('an unsuccessful engine result restores previously formatted sections',()=>{
 const {d,bridge}=setup();try{const before=d.exportHwp(),original=bridge.applyCharFormat;bridge.applyCharFormat=(s,...rest)=>s===1?{ok:false}:original(s,...rest);
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,2),pos(2,0,2),{bold:true});assert.throws(()=>cmd.execute(bridge));assert.equal(cmd.failureRecovery(),'restored');assert.deepEqual(d.exportHwp(),before);
 }finally{d.free()}
});
test('different-language font selection is applied in each selected section',()=>{
 const {d,bridge}=setup();try{const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,2),pos(2,0,2),{fontLanguageChanges:{1:'Arial'}});cmd.execute(bridge);
  for(const s of [0,1,2]){const expected=s===0?2:0;assert.equal(JSON.parse(d.getCharPropertiesAt(s,0,expected)).fontFamilies[1],'Arial')}
  cmd.undo(bridge);for(const s of [0,1,2])assert.notEqual(JSON.parse(d.getCharPropertiesAt(s,0,s===0?2:0)).fontFamilies[1],'Arial');cmd.discard(bridge);
 }finally{d.free()}
});
test('unsupported cross-section table selection remains protected',()=>{
 const {d,bridge}=setup();try{notices.length=0;const before=d.exportHwp(),a={...pos(0,0,1),parentParaIndex:0,cellPath:[{controlIndex:0,cellIndex:0,cellParaIndex:0}]};
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,a,pos(1,0,2),{bold:true});cmd.execute(bridge);assert.equal(cmd.isNoOp(),true);assert.match(notices[0],/구역.*따로/);assert.deepEqual(d.exportHwp(),before);
 }finally{d.free()}
});
test('cross-section operation keeps intermediate table content and footer data intact',()=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,1,1));d.insertTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,'TABLE');
  d.createHeaderFooter(1,true,0);d.insertTextInHeaderFooter(1,true,0,0,0,'HEADER');
  const before=JSON.parse(d.getTextFileUnicode());const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,2),pos(2,0,2),{bold:true});cmd.execute(bridge);
  assert.equal(JSON.parse(d.getTextFileUnicode()),before);assert.equal(d.getTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,5),'TABLE');
  assert.equal(JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).bold,true);
  for(const type of ['Hwp','Hwpx']){const c=new engine.HwpDocument(d[`export${type}`]());try{assert.equal(c.getTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,5),'TABLE');assert.equal(JSON.parse(c.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).bold,true);}finally{c.free()}}
  cmd.undo(bridge);cmd.discard(bridge);
 }finally{d.free()}
});
test('cross-section body selection includes nested table text and undo restores it',()=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,1,1));d.insertTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,'OUTER');
  const outer=[{controlIndex:table.controlIdx,cellIndex:0,cellParaIndex:0}];
  const child=JSON.parse(d.createTableInCellByPath(1,table.paraIdx,JSON.stringify(outer),2,JSON.stringify({rowCount:1,colCount:2})));
  const inner0=child.cellPath,inner1=inner0.map((x,i)=>i===inner0.length-1?{...x,cellIndex:1}:x);
  d.insertTextInCellByPath(1,table.paraIdx,JSON.stringify(inner0),0,'INNER0');d.insertTextInCellByPath(1,table.paraIdx,JSON.stringify(inner1),0,'INNER1');
  const before=d.exportHwp(),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(2,0,3),{bold:true});cmd.execute(bridge);
  const prop=(doc,path)=>JSON.parse(doc.getCellCharPropertiesAtByPath(1,table.paraIdx,JSON.stringify(path),0)).bold;
  assert.equal(prop(d,inner0),true);assert.equal(prop(d,inner1),true);assert.equal(prop(d,outer),true);
  for(const type of ['Hwp','Hwpx']){const c=new engine.HwpDocument(d[`export${type}`]());try{assert.equal(prop(c,inner0),true);assert.equal(prop(c,inner1),true);assert.equal(prop(c,outer),true)}finally{c.free()}}
  cmd.undo(bridge);assert.deepEqual(d.exportHwp(),before);cmd.discard(bridge);
 }finally{d.free()}
});
test('tables outside the selected body range retain their original formatting',()=>{
 const {d,bridge}=setup();try{
  const first=JSON.parse(d.createTable(0,0,1,1,1));d.insertTextInCell(0,first.paraIdx,first.controlIdx,0,0,0,'BEFORE');
  const last=JSON.parse(d.createTable(2,0,2,1,1));d.insertTextInCell(2,last.paraIdx,last.controlIdx,0,0,0,'AFTER');
  const start=pos(0,d.getParagraphCount(0)-1,1),end=pos(2,0,1),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,start,end,{bold:true});cmd.execute(bridge);
  assert.equal(JSON.parse(d.getCellCharPropertiesAt(0,first.paraIdx,first.controlIdx,0,0,0)).bold,false);
  assert.equal(JSON.parse(d.getCellCharPropertiesAt(2,last.paraIdx,last.controlIdx,0,0,0)).bold,false);
  cmd.undo(bridge);cmd.discard(bridge);
 }finally{d.free()}
});
test('a table at the start boundary is included and one at the end boundary is excluded',()=>{
 for(const atStart of [true,false]){
  const {d,bridge}=setup();try{
   const table=JSON.parse(d.createTable(1,0,1,1,1));d.insertTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,'CELL');
   const start=atStart?pos(1,table.paraIdx,0):pos(0,0,1),end=atStart?pos(2,0,2):pos(1,table.paraIdx,0);
   const before=d.exportHwp(),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,start,end,{bold:true});cmd.execute(bridge);
   assert.equal(JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).bold,atStart);
   cmd.undo(bridge);assert.deepEqual(d.exportHwp(),before);cmd.discard(bridge);
  }finally{d.free()}
 }
});
test('cell mutation failure restores body and all earlier cells',()=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,1,2));for(let i=0;i<2;i++)d.insertTextInCell(1,table.paraIdx,table.controlIdx,i,0,0,'CELL');
  const before=d.exportHwp(),orig=bridge.applyCharFormatInCellByPath;let count=0;bridge.applyCharFormatInCellByPath=(...args)=>{if(++count===2)throw Error('cell failure');return orig(...args)};
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(2,0,3),{bold:true});assert.throws(()=>cmd.execute(bridge));assert.equal(cmd.failureRecovery(),'restored');assert.deepEqual(d.exportHwp(),before);
 }finally{d.free()}
});
test('language-specific font changes reach selected table cells without changing other languages',()=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,1,1));d.insertTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,'TABLE');
  const before=JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).fontFamilies;
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(2,0,2),{fontLanguageChanges:{1:'Arial'}});cmd.execute(bridge);
  const after=JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).fontFamilies;
  assert.equal(after[1],'Arial');for(const i of [0,2,3,4,5,6])assert.equal(after[i],before[i]);
  cmd.undo(bridge);assert.deepEqual(JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,0,0,0)).fontFamilies,before);cmd.discard(bridge);
 }finally{d.free()}
});
test('nested-table language formatting preserves other languages across both file formats',()=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,1,1));d.insertTextInCell(1,table.paraIdx,table.controlIdx,0,0,0,'OUTER');
  const outer=[{controlIndex:table.controlIdx,cellIndex:0,cellParaIndex:0}],child=JSON.parse(d.createTableInCellByPath(1,table.paraIdx,JSON.stringify(outer),2,JSON.stringify({rowCount:1,colCount:1})));
  const path=JSON.stringify(child.cellPath);d.insertTextInCellByPath(1,table.paraIdx,path,0,'INNER');const before=d.exportHwp(),fonts=JSON.parse(d.getCellCharPropertiesAtByPath(1,table.paraIdx,path,0)).fontFamilies;
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(2,0,2),{fontLanguageChanges:{1:'Arial'}});
  cmd.execute(bridge);const expected=[...fonts];expected[1]='Arial';assert.deepEqual(JSON.parse(d.getCellCharPropertiesAtByPath(1,table.paraIdx,path,0)).fontFamilies,expected);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(JSON.parse(copy.getCellCharPropertiesAtByPath(1,table.paraIdx,path,0)).fontFamilies,expected)}finally{copy.free()}}
  cmd.undo(bridge);assert.deepEqual(d.exportHwp(),before);cmd.discard(bridge);
 }finally{d.free()}
});
test('real HWP assignment copy retains its table, hyperlinks and header after cross-section formatting',{skip:!process.env.HWP_TEST_FIXTURE},async()=>{
 const d=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));try{
  assert.equal(JSON.parse(d.splitSection(0,3,0)).ok,true);assert.equal(JSON.parse(d.splitParagraph(1,1,0)).ok,true);d.insertText(1,2,0,'TAIL');
  const oldFields=JSON.parse(d.getFieldList()),oldText=JSON.parse(d.getTextFileUnicode()),oldHeader=JSON.parse(d.getHeaderFooter(0,true,0)).text,tableBefore=JSON.parse(d.getTableDimensions(1,1,0)),before=d.exportHwp();
  const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,2,1),pos(1,2,4),{bold:true});cmd.execute(wrap(d));
  assert.deepEqual(JSON.parse(d.getFieldList()),oldFields);assert.equal(JSON.parse(d.getTextFileUnicode()),oldText);assert.equal(JSON.parse(d.getHeaderFooter(0,true,0)).text,oldHeader);assert.deepEqual(JSON.parse(d.getTableDimensions(1,1,0)),tableBefore);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.equal(JSON.parse(copy.getHeaderFooter(0,true,0)).text,oldHeader);assert.deepEqual(JSON.parse(copy.getTableDimensions(1,1,0)),tableBefore);assert.deepEqual(JSON.parse(copy.getFieldList()).map(x=>[x.fieldType,x.name,x.startCharIdx,x.endCharIdx]),oldFields.map(x=>[x.fieldType,x.name,x.startCharIdx,x.endCharIdx]));}finally{copy.free()}}
  cmd.undo(wrap(d));assert.deepEqual(d.exportHwp(),before);cmd.discard(wrap(d));
 }finally{d.free()}
});
test('cross-section formatting reaches all cells in a larger table and can be undone',t=>{
 const {d,bridge}=setup();try{
  const table=JSON.parse(d.createTable(1,0,1,10,10));for(let i=0;i<100;i++)d.insertTextInCell(1,table.paraIdx,table.controlIdx,i,0,0,'x');
  const before=d.exportHwp(),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(2,0,2),{bold:true}),start=performance.now();cmd.execute(bridge);t.diagnostic(`100셀 서식 적용: ${Math.round(performance.now()-start)}ms (Node 시험 환경)`);
  for(let i=0;i<100;i++)assert.equal(JSON.parse(d.getCellCharPropertiesAt(1,table.paraIdx,table.controlIdx,i,0,0)).bold,true);
  cmd.undo(bridge);assert.deepEqual(d.exportHwp(),before);cmd.discard(bridge);
 }finally{d.free()}
});
test('same-section selection includes a highlighted table and undo restores it',()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();try{
  d.insertText(0,0,0,'AAABBB');const table=JSON.parse(d.createTable(0,0,3,1,1));d.insertTextInCell(0,table.paraIdx,table.controlIdx,0,0,0,'CELL');
  const end=pos(0,d.getParagraphCount(0)-1,d.getParagraphLength(0,d.getParagraphCount(0)-1)),before=d.exportHwp(),cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,0),end,{bold:true});cmd.execute(wrap(d));
  assert.equal(JSON.parse(d.getCellCharPropertiesAt(0,table.paraIdx,table.controlIdx,0,0,0)).bold,true);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.equal(JSON.parse(copy.getCellCharPropertiesAt(0,table.paraIdx,table.controlIdx,0,0,0)).bold,true)}finally{copy.free()}}
  cmd.undo(wrap(d));assert.deepEqual(d.exportHwp(),before);cmd.discard(wrap(d));
 }finally{d.free()}
});
test('same-section selection without tables retains the ordinary lightweight command',()=>{
 const {d,bridge}=setup();try{const cmd=makeCharFormatCommand(ctx.Mm,ctx.Xp,pos(0,0,1),pos(0,0,3),{bold:true});cmd.execute(bridge);
  assert.equal(cmd.snapshotResourceCount(),0);assert.deepEqual(bolds(d,0),[false,true,true,false]);cmd.undo(bridge);assert.deepEqual(bolds(d,0),[false,false,false,false]);
 }finally{d.free()}
});
test('highlight rectangles cover the selected text in every section',()=>{
 const {d,bridge}=setup();try{const actual=getBodySelectionRects(bridge,pos(0,0,2),pos(2,0,2));
  const expected=[...bridge.getSelectionRects(0,0,2,0,4),...bridge.getSelectionRects(1,0,0,0,4),...bridge.getSelectionRects(2,0,0,0,2)];
  assert.deepEqual(actual,expected);assert.deepEqual([...new Set(actual.map(x=>x.pageIndex))],[0,1,2]);
 }finally{d.free()}
});
test('real selection renderer combines per-section highlights and selected tables',()=>{
 const {d,bridge}=setup();try{
  const a=bundle.indexOf('updateSelection(){let e=this.cursor.getHeaderFooterSelectionOrdered()'),b=bundle.indexOf('bodyTableAnchorCache=null;bodyTableAnchors()',a);assert.ok(a>=0&&b>a);
  const scope=vm.createContext({__rhwpGetBodySelectionRects:getBodySelectionRects});vm.runInContext('var Handler=class{'+bundle.slice(a,b)+'};',scope);
  const h=new scope.Handler();let rendered;h.cursor={getHeaderFooterSelectionOrdered:()=>null,getFootnoteSelectionOrdered:()=>null,getSelectionOrdered:()=>({start:pos(0,0,2),end:pos(2,0,2)})};h.viewportManager={getZoom:()=>1};h.wasm=bridge;h.selectionRenderer={render:(rects,zoom)=>rendered={rects,zoom},clear:()=>assert.fail('valid selection must render')};h.bodyTableRectsInRange=()=>[{pageIndex:1,x:11,y:22,width:33,height:44}];h.updateSelection();
  const textRects=getBodySelectionRects(bridge,pos(0,0,2),pos(2,0,2));assert.deepEqual(rendered.rects,[...textRects,{pageIndex:1,x:11,y:22,width:33,height:44}]);assert.equal(rendered.zoom,1);
 }finally{d.free()}
});

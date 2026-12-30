// Reject complex ancestors before any mutation until their visual and
// round-trip preservation is proven. Fails against the initial prototype.
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url).pathname;const js=await readFile(process.env.RHWP_JS??root+'rhwp.js');const engine=await import('data:text/javascript;base64,'+js.toString('base64'));
await engine.default({module_or_path:process.env.RHWP_WASM?await readFile(process.env.RHWP_WASM):Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))))});
const J=JSON.parse,png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9S0AAAAASUVORK5CYII=','base64');
function fixture(setup){const d=engine.HwpDocument.createEmpty();d.createBlankDocument();const o=J(d.createTable(0,0,0,2,2));let cell=3;
 if(setup==='merge'){assert.equal(J(d.mergeTableCells(0,o.paraIdx,o.controlIdx,0,0,0,1)).ok,true);const dims=J(d.getTableDimensions(0,o.paraIdx,o.controlIdx));cell=Array.from({length:dims.cellCount},(_,i)=>i).find(i=>{const x=J(d.getCellInfo(0,o.paraIdx,o.controlIdx,i));return x.row===1&&x.col===1});assert.ok(Number.isInteger(cell));}
 if(setup==='image'){const p=[{controlIndex:o.controlIdx,cellIndex:0,cellParaIndex:0}];assert.equal(J(d.insertPictureInCell(0,o.paraIdx,0,JSON.stringify(p),png,6000,3000,1,1,'png','')).ok,true)}
 if(setup==='ancestor-field')assert.equal(J(d.setCellProperties(0,o.paraIdx,o.controlIdx,0,JSON.stringify({fieldName:'보존필드'}))).ok,true);
 if(setup==='ancestor-hyperlink'){
  const p=[{controlIndex:o.controlIdx,cellIndex:0,cellParaIndex:0}];d.insertTextInCellByPath(0,o.paraIdx,JSON.stringify(p),0,'부모연결');
  const target={section:0,para:o.paraIdx,cellPath:p.map(x=>[x.controlIndex,x.cellIndex,x.cellParaIndex])};assert.ok(d.insertHyperlinkEx(JSON.stringify({target,start:0,end:2,uri:'https://example.org/'}))>0)
 }
 const parent=[{controlIndex:o.controlIdx,cellIndex:cell,cellParaIndex:0}],n=J(d.createTableInCellByPath(0,o.paraIdx,JSON.stringify(parent),0,JSON.stringify({rowCount:2,colCount:2})));
 if(setup==='target-image')assert.equal(J(d.insertPictureInCell(0,o.paraIdx,0,JSON.stringify(n.cellPath),png,6000,3000,1,1,'png','')).ok,true);
 if(setup==='target-hyperlink'){
  d.insertTextInCellByPath(0,o.paraIdx,JSON.stringify(n.cellPath),0,'내부연결');const target={section:0,para:o.paraIdx,cellPath:n.cellPath.map(x=>[x.controlIndex,x.cellIndex,x.cellParaIndex])};assert.ok(d.insertHyperlinkEx(JSON.stringify({target,start:0,end:2,uri:'https://example.org/'}))>0)
 }
 if(setup==='sibling-table')assert.equal(J(d.createTableInCellByPath(0,o.paraIdx,JSON.stringify(parent),1,JSON.stringify({rowCount:1,colCount:1}))).ok,true);
 return {d,o,path:n.cellPath};}
const operations=[['insertTableRowByPath',[0,false]],['insertTableRowByPath',[1,true]],['insertTableColumnByPath',[0,false]],['insertTableColumnByPath',[1,true]],['deleteTableRowByPath',[0]],['deleteTableColumnByPath',[0]]];
for(const kind of ['merge','image','ancestor-field','target-image','sibling-table','ancestor-hyperlink','target-hyperlink'])test('complex ancestor or target '+kind+' is rejected before document mutation',()=>{
 const {d,o,path}=fixture(kind);try{const before=Buffer.from(d.exportHwp()),beforeX=Buffer.from(d.exportHwpx());for(const [method,args] of operations){assert.throws(()=>d[method](0,o.paraIdx,JSON.stringify(path),...args));assert.deepEqual(Buffer.from(d.exportHwp()),before);assert.deepEqual(Buffer.from(d.exportHwpx()),beforeX)}}finally{d.free()}
});
test('target named field is rejected before document mutation',async()=>{
 const d=new engine.HwpDocument(await readFile(new URL('./fixtures/nested-named-target.hwpx',import.meta.url)));
 try{const path=[{controlIndex:2,cellIndex:3,cellParaIndex:0},{controlIndex:0,cellIndex:0,cellParaIndex:0}],before=Buffer.from(d.exportHwp()),beforeX=Buffer.from(d.exportHwpx());
  const props=J(d.getCellPropertiesByPath(0,0,JSON.stringify(path),0));assert.equal(props.fieldName,'inner-field');
  for(const [method,args] of operations){assert.throws(()=>d[method](0,0,JSON.stringify(path),...args));assert.deepEqual(Buffer.from(d.exportHwp()),before);assert.deepEqual(Buffer.from(d.exportHwpx()),beforeX)}
 }finally{d.free()}
});

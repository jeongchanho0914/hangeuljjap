// Acceptance gate for the *experimental* nested-structure WASM. It checks
// renderer/caret coherence at each nesting depth, not just model dimensions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url).pathname;
const js=await readFile(process.env.RHWP_JS??root+'rhwp.js');
const engine=await import('data:text/javascript;base64,'+js.toString('base64'));
const wasm=process.env.RHWP_WASM?await readFile(process.env.RHWP_WASM):Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))));
await engine.default({module_or_path:wasm});
const J=JSON.parse, serial=p=>JSON.stringify(p);
function docFixture(){
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();const o=J(d.createTable(0,0,0,2,2));
 let path=[{controlIndex:o.controlIdx,cellIndex:3,cellParaIndex:0}];
 d.insertTextInCellByPath(0,o.paraIdx,serial(path),0,'바깥');
 let mid=J(d.createTableInCellByPath(0,o.paraIdx,serial(path),1,JSON.stringify({rowCount:2,colCount:2}))).cellPath;
 mid.at(-1).cellIndex=3;d.insertTextInCellByPath(0,o.paraIdx,serial(mid),0,'중간');
 let inner=J(d.createTableInCellByPath(0,o.paraIdx,serial(mid),1,JSON.stringify({rowCount:2,colCount:2}))).cellPath;
 inner.at(-1).cellIndex=3;d.insertTextInCellByPath(0,o.paraIdx,serial(inner),0,'깊은표의내용입니다');
 return {d,o,inner};
}
function selectedBounds(d,o,path){
 const boxes=J(d.getTableCellBboxesByPath(0,o.paraIdx,serial(path)));
 const cell=boxes.find(x=>x.cellIdx===path.at(-1).cellIndex);
 assert.ok(cell,'selected nested cell is rendered');
 for(const key of ['x','y','w','h'])assert.ok(Number.isFinite(cell[key]),key);
 assert.ok(cell.w>0&&cell.h>0);
 return cell;
}
function caretInCell(d,o,path){
 const cell=selectedBounds(d,o,path),caret=J(d.getCursorRectByPath(0,o.paraIdx,serial(path),0));
 assert.equal(caret.pageIndex,cell.pageIndex);
 assert.ok(caret.x>=cell.x-2&&caret.x<=cell.x+cell.w+2,'caret x in own cell');
 assert.ok(caret.y>=cell.y-2&&caret.y<=cell.y+cell.h+2,'caret y in own cell');
 return {cell,caret};
}
function checkAncestors(d,o,inner){
 const nodes=[];for(let n=1;n<=inner.length;n++)nodes.push(caretInCell(d,o,inner.slice(0,n)).cell);
 // The immediate child table must be vertically reachable in each containing
 // cell when all cells are small enough to fit on one page.
 for(let n=1;n<nodes.length;n++){
  const parent=nodes[n-1],child=nodes[n];assert.equal(parent.pageIndex,child.pageIndex);
  assert.ok(child.y>=parent.y-2,'child does not precede parent');
  assert.ok(child.y+child.h<=parent.y+parent.h+3,'child remains inside parent vertically');
 }
 assert.match(d.renderPageSvg(0),/>깊<\/text>/);
}
test('baseline deep nesting is measurable without structural edits',()=>{const {d,o,inner}=docFixture();try{checkAncestors(d,o,inner);for(const f of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d['export'+f]());try{checkAncestors(copy,o,inner)}finally{copy.free()}}}finally{d.free()}});
for(const [name,args] of [['insertTableRowByPath',[0,false]],['insertTableRowByPath',[1,true]],['deleteTableRowByPath',[0]],['insertTableColumnByPath',[0,false]],['insertTableColumnByPath',[1,true]],['deleteTableColumnByPath',[0]]]){
 test(name+' preserves deep ancestor layout, text, round trips, undo',()=>{
  const {d,o,inner}=docFixture();const before=d.exportHwp(),snap=d.saveSnapshot();
  try{
   assert.equal(typeof d[name],'function','new nested engine API required');
   const target=structuredClone(inner);target.at(-1).cellIndex=0;
   assert.equal(J(d[name](0,o.paraIdx,serial(target),...args)).ok,true);
   const dims=J(d.getTableDimensionsByPath(0,o.paraIdx,serial(target)));
   // Follow the cell containing the text after insertion/deletion. Deleting
   // row/column 0 leaves original (1,1) at (0,1)/(1,0).
   let r=1,c=1;if(name==='insertTableRowByPath'&&!args[1])r++;if(name==='insertTableColumnByPath'&&!args[1])c++;
   if(name==='deleteTableRowByPath')r--;if(name==='deleteTableColumnByPath')c--;
   inner.at(-1).cellIndex=r*dims.colCount+c;
   assert.match(d.getTextInCellByPath(0,o.paraIdx,serial(inner),0,100),/깊은표의내용/);
   checkAncestors(d,o,inner);
   for(const format of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d['export'+format]());try{assert.match(copy.getTextInCellByPath(0,o.paraIdx,serial(inner),0,100),/깊은표의내용/);checkAncestors(copy,o,inner)}finally{copy.free()}}
   d.restoreSnapshot(snap);assert.deepEqual(d.exportHwp(),before);
  }finally{d.discardSnapshot(snap);d.free()}
 });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Test the editor's own blank-document initialization; optionally repeat against
// an existing HWP. All document modifications happen in memory.
const base=new URL('../public/rhwp/',import.meta.url);
const source=await readFile(new URL('rhwp.js',base));
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const wasm=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(name=>readFile(new URL('assets/'+name,base)))));
await engine.default({module_or_path:wasm});
const blank=engine.HwpDocument.createEmpty();blank.createBlankDocument();
const fixtures=[['blank HWP',Buffer.from(blank.exportHwp())]];blank.free();
if(process.env.HWP_TEST_FIXTURE)fixtures.push(['existing HWP',await readFile(process.env.HWP_TEST_FIXTURE)]);
const parse=value=>JSON.parse(value);
function addTable(doc,rows,cols){
  const result=parse(doc.createTable(0,doc.getParagraphCount(0)-1,0,rows,cols));
  assert.equal(result.ok,true);
  const {paraIdx:para,controlIdx:control}=result;
  for(let i=0;i<rows*cols;i++)doc.insertTextInCell(0,para,control,i,0,0,`TABLETEST-CELL-${i}-END`);
  return {para,control};
}
function cellGrid(doc,para,control){
  const dimensions=parse(doc.getTableDimensions(0,para,control));
  const grid=Array.from({length:dimensions.rowCount},()=>Array(dimensions.colCount).fill(0));
  for(let i=0;i<dimensions.cellCount;i++){
    const cell=parse(doc.getCellInfo(0,para,control,i));
    for(let row=cell.row;row<cell.row+cell.rowSpan;row++)for(let col=cell.col;col<cell.col+cell.colSpan;col++){
      assert.ok(grid[row] && grid[row][col]!==undefined,'cell must fit within table');
      grid[row][col]++;
    }
  }
  assert.ok(grid.every(row=>row.every(count=>count===1)),'cells must cover the grid once without overlap');
  return dimensions;
}
function locations(doc,para,control,count){
  return Array.from({length:count},(_,i)=>{
    const hits=parse(doc.searchAllText(`TABLETEST-CELL-${i}-END`,true,true));
    assert.equal(hits.length,1,`cell ${i} must be present exactly once`);
    const cell=hits[0].cellContext;
    assert.ok(cell && cell.parentPara===para && cell.ctrlIdx===control,`cell ${i} must remain in the table`);
    return {info:parse(doc.getCellInfo(0,para,control,cell.cellIdx)),paragraph:cell.cellPara};
  });
}
function assertRoundTrips(doc,para,control,count){
  const dimensions=cellGrid(doc,para,control), before=locations(doc,para,control,count);
  for(const ext of ['Hwp','Hwpx']){
    const reopened=new engine.HwpDocument(doc[`export${ext}`]());
    try{
      assert.deepEqual(cellGrid(reopened,para,control),dimensions,`${ext} table dimensions`);
      assert.deepEqual(locations(reopened,para,control,count),before,`${ext} cell content and location`);
    }finally{reopened.free()}
  }
}

test('table insertion, blank row or column deletion, and merge/split retain cells through HWP and HWPX saves',()=>{
  for(const [,fixture] of fixtures)for(const operation of ['insert-row','insert-column','delete-row','delete-column','merge','split']){
    const doc=new engine.HwpDocument(fixture);
    try{
      const {para:p,control:c}=addTable(doc,2,2);
      if(operation==='insert-row'||operation==='delete-row')doc.insertTableRow(0,p,c,0,false);
      if(operation==='insert-column'||operation==='delete-column')doc.insertTableColumn(0,p,c,0,false);
      if(operation==='delete-row')doc.deleteTableRow(0,p,c,0);
      if(operation==='delete-column')doc.deleteTableColumn(0,p,c,0);
      if(operation==='merge'||operation==='split')doc.mergeTableCells(0,p,c,0,0,0,1);
      if(operation==='split')doc.splitTableCell(0,p,c,0,0);
      assertRoundTrips(doc,p,c,4);
    }finally{doc.free()}
  }
});

test('adding rows and columns around merged cells preserves cell grid and contents',()=>{
  for(const [,fixture] of fixtures)for(const rect of [[0,0,0,1],[0,0,1,0],[0,0,1,1],[1,1,2,2]]){
    for(const kind of ['row','column'])for(const index of [0,1,2])for(const after of [false,true]){
      const doc=new engine.HwpDocument(fixture);
      try{
        const {para:p,control:c}=addTable(doc,3,3);
        doc.mergeTableCells(0,p,c,...rect);
        if(kind==='row')doc.insertTableRow(0,p,c,index,after);
        else doc.insertTableColumn(0,p,c,index,after);
        assertRoundTrips(doc,p,c,9);
      }finally{doc.free()}
    }
  }
});

// Resolve the logical target again after table structure operations reorder cells.
function findCell(wasm, pos, row, col) {
  const {sectionIndex:sec,parentParaIndex:ppi,controlIndex:ci}=pos;
  const dims=wasm.getTableDimensions(sec,ppi,ci);
  if (!dims || !Number.isInteger(dims.rowCount) || !Number.isInteger(dims.colCount) || !Number.isInteger(dims.cellCount) || dims.rowCount<1 || dims.colCount<1 || dims.cellCount<1) throw Error('표 변경 후 셀 위치를 확인할 수 없습니다.');
  const r=Math.max(0,Math.min(row,dims.rowCount-1)),c=Math.max(0,Math.min(col,dims.colCount-1));
  // One batched query avoids one WASM round trip per cell on large tables.
  // If geometry is absent for a hidden cell, fall back to structural metadata.
  if(typeof wasm.getTableCellBboxes==='function')try{
    const boxes=wasm.getTableCellBboxes(sec,ppi,ci);
    if(Array.isArray(boxes)){
      const box=boxes.find(p=>p && Number.isInteger(p.cellIdx) && p.cellIdx>=0 && p.cellIdx<dims.cellCount && r>=p.row && r<p.row+p.rowSpan && c>=p.col && c<p.col+p.colSpan);
      if(box){
        // A renderer can still expose pre-edit geometry during reflow. Verify
        // the structural coordinates before trusting its candidate index.
        const actual=wasm.getCellInfo(sec,ppi,ci,box.cellIdx);
        if(actual && r>=actual.row && r<actual.row+actual.rowSpan && c>=actual.col && c<actual.col+actual.colSpan)return box.cellIdx;
      }
    }
  }catch{}
  for(let i=0;i<dims.cellCount;i++){
    const p=wasm.getCellInfo(sec,ppi,ci,i);
    if(p && r>=p.row && r<p.row+p.rowSpan && c>=p.col && c<p.col+p.colSpan)return i;
  }
  throw Error('표 변경 후 셀 위치를 찾을 수 없습니다.');
}
function position(pos,index,preserve) {
  const out={...pos,cellIndex:index};
  // Geometry from before the reflow must not be reused.
  delete out.cursorRect;
  if(!preserve){out.cellParaIndex=0;out.paragraphIndex=0;out.charOffset=0}
  if(Array.isArray(pos.cellPath) && pos.cellPath.length) out.cellPath=pos.cellPath.map((p,i)=>i===pos.cellPath.length-1?{...p,cellIndex:index,...(!preserve?{cellParaIndex:0}:{})}:{...p});
  return out;
}
export function requireStructureSuccess(result){if(!result || result.ok!==true)throw Error('표 구조를 변경하지 못했습니다.');return result}
export function cursorAfterInsert(wasm,pos,cell,mode,count=1){
  if(!Number.isInteger(count)||count<1)throw Error('삽입할 줄 또는 칸 수가 올바르지 않습니다.');
  const row=cell.row+(mode==='row-above'?count:0),col=cell.col+(mode==='col-left'?count:0);
  return position(pos,findCell(wasm,pos,row,col),true);
}
export function cursorAfterDelete(wasm,pos,cell,mode){
  // A merged cell survives deletion of its anchored row/column; an ordinary
  // deleted cell does not. In the latter case, select the nearest valid cell.
  const keep=mode==='row'?cell.rowSpan>1:cell.colSpan>1;
  return position(pos,findCell(wasm,pos,cell.row,cell.col),keep);
}

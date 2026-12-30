/** Prepare a top-level table cell-size operation for the editor's snapshot history.
 * The engine can repartition the grid, so cursor cell indices must follow cellMap.
 * Returns null for unsupported/nonrectangular/nested selections.
 */
export function createEqualizeTableOperation({axis, context, range, cursor, excluded=false}) {
  if(!['width','height'].includes(axis))throw new TypeError('Invalid equalize axis.');
  if(excluded || !context || !range || !cursor || (context.cellPath?.length ?? 0)>1 || (cursor.cellPath?.length ?? 0)>1)return null;
  const integer = x => Number.isSafeInteger(x) && x>=0;
  const {sec,ppi,ci}=context;
  const {startRow,startCol,endRow,endCol}=range;
  if(![sec,ppi,ci,startRow,startCol,endRow,endCol].every(integer) || startRow>endRow || startCol>endCol)return null;
  if(axis==='width' && startCol===endCol || axis==='height' && startRow===endRow)return null;
  if(cursor.sectionIndex!==sec || cursor.parentParaIndex!==ppi || cursor.controlIndex!==ci || !integer(cursor.cellIndex))return null;
  if(cursor.cellPath?.length && (cursor.cellPath[0].controlIndex!==ci || cursor.cellPath[0].cellIndex!==cursor.cellIndex))return null;
  const before={...cursor, ...(cursor.cellPath?{cellPath:cursor.cellPath.map(part=>({...part}))}:{})};
  return function equalize(wasm){
    const doc=wasm?.doc;
    if(!doc || typeof doc.equalizeTableCellSizes!=='function')throw Error('표 셀 크기 조절을 사용할 수 없습니다.');
    const dimensions=wasm.getTableDimensions(sec,ppi,ci);
    if(!dimensions || endRow>=dimensions.rowCount || endCol>=dimensions.colCount)throw Error('선택한 표 영역이 변경되었습니다. 다시 선택해 주세요.');
    const raw=doc.equalizeTableCellSizes(sec,ppi,ci,startRow,startCol,endRow,endCol,axis);
    const result=typeof raw==='string'?JSON.parse(raw):raw;
    const mapped=result?.cellMap?.[before.cellIndex];
    const updated=wasm.getTableDimensions(sec,ppi,ci);
    if(result?.ok!==true || !integer(mapped) || !integer(updated?.cellCount) || mapped>=updated.cellCount)throw Error('셀 위치를 복원할 수 없어 변경을 취소했습니다.');
    const after={...before,cellIndex:mapped};
    if(before.cellPath?.length)after.cellPath=before.cellPath.map((part,index)=>index===0?{...part,cellIndex:mapped}:{...part});
    return after;
  };
}

/** Execute through the editor's normal snapshot history. A rejected or failed
 * operation keeps the current cell selection for retry. */
export function executeEqualizeTableSelection(input, axis) {
  if(!input)return {status:'unsupported'};
  const operation=createEqualizeTableOperation({
    axis, context:input.getCellTableContext?.(), range:input.getSelectedCellRange?.(),
    cursor:input.getCursorPosition?.(), excluded:input.hasExcludedCellSelection?.()??false,
  });
  if(!operation)return {status:'unsupported'};
  let applied=false;
  try{
    input.executeOperation({kind:'snapshot',operationType:'equalizeTableCellSizes',operation(wasm){
      const after=operation(wasm);applied=true;return after;
    }});
  }catch(error){return {status:applied?'failed_after_change':'failed',error};}
  if(!applied)return {status:'rejected'};
  input.exitCellSelectionMode?.();
  input.textarea?.focus();
  return {status:'applied'};
}

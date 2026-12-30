/* Merge top-level table cells through the existing snapshot history.
 * The engine renumbers cells after merging: never return the stale cursor. */
const int=x=>Number.isSafeInteger(x)&&x>=0;
export function createMergeTableOperation({context,range,cursor,excluded=false,onMutationStart=()=>{}}){
 if(excluded||!context||!range||!cursor||(context.cellPath?.length??0)>1||(cursor.cellPath?.length??0)>1)return null;
 const {sec,ppi,ci}=context,{startRow,startCol,endRow,endCol}=range;
 if(![sec,ppi,ci,startRow,startCol,endRow,endCol].every(int)||startRow>endRow||startCol>endCol||(startRow===endRow&&startCol===endCol))return null;
 if(cursor.sectionIndex!==sec||cursor.parentParaIndex!==ppi||cursor.controlIndex!==ci||!int(cursor.cellIndex))return null;
 if(cursor.cellPath?.length&&(cursor.cellPath[0].controlIndex!==ci||cursor.cellPath[0].cellIndex!==cursor.cellIndex))return null;
 const before={...cursor,...(cursor.cellPath?{cellPath:cursor.cellPath.map(x=>({...x}))}:{})};
 return function merge(wasm){
  const dims=wasm.getTableDimensions(sec,ppi,ci);
  if(!int(dims?.rowCount)||!int(dims?.colCount)||!int(dims?.cellCount)||endRow>=dims.rowCount||endCol>=dims.colCount||before.cellIndex>=dims.cellCount)throw Error('선택한 표 영역이 변경되었습니다. 다시 선택해 주세요.');
  if(dims.cellCount>10000)throw Error('표가 너무 커서 합친 셀 위치를 확인할 수 없습니다.');
  onMutationStart();
  const result=wasm.mergeTableCells(sec,ppi,ci,startRow,startCol,endRow,endCol);
  if(result?.ok!==true)throw Error('셀 합치기를 완료하지 못했습니다.');
  const changed=wasm.getTableDimensions(sec,ppi,ci);
  if(!int(changed?.cellCount)||changed.cellCount<1||changed.cellCount>dims.cellCount)throw Error('합친 셀 위치를 확인할 수 없습니다.');
  let selected=-1;
  for(let index=0;index<changed.cellCount;index++){
   const c=wasm.getCellInfo(sec,ppi,ci,index);
   if(c?.row===startRow&&c?.col===startCol&&c?.rowSpan===endRow-startRow+1&&c?.colSpan===endCol-startCol+1){if(selected!==-1)throw Error('합친 셀 위치가 겹칩니다.');selected=index}
  }
  if(selected<0)throw Error('합친 셀 위치를 확인할 수 없습니다.');
  const after={...before,cellIndex:selected,cellParaIndex:0,charOffset:0};
  if(before.cellPath?.length)after.cellPath=before.cellPath.map((part,i)=>i===0?{...part,cellIndex:selected,cellParaIndex:0}:{...part});
  return after;
 };
}
export function executeMergeTableSelection(input){
 if(!input)return {status:'unsupported'};
 let attempted=false,applied=false;
 let operation;
 try{operation=createMergeTableOperation({context:input.getCellTableContext?.(),range:input.getSelectedCellRange?.(),cursor:input.getCursorPosition?.(),excluded:input.hasExcludedCellSelection?.()??false,onMutationStart:()=>{attempted=true}})}
 catch(error){return {status:'failed',error}}
 if(!operation)return {status:'unsupported'};
 const failedStatus=()=>{
  const recovery=input.history?.lastFailureRecovery;
  return applied||(attempted&&recovery!=='restored'&&recovery!=='rejected')?'failed_after_change':'failed';
 };
 try{
  input.executeOperation({kind:'snapshot',operationType:'mergeTableCells',operation(wasm){const next=operation(wasm);applied=true;return next}});
  if(!applied)return {status:attempted?failedStatus():'rejected'};
  input.exitCellSelectionMode?.();input.textarea?.focus();return {status:'applied'};
 }
 catch(error){return {status:failedStatus(),error}}
}

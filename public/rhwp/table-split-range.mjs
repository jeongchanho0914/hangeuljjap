// Split a selection using the engine's atomic cell-coordinate mapping.
const int=x=>Number.isSafeInteger(x)&&x>=0;
export function createSplitRangeOperation({context,range,cursor,rows,cols,equalHeight,excluded=false,onMutationStart=()=>{}}){
 if(excluded||!context||!range||!cursor||(cursor.cellPath?.length??0)>1||(context.cellPath?.length??0)>1)return null;
 const {sec,ppi,ci}=context,{startRow,startCol,endRow,endCol}=range;
 if(![sec,ppi,ci,startRow,startCol,endRow,endCol,rows,cols].every(int)||startRow>endRow||startCol>endCol||rows<1||cols<1)return null;
 if(cursor.sectionIndex!==sec||cursor.parentParaIndex!==ppi||cursor.controlIndex!==ci||!int(cursor.cellIndex))return null;
 if(cursor.cellPath?.length&&(cursor.cellPath[0].controlIndex!==ci||cursor.cellPath[0].cellIndex!==cursor.cellIndex))return null;
 const before={...cursor,...(cursor.cellPath?{cellPath:cursor.cellPath.map(x=>({...x}))}:{})};
 return wasm=>{
  const dims=wasm.getTableDimensions(sec,ppi,ci);
  if(!int(dims?.rowCount)||!int(dims?.colCount)||!int(dims?.cellCount)||endRow>=dims.rowCount||endCol>=dims.colCount||before.cellIndex>=dims.cellCount)throw Error('선택한 표 영역이 변경되었습니다. 다시 선택해 주세요.');
  onMutationStart();
  const result=wasm.splitTableCellsInRange(sec,ppi,ci,startRow,startCol,endRow,endCol,rows,cols,!!equalHeight);
  const mapped=result?.cellMap?.[before.cellIndex],after=wasm.getTableDimensions(sec,ppi,ci);
  if(result?.ok!==true||!Array.isArray(result.cellMap)||result.cellMap.length!==dims.cellCount||!int(mapped)||!int(after?.cellCount)||mapped>=after.cellCount)throw Error('셀 위치를 복원할 수 없어 변경을 취소했습니다.');
  const next={...before,cellIndex:mapped};if(before.cellPath?.length)next.cellPath=before.cellPath.map((p,i)=>i===0?{...p,cellIndex:mapped}:{...p});return next;
 };
}
export function executeSplitRange(input,rows,cols,equalHeight,expected){
 if(!input)return {status:'unsupported'};
 let attempted=false,applied=false,operation;
 try{const context=input.getCellTableContext?.(),range=input.getSelectedCellRange?.();
  if(expected&&(!['sec','ppi','ci'].every(k=>context?.[k]===expected.context?.[k])||!['startRow','startCol','endRow','endCol'].every(k=>range?.[k]===expected.range?.[k])))return {status:'stale'};
  operation=createSplitRangeOperation({context,range,cursor:input.getCursorPosition?.(),excluded:input.hasExcludedCellSelection?.()??false,rows,cols,equalHeight,onMutationStart:()=>{attempted=true}})}catch(error){return {status:'failed',error}}
 if(!operation)return {status:'unsupported'};
 const failed=()=>applied||(attempted&&!['restored','rejected'].includes(input.history?.lastFailureRecovery))?'failed_after_change':'failed';
 try{input.executeOperation({kind:'snapshot',operationType:'splitTableCells',operation(w){const next=operation(w);applied=true;return next}});
  if(!applied)return {status:attempted?failed():'rejected'};
  input.exitCellSelectionMode?.();input.textarea?.focus();return {status:'applied'};
 }catch(error){return {status:failed(),error}}
}

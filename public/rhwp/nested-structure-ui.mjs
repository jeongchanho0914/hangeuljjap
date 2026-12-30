import {captureVisibleWidths,hasNewHorizontalClipping,notifyNestedClipping} from './nested-overflow-advice.mjs';
// Experimental UI adapter for nested structural editing. This is deliberately
// isolated from the production editor until the engine and browser gates pass.
const integer = n => Number.isSafeInteger(n) && n >= 0;
const modes = new Set(['row-above','row-below','col-left','col-right','row','col']);
function clonePath(path) { return path.map(p => ({...p})); }
function validPath(path) {
  return Array.isArray(path) && path.length > 1 && path.every(p => p && integer(p.controlIndex) && integer(p.cellIndex) && integer(p.cellParaIndex));
}
function alertFailure(status) {
  const message = status === 'failed_after_change'
    ? '중첩 표 편집 후 복구하지 못했을 수 있습니다. 저장하기 전에 문서를 확인해 주세요.'
    : '이 중첩 표의 행·열 편집은 지원하지 않거나 적용하지 못했습니다. 표를 확인해 주세요.';
  if(typeof globalThis.alert==='function') globalThis.alert(message);
  else globalThis.console?.warn(message);
}
// Never use a stale cursor while a table object or a block is selected.
// Object/block structural editing needs its own semantics and stays guarded.
export function nestedStructureTarget(input) {
  const pos=input?.getCursorPosition?.();
  const selected=input?.getSelectedTableRef?.();
  const selecting=!!input?.isInCellSelectionMode?.();
  const context=selecting?input.getCellTableContext?.():null;
  const nested=(pos?.cellPath?.length??0)>1||(selected?.cellPath?.length??0)>1||(context?.cellPath?.length??0)>1;
  if(!nested)return {nested:false};
  if(selected||selecting||!validPath(pos?.cellPath)||!integer(pos?.sectionIndex)||!integer(pos?.parentParaIndex))return {nested:true,ok:false};
  const last=pos.cellPath.at(-1);
  // The legacy cursor's top-level cellIndex can differ from the final entry:
  // use the path as the sole authority for the target cell.
  return {nested:true,ok:true,pos:{...pos,cellPath:clonePath(pos.cellPath)},last};
}
function getCell(wasm,pos,path){
  const value=wasm.getCellInfoByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(path));
  if(!value || !integer(value.row)||!integer(value.col)||!integer(value.rowSpan)||value.rowSpan<1||!integer(value.colSpan)||value.colSpan<1)throw Error('중첩 표의 셀 정보를 확인할 수 없습니다.');
  return value;
}
function locate(wasm,pos,row,col,preserve){
  const path=clonePath(pos.cellPath), last=path.at(-1);
  const dims=wasm.getTableDimensionsByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(path));
  if(!dims||!integer(dims.rowCount)||!integer(dims.colCount)||!integer(dims.cellCount)||!dims.rowCount||!dims.colCount||!dims.cellCount)throw Error('중첩 표의 크기를 확인할 수 없습니다.');
  const r=Math.max(0,Math.min(row,dims.rowCount-1)),c=Math.max(0,Math.min(col,dims.colCount-1));
  function located(i){
    last.cellIndex=i;
    const outer=path[0];
    const out={...pos,controlIndex:outer.controlIndex,cellIndex:outer.cellIndex,cellParaIndex:outer.cellParaIndex,cellPath:path};delete out.cursorRect;
    if(!preserve){out.paragraphIndex=0;out.charOffset=0;last.cellParaIndex=0;}
    return out;
  }
  // Geometry can be cached from before a structural change. Always verify
  // the candidate against fresh logical metadata before trusting its index.
  if(typeof wasm.getTableCellBboxesByPath==='function')try{
    const boxes=wasm.getTableCellBboxesByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(path));
    if(Array.isArray(boxes))for(const box of boxes){
      if(!box||!integer(box.cellIdx)||box.cellIdx>=dims.cellCount||!integer(box.row)||!integer(box.col)||!integer(box.rowSpan)||!integer(box.colSpan))continue;
      if(r<box.row||r>=box.row+box.rowSpan||c<box.col||c>=box.col+box.colSpan)continue;
      last.cellIndex=box.cellIdx;const actual=getCell(wasm,pos,path);
      if(r>=actual.row&&r<actual.row+actual.rowSpan&&c>=actual.col&&c<actual.col+actual.colSpan)return located(box.cellIdx);
    }
  }catch{}
  for(let i=0;i<dims.cellCount;i++){
    last.cellIndex=i;
    const info=getCell(wasm,pos,path);
    if(r>=info.row&&r<info.row+info.rowSpan&&c>=info.col&&c<info.col+info.colSpan){
      return located(i);
    }
  }
  throw Error('변경 후 중첩 셀을 찾을 수 없습니다.');
}
export function performNestedStructure(services,mode,count=1) {
  const input=services?.getInputHandler?.(), target=nestedStructureTarget(input);
  if(!target.nested)return {handled:false};
  if(!target.ok||!modes.has(mode)||!integer(count)||count<1||count>63||(mode==='row'||mode==='col')&&count!==1){alertFailure('failed');return {handled:true,status:'unsupported'};}
  const pos=target.pos, path=pos.cellPath;
  let attempted=false,completed=false,beforeWidths=null,insertAt=null,measureWasm=null;
  try{
    input.executeOperation({kind:'snapshot',operationType:mode.startsWith('row')?'nestedTableRow':'nestedTableColumn',operation(wasm){
      const initial=getCell(wasm,pos,path),sec=pos.sectionIndex,para=pos.parentParaIndex;
      const deleting=mode==='row'||mode==='col';
      if(mode==='col-left'||mode==='col-right'){measureWasm=wasm;insertAt=initial.col+(mode==='col-right'?initial.colSpan:0);beforeWidths=captureVisibleWidths(wasm,pos);}
      const method=mode.startsWith('row')?(deleting?'deleteTableRowByPath':'insertTableRowByPath'):(deleting?'deleteTableColumnByPath':'insertTableColumnByPath');
      if(typeof wasm[method]!=='function')throw Error('중첩 표 엔진 기능이 없습니다.');
      const index=mode==='row-above'||mode==='row'?initial.row:mode==='row-below'?initial.row+initial.rowSpan-1:mode==='col-left'||mode==='col'?initial.col:initial.col+initial.colSpan-1;
      for(let i=0;i<count;i++){
        attempted=true;
        const result=deleting?wasm[method](sec,para,path,index):wasm[method](sec,para,path,index,mode==='row-below'||mode==='col-right');
        if(!result||result.ok!==true)throw Error('중첩 표 구조를 변경하지 못했습니다.');
      }
      const row=initial.row+(mode==='row-above'?count:0),col=initial.col+(mode==='col-left'?count:0);
      const preserve=!deleting||(mode==='row'?initial.rowSpan>1:initial.colSpan>1);
      const cursor=locate(wasm,pos,row,col,preserve);completed=true;return cursor;
    }});
    if(!completed){const recovery=input.history?.lastFailureRecovery;const status=attempted&&recovery!=='restored'&&recovery!=='rejected'?'failed_after_change':'failed';alertFailure(status);return {handled:true,status};}
    if(beforeWidths&&hasNewHorizontalClipping(beforeWidths,captureVisibleWidths(measureWasm,pos),insertAt,count))notifyNestedClipping();
    input.textarea?.focus();return {handled:true,status:'applied'};
  }catch(error){
    const recovery=input.history?.lastFailureRecovery;
    const status=attempted&&recovery!=='restored'&&recovery!=='rejected'?'failed_after_change':'failed';
    alertFailure(status);return {handled:true,status,error};
  }
}

const int=n=>Number.isSafeInteger(n)&&n>=0;
/** Delete precisely the nested table containing the cursor or selected object.
 * Uses the editor snapshot operation so the complete document can be undone. */
export function deleteNestedTableSelection(input) {
  if(!input) return {status:'unsupported'};
  const position=input.getCursorPosition?.();
  const selected=input.getSelectedTableRef?.();
  // An object selection is authoritative. Never infer a nested target from
  // a stale cursor when a different (top-level) table is selected.
  const target=selected ? {sec:selected.sec,ppi:selected.ppi,path:selected.cellPath} : {sec:position?.sectionIndex,ppi:position?.parentParaIndex,path:position?.cellPath};
  const {sec,ppi,path}=target;
  if(!Array.isArray(path)||path.length<2||!int(sec)||!int(ppi))return {status:'unsupported'};
  if(!path.every(part=>part&&int(part.controlIndex)&&int(part.cellIndex)&&int(part.cellParaIndex)))return {status:'unsupported'};
  const parent=path.slice(0,-1).map(part=>({...part})),inner=path.at(-1),last=parent.at(-1);
  const after={sectionIndex:sec,paragraphIndex:last.cellParaIndex,charOffset:0,parentParaIndex:ppi,controlIndex:parent[0].controlIndex,cellIndex:last.cellIndex,cellParaIndex:last.cellParaIndex,cellPath:parent,...(position?.isTextBox&&parent.length===1?{isTextBox:true}:{})};
  let attempted=false,applied=false;
  try {
    input.executeOperation({kind:'snapshot',operationType:'deleteNestedTable',operation(wasm){
      if(typeof wasm.deleteCellTableControlByPath!=='function')throw Error('중첩 표 삭제 기능을 사용할 수 없습니다.');
      attempted=true;
      const result=wasm.deleteCellTableControlByPath(sec,ppi,parent,inner.controlIndex);
      if(!result || result.ok!==true)throw Error('중첩 표를 삭제하지 못했습니다.');
      applied=true;return after;
    }});
    if(!applied){const recovery=input.history?.lastFailureRecovery;return {status:attempted&&recovery!=='restored'&&recovery!=='rejected'?'failed_after_change':'failed'};}
    if(selected)input.exitTableObjectSelection?.();
    input.textarea?.focus();
    return {status:'applied',cursor:after};
  } catch(error) {
    const recovery=input.history?.lastFailureRecovery;
    return {status:applied||(attempted&&recovery!=='restored'&&recovery!=='rejected')?'failed_after_change':'failed',error};
  }
}

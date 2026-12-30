/** Preserve the original HWP-unit values when a rounded dialog field was not
 * edited. Drop unchanged primitive properties so confirming one tab does not
 * silently rewrite unrelated cell or table settings. */
export function preserveTableDialogProperties(dialog, cellChanges, tableChanges) {
  const cell={...cellChanges}, table={...tableChanges};
  const cellOriginal=dialog.cellProps ?? {}, tableOriginal=dialog.tableProps ?? {};
  const display=value => (Math.round(value * 25.4 / 7200 * 10) / 10).toFixed(1);
  const unchanged=(field,original,input,output)=>{
    const value=input?.value;
    if(Object.hasOwn(output,field) && typeof original[field]==='number' && Number.isFinite(original[field]) &&
       typeof value==='string' && value.trim()!=='' && Number.isFinite(Number(value)) && Number(value)===Number(display(original[field]))) delete output[field];
  };
  unchanged('width',cellOriginal,dialog.cellWidthInput,cell);
  unchanged('height',cellOriginal,dialog.cellHeightInput,cell);
  for(const [name,title] of [['left','Left'],['right','Right'],['top','Top'],['bottom','Bottom']]){
    unchanged('padding'+title,cellOriginal,dialog.cellPaddingInputs?.[name],cell);
    unchanged('padding'+title,tableOriginal,dialog.tablePaddingInputs?.[name],table);
    unchanged('outer'+title,tableOriginal,dialog.marginOuterInputs?.[name],table);
  }
  unchanged('horzOffset',tableOriginal,dialog.horzOffsetInput,table);
  unchanged('vertOffset',tableOriginal,dialog.vertOffsetInput,table);
  unchanged('cellSpacing',tableOriginal,dialog.borderCellSpacingInput,table);
  if(tableOriginal.hasCaption){
    unchanged('captionSpacing',tableOriginal,dialog.captionSpacingInput,table);
    unchanged('captionWidth',tableOriginal,dialog.captionWidthInput,table);
  }
  for(const [changes,original] of [[cell,cellOriginal],[table,tableOriginal]]){
    // The border tab reconstructs all four objects even when no border was
    // edited. A redundant write can clone/replace an existing border fill.
    const borderKeys=['borderLeft','borderRight','borderTop','borderBottom'];
    // The engine treats border edits as a group and fills omitted sides with
    // defaults. Remove the group only if every supplied side is unchanged.
    const present=borderKeys.filter(key=>Object.hasOwn(changes,key));
    if(present.length && present.every(key=>changes[key] && original[key] &&
      ['type','width','color'].every(part=>changes[key][part]===original[key][part]))) {
      for(const key of present) delete changes[key];
    }
    const fillKeys=['fillType','fillColor','patternColor','patternType'];
    // As with borders, the engine treats a solid fill and pattern as a group;
    // a color write without fillType is ignored. Retain the complete submitted
    // group whenever any supplied value changed.
    const fillPresent=fillKeys.filter(key=>Object.hasOwn(changes,key));
    if(fillPresent.length && fillPresent.every(key=>Object.hasOwn(original,key) && changes[key]===original[key])) {
      for(const key of fillPresent)delete changes[key];
    }
    // Unsupported gradient/image fills are represented by the "none" radio
    // when the dialog opens; do not clear one merely by confirming.
    if(changes.fillType==='none' && original.fillType && !['none','solid'].includes(original.fillType)) delete changes.fillType;
    for(const [key,value] of Object.entries(changes)){
      if(borderKeys.includes(key)||fillKeys.includes(key))continue;
      if(Object.hasOwn(original,key) && value===original[key] &&
         (value===null || ['string','number','boolean'].includes(typeof value))) delete changes[key];
    }
  }
  return {cell,table};
}

/** Call this inside the editor's snapshot transaction. A rejected second
 * mutation throws so the snapshot history restores the first one too. */
export function applyTableDialogChanges(wasm, {sec,ppi,ci}, cellIndex, cell, table){
  if(Object.keys(cell).length){
    const result=wasm.setCellProperties(sec,ppi,ci,cellIndex,cell);
    if(!result || result.ok!==true)throw Error('셀 속성을 변경하지 못했습니다.');
  }
  if(Object.keys(table).length){
    const result=wasm.setTableProperties(sec,ppi,ci,table);
    if(!result || result.ok!==true)throw Error('표 속성을 변경하지 못했습니다.');
  }
}

/** Close the dialog after a post-commit refresh error so the same operation
 * cannot be accidentally submitted twice. The snapshot owns rollback. */
export function executeTableDialogChanges(dialog,cell,table,notify=globalThis.alert){
  if(!Object.keys(cell).length&&!Object.keys(table).length)return;
  const handler=dialog.services?.getInputHandler();let applied=false;
  try{
    const change=()=>{applyTableDialogChanges(dialog.wasm,dialog.tableCtx,dialog.cellIdx,cell,table);applied=true};
    if(handler){
      handler.executeOperation({kind:'snapshot',operationType:'objectProps',operation:()=>{change();return handler.getCursorPosition()}});
      if(!applied){notify('현재 편집 상태에서는 표 속성을 변경할 수 없습니다.');return false}
    }else{change();dialog.eventBus.emit('document-changed')}
  }catch(error){
    if(applied){notify('표 속성이 변경되었을 수 있지만 화면을 갱신하지 못했습니다. 문서를 확인하고 필요하면 실행 취소해 주세요.');return}
    notify('표 속성을 적용하지 못했습니다. 문서 상태를 확인해 주세요.');return false;
  }
}

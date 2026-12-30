import {captureSelectedCells,planSelectedCellChanges,applySelectedCells} from './multi-cell.mjs';
import {executeTableDialogChanges} from './preserve-table-dialog.mjs';

const clone=value=>JSON.parse(JSON.stringify(value));
// A 14.5 MiB image-backed HWPX required roughly 43 MiB additional RSS in
// local Node tests. Browser/device costs vary; bound the retained snapshot.
const MAX_VERIFY_BYTES=16*1024*1024;
function documentBytes(doc){
 if(!doc||typeof doc.getSourceFormat!=='function')throw Error('문서 변경 여부를 확인할 수 없습니다.');
 const format=doc.getSourceFormat(),method=format==='hwp'?'exportHwpWithReport':format==='hwpx'?'exportHwpxWithReport':null;
 if(!method||typeof doc[method]!=='function')throw Error('이 문서 형식은 여러 셀을 안전하게 수정할 수 없습니다.');
 const result=doc[method]();try{
  const loss=JSON.parse(result.contentLoss());if(!Number.isInteger(loss?.count)||loss.count!==0)throw Error('문서 보존 여부를 확인할 수 없어 여러 셀을 함께 수정할 수 없습니다.');
  const bytes=result.takeBytes();if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_VERIFY_BYTES)throw Error('문서가 너무 크거나 안전한 변경 확인을 할 수 없어 여러 셀을 함께 수정할 수 없습니다.');
  return bytes;
 }finally{result.free()}
}
function observeRevision(dialog,doc){
 const bus=dialog.eventBus;if(typeof bus?.on!=='function')throw Error('문서 변경 감지를 사용할 수 없습니다.');
 const state={invalid:false,bytes:documentBytes(doc),offs:[],disposed:false};
 const invalidate=()=>{state.invalid=true};
 try{for(const event of ['document-mutated','document-changed','document-swapped','edit-mode-changed','account-changed','document-account-changed']){
  const off=bus.on(event,invalidate);if(typeof off!=='function')throw Error('문서 변경 감지를 사용할 수 없습니다.');state.offs.push(off);
 }}catch(error){for(const off of state.offs)off();state.bytes=null;throw error}
 const previous=dialog.afterClose;
 const cleanup=()=>{if(state.disposed)return;state.disposed=true;for(const off of state.offs)off();state.offs=[];state.bytes=null;if(dialog.afterClose===cleanup)dialog.afterClose=previous;if(typeof previous==='function')previous.call(dialog)};
 dialog.afterClose=cleanup;return state;
}
function checkRevision(capture){
 const revision=capture.revision;if(!revision||revision.invalid||revision.disposed||!revision.bytes)throw Error('문서가 변경되었습니다. 다시 선택해 주세요.');
 const now=documentBytes(capture.doc),before=revision.bytes;
 if(now.length!==before.length)throw Error('문서가 변경되었습니다. 다시 선택해 주세요.');
 for(let i=0;i<now.length;i++)if(now[i]!==before[i])throw Error('문서가 변경되었습니다. 다시 선택해 주세요.');
}
function trackUserEdits(dialog){
 const dirty=dialog.__rhwpMultiBorderDirty??=new Set();
 const watch=(element,field,events=['input','change'])=>{for(const event of events)element?.addEventListener?.(event,()=>dirty.add(field))};
 for(const [side,title] of [['left','Left'],['right','Right'],['top','Top'],['bottom','Bottom']])watch(dialog.cellPaddingInputs?.[side],'padding'+title);
 watch(dialog.cellPaddingCheck,'applyInnerMargin',['change']);
 for(const el of dialog.cellVAlignBtns??[])watch(el,'verticalAlign',['click']);
 for(const el of dialog.cellTextDirBtns??[])watch(el,'textDirection',['click']);
 for(const [el,key] of [[dialog.cellHeaderCheck,'isHeader'],[dialog.cellProtectCheck,'cellProtect'],[dialog.cellFieldNameInput,'fieldName'],[dialog.cellEditableCheck,'editableInForm'],[dialog.cellWidthInput,'width'],[dialog.cellHeightInput,'height']])watch(el,key);
 for(const el of [dialog.bgNoneRadio,dialog.bgColorRadio])watch(el,'fillType',['click','change']);
 for(const [el,key] of [[dialog.bgColorPicker,'fillColor'],[dialog.bgPatternColorPicker,'patternColor'],[dialog.bgPatternTypeSelect,'patternType']])watch(el,key);
 dialog.cellApplySizeCheck?.addEventListener?.('change',()=>{if(dialog.cellApplySizeCheck.checked){dirty.add('width');dirty.add('height')}});
 return dirty;
}
function explicitCellEdits(dialog,dirty,cell){
 const patch={...cell},hu=value=>Math.round((parseFloat(value)||0)*7200/25.4);
 if(dirty.has('applyInnerMargin'))patch.applyInnerMargin=!!dialog.cellPaddingCheck.checked;
 if(dialog.cellPaddingCheck.checked)for(const [side,title] of [['left','Left'],['right','Right'],['top','Top'],['bottom','Bottom']])if(dirty.has('padding'+title))patch['padding'+title]=hu(dialog.cellPaddingInputs[side].value);
 if(dirty.has('verticalAlign')){const i=dialog.cellVAlignBtns.findIndex(x=>x.classList.contains('active'));if(i>=0)patch.verticalAlign=i}
 if(dirty.has('textDirection')){const i=dialog.cellTextDirBtns.findIndex(x=>x.classList.contains('active'));if(i>=0)patch.textDirection=i}
 if(dirty.has('isHeader'))patch.isHeader=!!dialog.cellHeaderCheck.checked;
 if(dirty.has('cellProtect'))patch.cellProtect=!!dialog.cellProtectCheck.checked;
 if(dirty.has('fieldName'))patch.fieldName=dialog.cellFieldNameInput.value;
 if(dirty.has('editableInForm'))patch.editableInForm=!!dialog.cellEditableCheck.checked;
 if(dialog.cellApplySizeCheck.checked){if(dirty.has('width'))patch.width=hu(dialog.cellWidthInput.value);if(dirty.has('height'))patch.height=hu(dialog.cellHeightInput.value)}
 const borderKeys=['borderLeft','borderRight','borderTop','borderBottom'];
 if(borderKeys.some(key=>dirty.has(key)))for(const [i,key] of borderKeys.entries())patch[key]=clone(dialog.borderEdits[i]);
 if(['fillType','fillColor','patternColor','patternType'].some(key=>dirty.has(key))){
  if(dialog.bgColorRadio.checked)Object.assign(patch,{fillType:'solid',fillColor:dialog.bgColorPicker.value,patternColor:dialog.bgPatternColorPicker.value,patternType:parseInt(dialog.bgPatternTypeSelect.value,10)});
  else patch.fillType='none';
 }
 return patch;
}
/** Called when the actual table-properties dialog finishes populating. */
export function captureMultiCellDialog(dialog){
  const handler=dialog.services?.getInputHandler?.();
  if(!handler?.isInCellSelectionMode?.())return null;
  try{
    const block=handler.getSelectedCellBlock();
    if(!block || !Array.isArray(block.cellIndices) || !block.cellIndices.length)throw Error('선택한 셀을 확인할 수 없습니다.');
    if(block.cellIndices.length===1 && (block.cellPath?.length??0)<=1)return null;
    if(block.sec!==dialog.tableCtx.sec||block.ppi!==dialog.tableCtx.ppi||block.ci!==dialog.tableCtx.ci)throw Error('선택한 표가 변경되었습니다.');
    const cells=captureSelectedCells(dialog.wasm,block,dialog.cellIdx);
    if(JSON.stringify(cells.cells.find(c=>c.index===dialog.cellIdx)?.properties)!==JSON.stringify(dialog.cellProps))throw Error('선택한 셀의 속성이 변경되었습니다.');
    const doc=dialog.wasm.borrowDocumentHandle();
    return {cells,table:clone(dialog.tableProps),generation:dialog.wasm.documentGeneration,doc,fileName:dialog.wasm.fileName,fileHandle:dialog.wasm.currentFileHandle,dirty:trackUserEdits(dialog),revision:observeRevision(dialog,doc)};
  }catch(error){return {error:error instanceof Error?error.message:String(error)}}
}

function validate(dialog,capture){
  const handler=dialog.services?.getInputHandler?.();
  if(!handler?.isInCellSelectionMode?.())throw Error('셀 선택이 변경되었습니다. 다시 선택해 주세요.');
  const block=handler.getSelectedCellBlock();
  if(!block||block.sec!==capture.cells.sec||block.ppi!==capture.cells.ppi||block.ci!==capture.cells.ci||
     (block.cellPath?.length??0)>1||JSON.stringify([...block.cellIndices].sort((a,b)=>a-b))!==JSON.stringify(capture.cells.cells.map(x=>x.index).sort((a,b)=>a-b)))throw Error('셀 선택이 변경되었습니다. 다시 선택해 주세요.');
  if(dialog.wasm.documentGeneration!==capture.generation||dialog.wasm.borrowDocumentHandle()!==capture.doc||dialog.wasm.fileName!==capture.fileName||dialog.wasm.currentFileHandle!==capture.fileHandle)throw Error('문서가 변경되었습니다. 다시 선택해 주세요.');
  checkRevision(capture);
  if(JSON.stringify(dialog.wasm.getTableProperties(block.sec,block.ppi,block.ci))!==JSON.stringify(capture.table))throw Error('표 속성이 변경되었습니다. 다시 선택해 주세요.');
  return handler;
}

/** Same return contract as the existing dialog: false keeps it open. */
export function executeMultiCellDialogChanges(dialog,cell,table,notify=globalThis.alert){
  const capture=dialog.__rhwpMultiCell;
  if(!capture)return executeTableDialogChanges(dialog,cell,table,notify);
  if(capture.error){if(!Object.keys(cell).length&&!Object.keys(table).length)return;notify(capture.error);return false}
  cell=explicitCellEdits(dialog,capture.dirty,cell);
  if(!Object.keys(cell).length&&!Object.keys(table).length)return;
  let applied=false;
  try{
    const handler=validate(dialog,capture);
    // Validate and plan before entering the transaction, then repeat inside it
    // to protect against a document/selection change in between.
    const preview=planSelectedCellChanges(dialog.wasm,capture.cells,cell,capture.dirty);
    if(!preview.length&&!Object.keys(table).length)return;
    handler.executeOperation({kind:'snapshot',operationType:'multiCellProps',operation:()=>{
      validate(dialog,capture);applySelectedCells(dialog.wasm,capture.cells,cell,capture.dirty);
      if(Object.keys(table).length){const result=dialog.wasm.setTableProperties(capture.cells.sec,capture.cells.ppi,capture.cells.ci,table);if(!result||result.ok!==true)throw Error('표 속성을 변경하지 못했습니다.')}
      applied=true;return handler.getCursorPosition();
    }});
    if(!applied){notify('현재 편집 상태에서는 셀 속성을 변경할 수 없습니다.');return false}
  }catch(error){
    if(applied){notify('셀 속성이 변경되었을 수 있지만 화면을 갱신하지 못했습니다. 문서를 확인하고 필요하면 실행 취소해 주세요.');return}
    notify(error instanceof Error?error.message:'셀 속성을 변경하지 못했습니다.');return false;
  }
}

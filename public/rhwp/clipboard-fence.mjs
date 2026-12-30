/** Guard asynchronous clipboard reads against stale editor state.
 * The host must provide synchronous document events and snapshot export APIs.
 */
const MAX_BYTES=16*1024*1024;
function snapshot(doc){
 const source=String(doc.getSourceFormat?.()??'').toLowerCase();
 if(source==='hml'){
  if(typeof doc.getHmlSaveState!=='function'||typeof doc.exportHml!=='function')throw Error('붙여넣기 전 HML 문서 상태를 확인할 수 없습니다.');
  let state;try{const raw=doc.getHmlSaveState();state=typeof raw==='string'?JSON.parse(raw):raw}catch{throw Error('붙여넣기 전 HML 문서 상태를 확인할 수 없습니다.')}
  if(state?.sourceFormat!=='hml'||state.hmlSavable!==true||!Array.isArray(state.blockers)||state.blockers.length)throw Error('이 HML 문서는 붙여넣기 전 내용을 안전하게 확인할 수 없습니다.');
  const bytes=doc.exportHml();
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_BYTES)throw Error('문서가 너무 커서 비동기 붙여넣기를 안전하게 확인할 수 없습니다.');
  return bytes;
 }
 // Imported PDFs have an editable document model. Compare that model as
 // HWPX only when the engine reports that export would not lose content.
 const method=source==='hwpx'||source==='pdf'?'exportHwpxWithReport':source==='hwp'?'exportHwpWithReport':null;
 if(typeof doc[method]!=='function')throw Error('붙여넣기 전 문서 상태를 확인할 수 없습니다.');
 const report=doc[method]();
 try{
  const loss=JSON.parse(report.contentLoss());
  if(!Number.isSafeInteger(loss?.count)||loss.count!==0)throw Error('이 문서는 붙여넣기 전 내용을 안전하게 확인할 수 없습니다.');
  const bytes=report.takeBytes();
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_BYTES)throw Error('문서가 너무 커서 비동기 붙여넣기를 안전하게 확인할 수 없습니다.');
  return bytes;
 }finally{report.free()}
}
export function beginAsyncPaste(handler){
 const wasm=handler?.wasm,bus=handler?.eventBus,cursor=handler?.cursor,doc=wasm?.borrowDocumentHandle?.(),generation=wasm?.documentGeneration;
 if(!doc||!Number.isSafeInteger(generation)||generation<0||typeof bus?.on!=='function'||typeof cursor?.recoveryCheckpoint!=='function')throw Error('붙여넣기 전 편집 상태를 확인할 수 없습니다.');
 const checkpoint=cursor.recoveryCheckpoint(),before=snapshot(doc),offs=[];let changed=false,closed=false;
 try{for(const event of ['document-mutated','document-changed','document-swapped','edit-mode-changed','account-changed','document-account-changed']){const off=bus.on(event,()=>{changed=true});if(typeof off!=='function')throw Error('문서 변경을 감지할 수 없습니다.');offs.push(off)}}catch(error){for(const off of offs)off();throw error}
 function unchanged(){return !closed&&!changed&&handler.active&&!handler.isFormMode?.()&&handler.editMode!=='form'&&wasm.borrowDocumentHandle()===doc&&wasm.documentGeneration===generation&&checkpoint.unchanged()}
 return {
  unchanged,
  verify(){if(!unchanged())throw Error('문서나 선택이 변경되어 붙여넣기를 취소했습니다.');const after=snapshot(doc);if(after.length!==before.length||after.some((value,index)=>value!==before[index]))throw Error('문서가 변경되어 붙여넣기를 취소했습니다.');},
  close(){if(closed)return;closed=true;for(const off of offs)off();offs.length=0}
 };
}

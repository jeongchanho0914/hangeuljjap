import {assertFindHit} from './find-hit-guard.mjs';
import {planSafeReplace,applySafeReplace} from './safe-replace.mjs';
const blockedDialogs=new WeakSet();
export function resetSafeFindReplace(dialog){blockedDialogs.delete(dialog)}
/** Execute the user's replacement as one undoable operation. */
export function runSafeFindReplace(dialog,hit=null){
 const fail=message=>{dialog.statusLabel.textContent=message;return {ok:false,count:0}};
 if(blockedDialogs.has(dialog))return fail('앞선 변경 결과를 확인하고 필요한 경우 실행 취소한 뒤 찾기 창을 다시 열어 주세요.');
 const wasm=dialog?.services?.wasm,handler=dialog?.services?.getInputHandler?.(),query=dialog?.queryInput?.value,replacement=dialog?.replaceInput?.value,matchCase=!!dialog?.caseSensitiveCheck?.checked;
 if(!handler||typeof wasm?.borrowDocumentHandle!=='function')return fail('현재 편집 상태에서 바꾸기를 실행할 수 없습니다.');
 const doc=wasm.borrowDocumentHandle(),generation=wasm.documentGeneration;if(!doc)return fail('먼저 문서를 열어 주세요.');
 try{
  if(hit)assertFindHit(wasm,hit,dialog.hitGuard,query,matchCase);
  const initial=planSafeReplace(doc,query,replacement,matchCase,hit);if(!initial.jobs.length)return {ok:true,count:0};
  const signature=p=>JSON.stringify(p.jobs.map(({target,start,length,text})=>({target,start,length,text}))),expected=signature(initial);
  let invoked=false,applied=false,result;
  try{handler.executeOperation({kind:'snapshot',operationType:hit?'replaceText':'replaceAll',operation:active=>{
   invoked=true;if(active.borrowDocumentHandle()!==doc||active.documentGeneration!==generation||dialog.queryInput.value!==query||dialog.replaceInput.value!==replacement||!!dialog.caseSensitiveCheck.checked!==matchCase)throw Error('문서나 검색 조건이 바뀌어 변경을 취소했습니다.');
   if(hit)assertFindHit(active,hit,dialog.hitGuard,query,matchCase);
   const current=planSafeReplace(doc,query,replacement,matchCase,hit);if(signature(current)!==expected)throw Error('검색 결과가 바뀌어 변경을 취소했습니다.');result=applySafeReplace(doc,current);applied=true;return handler.getCursorPosition();
  }})}catch(error){dialog.currentHit=null;dialog.hitGuard=null;if(invoked)blockedDialogs.add(dialog);return fail(invoked?(applied?'글자가 바뀌었을 수 있지만 화면 갱신에 실패했습니다. 문서를 확인하고 필요한 경우 실행 취소한 뒤 창을 다시 열어 주세요.':'바꾸기 중 오류가 발생했습니다. 문서의 변경 여부를 확인하고 필요한 경우 실행 취소한 뒤 창을 다시 열어 주세요.'):(error instanceof Error?error.message:String(error)))}
  if(!invoked||!applied)return fail('현재 편집 상태에서 바꾸기가 거절됐습니다.');return result;
 }catch(error){if(hit){dialog.currentHit=null;dialog.hitGuard=null}return fail(error instanceof Error?error.message:String(error))}
}

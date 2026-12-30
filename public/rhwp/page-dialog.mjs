import {assertSafeSplit,createPageSetupOperation} from './page-setup.mjs';
const contexts=new WeakMap();const repr=value=>JSON.stringify(value??null);const uint=n=>Number.isSafeInteger(n)&&n>=0;
export function getPageSetupSection(services,notify=globalThis.alert){const handler=services?.getInputHandler?.();if(handler?.isInSeparateCaretSpace?.()){if(typeof notify==='function')notify('머리말이나 각주 편집을 마치고 본문을 클릭한 뒤 편집 용지를 열어 주세요.');return null}const pos=handler?.getCursorPosition?.();return uint(pos?.sectionIndex)?pos.sectionIndex:null}
export function releasePageDialog(dialog){const old=contexts.get(dialog);if(!old)return;contexts.delete(dialog);for(const unsubscribe of old.off)if(typeof unsubscribe==='function')unsubscribe()}
export function initPageDialog(dialog){
 releasePageDialog(dialog);const handler=dialog?.services?.getInputHandler?.(),wasm=dialog?.wasm,bus=dialog?.eventBus;
 if(!handler||typeof wasm?.borrowDocumentHandle!=='function'||typeof bus?.on!=='function')throw Error('용지 설정에 필요한 편집 상태를 확인할 수 없습니다.');
 const pos=handler.getCursorPosition?.(),doc=wasm.borrowDocumentHandle(),generation=wasm.documentGeneration;if(!doc||!pos||pos.sectionIndex!==dialog.sectionIdx||!uint(generation))throw Error('현재 구역을 확인할 수 없습니다.');
 const state={handler,doc,generation,position:repr(pos),selection:repr(handler.getSelection?.()),section:dialog.sectionIdx,initial:JSON.parse(JSON.stringify(dialog.pageDef)),changed:false,off:[]};
 for(const name of ['document-swapped','document-mutated','document-changed','edit-mode-changed'])state.off.push(bus.on(name,()=>{state.changed=true}));contexts.set(dialog,state);
}
export function applyPageDialog(dialog,notify=globalThis.alert){
 let state=null,invoked=false,mutated=false;
 try{
  state=contexts.get(dialog);const handler=dialog?.services?.getInputHandler?.(),wasm=dialog?.wasm,context=dialog?.services?.getContext?.();
  if(!state||handler!==state.handler||!context?.hasDocument||context.isFormMode||context.isEditable===false)throw Error('현재 편집 상태에서는 용지 설정을 변경할 수 없습니다.');
  const check=()=>{if(state.changed||wasm.borrowDocumentHandle()!==state.doc||wasm.documentGeneration!==state.generation||repr(handler.getCursorPosition?.())!==state.position||repr(handler.getSelection?.())!==state.selection)throw Error('문서나 선택 위치가 변경됐어요. 창을 다시 열어 주세요.')};check();
  const cursor=handler.getCursorPosition(),scope=dialog.scopeSelect.value;
  if(scope==='new-section'&&(handler.isInSeparateCaretSpace?.()||handler.isInCellSelectionMode?.()||handler.isInPictureObjectSelection?.()||handler.isInTableObjectSelection?.()||handler.hasSelection?.()))throw Error('본문에서 선택을 해제하고 커서를 놓은 뒤 다시 시도해 주세요.');
  const values={width:dialog.widthInput.value,height:dialog.heightInput.value,landscape:!!dialog.landscapeRadios[1].checked,binding:Number(dialog.bindingRadios.find(r=>r.checked)?.value),...Object.fromEntries(Object.entries(dialog.marginInputs).map(([k,input])=>[k,input.value]))};
  const operation=createPageSetupOperation({scope,section:state.section,cursor,initial:state.initial,values,assertUnchanged:check});
  if(scope==='new-section')assertSafeSplit(state.doc,state.section,cursor.paragraphIndex,cursor.charOffset);
  handler.executeOperation({kind:'snapshot',operationType:'pageSetup',operation:target=>{invoked=true;const result=operation(target);mutated=result!==null;return result}});
  if(!invoked)throw Error('현재 편집 상태에서 용지 설정이 거절됐습니다.');return true;
 }catch(error){
  if(invoked&&state){state.changed=true;const message=mutated?'용지 설정이 변경됐을 수 있지만 화면 갱신에 실패했습니다. 문서를 확인하고 필요한 경우 실행 취소한 뒤 창을 다시 열어 주세요.':'용지 설정 중 오류가 발생했습니다. 문서의 변경 여부를 확인하고 필요한 경우 실행 취소한 뒤 창을 다시 열어 주세요.';if(typeof notify==='function')notify(message);}
  else if(typeof notify==='function')notify(error instanceof Error?error.message:String(error));
  return false;
 }
}

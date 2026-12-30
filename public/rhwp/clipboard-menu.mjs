import {beginAsyncPaste} from './clipboard-fence.mjs';
/** Paste from a toolbar/menu without acting on a stale document or selection. */
export async function performMenuPaste(handler, clipboard=globalThis.navigator?.clipboard, legacyDocument=globalThis.document){
 if(!handler.active||handler.editMode==='form'||handler.isFormMode?.())return false;
 handler.focusTextarea();
 if(!handler.wasm.borrowDocumentHandle())return false;
 let fence;
 const notify=message=>globalThis.alert?.(message);
 try{
  if(!clipboard?.read&&!clipboard?.readText){const success=legacyDocument?.execCommand?.('paste')===true;if(!success)notify('브라우저에서 메뉴 붙여넣기를 허용하지 않습니다. Ctrl+V를 사용해 주세요.');return success}
  fence=beginAsyncPaste(handler);
  const live=()=>fence.unchanged();
  const data=new Map(),files=[];
  if(clipboard.read){
   const items=await clipboard.read();if(!live())throw Error('문서나 선택이 변경되어 붙여넣기를 취소했습니다.');
   for(const item of items){for(const type of item.types||[]){if(!['text/plain','text/html','text/rtf'].includes(type)&&!type.startsWith('image/'))continue;let blob;try{blob=await item.getType(type)}catch{continue}if(!live())throw Error('문서나 선택이 변경되어 붙여넣기를 취소했습니다.');if(type.startsWith('image/'))files.push({kind:'file',type,getAsFile:()=>blob});else if(!data.has(type)){data.set(type,await blob.text());if(!live())throw Error('문서나 선택이 변경되어 붙여넣기를 취소했습니다.')}}}
  }else{data.set('text/plain',await clipboard.readText());if(!live())throw Error('문서나 선택이 변경되어 붙여넣기를 취소했습니다.')}
  if(![...data.values()].some(Boolean)&&!files.length){notify('붙여넣을 수 있는 내용이 없습니다.');return false}
  fence.verify();
  handler.onPaste({preventDefault(){},clipboardData:{getData:type=>data.get(type)||'',items:files}});return true;
 }catch(error){notify(error instanceof Error&&/붙여넣기|문서 변경/.test(error.message)?error.message:'클립보드를 읽을 수 없습니다. 권한을 허용하거나 Ctrl+V를 사용해 주세요.');return false}
 finally{fence?.close()}
}

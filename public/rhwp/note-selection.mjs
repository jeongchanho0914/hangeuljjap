const valid=(pos,texts)=>pos&&Number.isSafeInteger(pos.fnParaIdx)&&pos.fnParaIdx>=0&&pos.fnParaIdx<texts.length&&Number.isSafeInteger(pos.charOffset)&&pos.charOffset>=0&&pos.charOffset<=Array.from(texts[pos.fnParaIdx]).length;
const object=x=>typeof x==='string'?JSON.parse(x):x;
/** Capture the actual anchor/focus order for undo, not only sorted endpoints. */
export function captureNoteSelection(cursor,context,ordered,texts){
 if(!ordered){if(cursor.getFootnoteSelection?.())throw Error('각주 선택을 확인할 수 없습니다.');return null}const state=cursor.getFootnoteSelection?.();if(!state||!valid(state.anchor,texts)||!valid(state.focus,texts))throw Error('각주 선택을 확인할 수 없습니다.');
 const order=(a,b)=>a.fnParaIdx-b.fnParaIdx||a.charOffset-b.charOffset, [start,end]=order(state.anchor,state.focus)<=0?[state.anchor,state.focus]:[state.focus,state.anchor];
 if(JSON.stringify(start)!==JSON.stringify(ordered.start)||JSON.stringify(end)!==JSON.stringify(ordered.end)||state.pageNum!==context.pageNum||state.footnoteIndex!==context.footnoteIndex||state.focus.fnParaIdx!==context.innerParaIdx||state.focus.charOffset!==context.charOffset)throw Error('각주 선택이 변경되었습니다.');
 return {mode:'footnote',target:{sectionIdx:context.sectionIdx,paraIdx:context.paraIdx,controlIdx:context.controlIdx},anchor:{...state.anchor},focus:{...state.focus}};
}
export function restoreNoteSelection(handler,state){
 let checkpoint;try{const c=handler.cursor,t=state.target;if(state.mode!=='footnote'||!c.isInFootnote()||c.fnSectionIdx!==t.sectionIdx||c.fnParaIdx!==t.paraIdx||c.fnControlIdx!==t.controlIdx)return false;const d=handler.wasm.borrowDocumentHandle(),info=object(d.getFootnoteInfo(t.sectionIdx,t.paraIdx,t.controlIdx));if(!info?.ok||!Array.isArray(info.texts)||!valid(state.anchor,info.texts)||!valid(state.focus,info.texts))return false;
 if(typeof c.recoveryCheckpoint!=='function')return false;checkpoint=c.recoveryCheckpoint();c.clearSelection();c.setFnCursorPosition(state.anchor.fnParaIdx,state.anchor.charOffset);c.setFnAnchor();c.setFnCursorPosition(state.focus.fnParaIdx,state.focus.charOffset);return true;
 }catch{try{checkpoint?.restore()}catch{}return false}
}

/** Validate a single find result against the exact document and text found.
 * It is not a protected-field check: that must run separately. */
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
function textAt(doc,hit){
 if(!hit?.found||![hit.sec,hit.para,hit.charOffset,hit.length].every(integer)||hit.length===0)throw Error('검색 결과를 확인할 수 없습니다.');
 // The existing replacement command only supports body or one-level cells;
 // it must never treat a nested cell path as a body paragraph.
 if(Array.isArray(hit.cellPath)&&hit.cellPath.length>0)throw Error('중첩 표 검색 결과는 아직 안전하게 바꿀 수 없습니다.');
 const c=hit.cellContext;
 if(c){if(![c.parentPara,c.ctrlIdx,c.cellIdx,c.cellPara].every(integer)||typeof doc.getTextInCell!=='function')throw Error('표 안 검색 결과를 확인할 수 없습니다.');return doc.getTextInCell(hit.sec,c.parentPara,c.ctrlIdx,c.cellIdx,c.cellPara,hit.charOffset,hit.length)}
 if(typeof doc.getTextRange!=='function')throw Error('검색 결과를 확인할 수 없습니다.');return doc.getTextRange(hit.sec,hit.para,hit.charOffset,hit.length);
}
function hitKey(hit){const c=hit?.cellContext;return JSON.stringify({sec:hit?.sec,para:hit?.para,charOffset:hit?.charOffset,length:hit?.length,cell:c?{parentPara:c.parentPara,ctrlIdx:c.ctrlIdx,cellIdx:c.cellIdx,cellPara:c.cellPara}:null,cellPath:hit?.cellPath??null})}
export function captureFindHit(wasm,hit,query,caseSensitive){
 if(typeof wasm?.borrowDocumentHandle!=='function'||!integer(wasm.documentGeneration)||typeof query!=='string'||!query)throw Error('검색 결과를 확인할 수 없습니다.');
 const doc=wasm.borrowDocumentHandle();if(!doc)throw Error('문서가 열려 있지 않습니다.');const text=textAt(doc,hit);if(typeof text!=='string'||!text)throw Error('검색한 글자를 확인할 수 없습니다.');
 return {doc,generation:wasm.documentGeneration,query,caseSensitive:!!caseSensitive,text,key:hitKey(hit)};
}
export function assertFindHit(wasm,hit,guard,query,caseSensitive){
 if(!guard||typeof wasm?.borrowDocumentHandle!=='function'||wasm.borrowDocumentHandle()!==guard.doc||wasm.documentGeneration!==guard.generation||guard.query!==query||guard.caseSensitive!==!!caseSensitive)throw Error('문서나 검색 조건이 바뀌었습니다. 다시 찾은 뒤 바꿔 주세요.');
 if(hitKey(hit)!==guard.key)throw Error('찾은 위치가 바뀌었습니다. 다시 찾은 뒤 바꿔 주세요.');
 if(textAt(guard.doc,hit)!==guard.text)throw Error('찾은 위치의 글자가 바뀌었습니다. 다시 찾은 뒤 바꿔 주세요.');
}

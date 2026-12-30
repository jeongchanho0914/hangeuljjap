/** Safe, synchronous memo operations for a single document paragraph/cell.
 * Invoke mutations inside the editor's existing snapshot history transaction.
 */
const uint=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
function readJson(raw){return typeof raw==='string'?JSON.parse(raw):raw}
function pathOf(position){
 const parts=position.cellPath?.length?position.cellPath:[{controlIndex:position.controlIndex,cellIndex:position.cellIndex,cellParaIndex:position.cellParaIndex}];
 if(parts.length!==1||parts.some(x=>!x||!uint(x.controlIndex)||!uint(x.cellIndex)||!uint(x.cellParaIndex)))throw Error('중첩 표나 확인할 수 없는 표 셀에는 메모를 넣을 수 없습니다.');
 return parts.map(({controlIndex,cellIndex,cellParaIndex})=>({controlIndex,cellIndex,cellParaIndex}));
}
export function memoRange(doc,start,end=start){
 if(!doc||!start||!end||!uint(start.sectionIndex)||start.sectionIndex!==end.sectionIndex||!uint(start.charOffset)||!uint(end.charOffset)||start.charOffset>end.charOffset)throw Error('같은 문단의 올바른 범위를 선택해 주세요.');
 const cell=start.parentParaIndex!==undefined;if(cell!==(end.parentParaIndex!==undefined))throw Error('같은 문단을 선택해 주세요.');
 if(!cell){if(!uint(start.paragraphIndex)||start.paragraphIndex!==end.paragraphIndex)throw Error('메모는 한 문단씩 넣을 수 있습니다.');
   if(end.charOffset>doc.getParagraphLength(start.sectionIndex,start.paragraphIndex))throw Error('선택 범위가 문단 끝을 벗어났습니다.');
   return {sectionIndex:start.sectionIndex,paraIndex:start.paragraphIndex,start:start.charOffset,end:end.charOffset,path:null};
 }
 if(!uint(start.parentParaIndex)||start.parentParaIndex!==end.parentParaIndex)throw Error('같은 표 셀을 선택해 주세요.');
 const p=pathOf(start),q=pathOf(end);if(JSON.stringify(p)!==JSON.stringify(q))throw Error('메모는 한 표 셀의 한 문단씩 넣을 수 있습니다.');
 const path=JSON.stringify(p);if(end.charOffset>doc.getCellParagraphLengthByPath(start.sectionIndex,start.parentParaIndex,path))throw Error('선택 범위가 표 셀 문단 끝을 벗어났습니다.');
 return {sectionIndex:start.sectionIndex,paraIndex:start.parentParaIndex,start:start.charOffset,end:end.charOffset,path};
}
function checkedText(text){if(typeof text!=='string'||!text.trim()||text.length>10000)throw Error('메모 내용을 1자 이상 10,000자 이내로 입력해 주세요.');return text}
function checkedResult(raw){const result=readJson(raw);if(!result||result.ok!==true)throw Error(result?.message||'메모 작업을 완료하지 못했습니다.');return result}
export function listMemos(doc){if(!doc)return [];const list=readJson(doc.getMemoList());if(!Array.isArray(list))throw Error('메모 목록을 불러올 수 없습니다.');return list}
function editableMemo(doc,id){if(!uint(id))throw Error('올바르지 않은 메모입니다.');const matches=listMemos(doc).filter(x=>x.id===id);if(matches.length!==1||matches[0].editable!==true)throw Error('편집할 수 없는 메모입니다.');return matches[0]}
export function insertMemo(doc,selection,{author='',text}={}){
 const validText=checkedText(text);if(typeof author!=='string'||author.length>200)throw Error('작성자 이름을 확인해 주세요.');
 const range=memoRange(doc,selection?.start,selection?.end??selection?.start),json=JSON.stringify({author,text:validText});
 return checkedResult(range.path===null?doc.insertMemo(range.sectionIndex,range.paraIndex,range.start,range.end,json):doc.insertMemoByPath(range.sectionIndex,range.paraIndex,range.path,range.start,range.end,json));
}
export function editMemo(doc,id,text){editableMemo(doc,id);return checkedResult(doc.setMemoText(id,checkedText(text)))}
export function deleteMemo(doc,id){editableMemo(doc,id);return checkedResult(doc.removeMemo(id))}

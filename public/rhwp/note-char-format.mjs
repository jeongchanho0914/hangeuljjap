import {captureNoteStructure,verifyNoteFormatting} from './note-proof.mjs';
import {captureNoteSelection} from './note-selection.mjs';

const obj=value=>typeof value==='string'?JSON.parse(value):value;
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

/** Format only a verified, nonempty selection in a single footnote/endnote.
 * executeOperation's snapshot owns rollback and selection restoration. */
export function formatNoteSelection(handler,props){
 const c=handler.cursor,sel=c.getFootnoteSelectionOrdered?.();
 if(!sel)return false;
 const context={mode:'footnote',sectionIdx:c.fnSectionIdx,paraIdx:c.fnParaIdx,controlIdx:c.fnControlIdx,footnoteIndex:c.fnFootnoteIndex,pageNum:c.fnPageNum,innerParaIdx:c.fnInnerParaIdx,charOffset:c.fnCharOffset};
 if(![context.sectionIdx,context.paraIdx,context.controlIdx,context.innerParaIdx,context.charOffset].every(integer))throw Error('각주 선택을 확인할 수 없습니다.');
 const doc=handler.wasm.borrowDocumentHandle(),args=[context.sectionIdx,context.paraIdx,context.controlIdx];
 if(!doc||typeof doc.applyCharFormatInFootnote!=='function')throw Error('현재 문서 엔진은 각주 글자 서식을 지원하지 않습니다.');
 const before=obj(doc.getFootnoteInfo(...args));
 if(!before?.ok||!Array.isArray(before.texts)||before.texts.length!==before.paraCount||before.texts.some(x=>typeof x!=='string'))throw Error('각주 내용을 확인할 수 없습니다.');
 const a=sel.start,b=sel.end;
 if(![a?.fnParaIdx,a?.charOffset,b?.fnParaIdx,b?.charOffset].every(integer)||a.fnParaIdx>b.fnParaIdx||b.fnParaIdx>=before.texts.length||a.charOffset>Array.from(before.texts[a.fnParaIdx]).length||b.charOffset>Array.from(before.texts[b.fnParaIdx]).length||a.fnParaIdx===b.fnParaIdx&&a.charOffset>=b.charOffset)throw Error('각주 선택 범위를 확인할 수 없습니다.');
 if(!props||typeof props!=='object'||Array.isArray(props))throw Error('글자 서식을 확인할 수 없습니다.');
 const proof=captureNoteStructure({doc,context,before,selection:sel});if(!proof)throw Error('이 각주의 구조는 안전하게 확인할 수 없어 서식을 바꾸지 않았습니다.');
 const selection=captureNoteSelection(c,context,sel,before.texts),bodyBefore=doc.getTextFileUnicode(),cursor=c.getPosition(),json=JSON.stringify(props);
 if(typeof bodyBefore!=='string')throw Error('본문을 확인할 수 없습니다.');
 let applied=false;
 handler.executeOperation({kind:'snapshot',operationType:'applyCharFormatInFootnote',editContext:context,editContextAfter:context,selectionBefore:selection,selectionAfter:selection,operation:bridge=>{
  if(bridge.borrowDocumentHandle()!==doc||!same(obj(doc.getFootnoteInfo(...args)).texts,before.texts))throw Error('문서가 변경되어 서식을 적용하지 않았습니다.');
  for(let p=a.fnParaIdx;p<=b.fnParaIdx;p++){
   const start=p===a.fnParaIdx?a.charOffset:0,end=p===b.fnParaIdx?b.charOffset:Array.from(before.texts[p]).length;
   if(start===end)continue;
   if(!obj(doc.applyCharFormatInFootnote(...args,p,start,end,json))?.ok)throw Error('각주 서식을 적용하지 못했습니다.');
  }
  if(doc.getTextFileUnicode()!==bodyBefore||!same(obj(doc.getFootnoteInfo(...args)).texts,before.texts))throw Error('문자 내용이 변경되어 서식을 취소했습니다.');
  const after=obj(doc.getFootnoteInfo(...args)),afterProof=captureNoteStructure({doc,context,before:after,selection:sel});if(!verifyNoteFormatting(proof,afterProof,a,b))throw Error('다른 문서 내용이 변경되어 서식을 취소했습니다.');
  applied=true;return {...cursor};
 }});
 return applied;
}

import {pasteNoteExtended} from './note-paste-extended.mjs';
import {verifyNoteStructure,captureNoteStructure,verifySingleNoteInsertion} from './note-proof.mjs';
/** Paste verified plain text into a footnote or endnote cursor.
 * Unsupported selections and rich content are blocked before mutation. */
const object=v=>typeof v==='string'?JSON.parse(v):v;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function info(doc,c){const i=object(doc.getFootnoteInfo(c.sectionIdx,c.paraIdx,c.controlIdx));if(!i?.ok||!Number.isSafeInteger(i.paraCount)||!Array.isArray(i.texts)||i.texts.length!==i.paraCount||i.texts.some(t=>typeof t!=='string'))throw Error('각주 내용을 확인할 수 없습니다.');return i}
export function pasteNoteText(handler,plain,html,rtf,items){
 const cursor=handler.cursor;
 const rich=!!html||!!rtf||Array.from(items||[]).some(x=>x.kind==='file');
 if(!plain){globalThis.alert?.(rich?'각주·미주에는 현재 글자만 붙여넣을 수 있습니다.':'붙여넣을 글자가 없습니다.');return false}
 if(plain.includes('\0')){globalThis.alert?.('붙여넣을 글자를 확인할 수 없습니다.');return false}
 if(/[\r\n]/.test(plain)||cursor.getFootnoteSelectionOrdered?.()){
  try{const ok=pasteNoteExtended(handler,plain,verifyNoteStructure);if(!ok){globalThis.alert?.('현재 편집 상태에서는 붙여넣을 수 없습니다.');return false}cursor.clearSelection?.();if(rich)globalThis.alert?.('각주·미주에는 서식과 그림을 제외한 글자만 붙여넣었습니다.');return true}
  catch(error){globalThis.alert?.(error?.code==='NOTE_PROOF_TOO_COMPLEX'?error.message:'각주·미주의 내용이나 범위를 안전하게 확인하지 못해 붙여넣지 않았습니다.');return false}
 }
 const context={mode:'footnote',sectionIdx:cursor.fnSectionIdx,paraIdx:cursor.fnParaIdx,controlIdx:cursor.fnControlIdx,footnoteIndex:cursor.fnFootnoteIndex,pageNum:cursor.fnPageNum,innerParaIdx:cursor.fnInnerParaIdx,charOffset:cursor.fnCharOffset};
 if(![context.sectionIdx,context.paraIdx,context.controlIdx,context.innerParaIdx,context.charOffset].every(x=>Number.isSafeInteger(x)&&x>=0)){globalThis.alert?.('각주 위치를 확인할 수 없습니다.');return false}
 let doc,before,text;try{doc=handler.wasm.borrowDocumentHandle();if(!doc)throw Error('document unavailable');const starts=object(doc.getSectionStarts()),controls=object(doc.getControls());if(!Array.isArray(starts)||!Number.isSafeInteger(starts[context.sectionIdx])||starts[context.sectionIdx]<0||!Array.isArray(controls))throw Error('section position unavailable');const globalPara=starts[context.sectionIdx]+context.paraIdx;if(!Number.isSafeInteger(globalPara))throw Error('invalid global paragraph');const notes=controls.filter(c=>c.list===0&&c.para===globalPara&&c.controlIndex===context.controlIdx&&['fn','en'].includes(c.ctrlId));if(notes.length!==1)throw Error('note is not in the document body');before=info(doc,context);if(context.innerParaIdx>=before.paraCount)throw Error('invalid paragraph');text=Array.from(before.texts[context.innerParaIdx]);}catch{globalThis.alert?.('각주·미주의 위치를 확인할 수 없어 붙여넣지 않았습니다.');return false}
 if(context.charOffset>text.length){globalThis.alert?.('각주 위치를 확인할 수 없습니다.');return false}
 let proof;try{proof=captureNoteStructure({doc,context,before,selection:null,allowRuby:true});if(!proof){globalThis.alert?.('각주·미주에 개체나 필드가 있어 안전하게 붙여넣을 수 없습니다.');return false}}catch(error){globalThis.alert?.(error?.code==='NOTE_PROOF_TOO_COMPLEX'?error.message:'각주·미주의 내용을 안전하게 확인하지 못해 붙여넣지 않았습니다.');return false}
 let bodyBefore;try{bodyBefore=doc.getTextFileUnicode();if(typeof bodyBefore!=='string')throw Error('본문을 확인할 수 없습니다.')}catch{globalThis.alert?.('본문을 확인할 수 없어 붙여넣지 않았습니다.');return false}
 const expected=[...before.texts],inserted=Array.from(plain);expected[context.innerParaIdx]=[...text.slice(0,context.charOffset),...inserted,...text.slice(context.charOffset)].join('');
 const after={...context,charOffset:context.charOffset+inserted.length};
 let applied=false;handler.executeOperation({kind:'snapshot',operationType:'pastePlainTextInFootnote',editContext:context,editContextAfter:after,operation:bridge=>{
  if(bridge.borrowDocumentHandle()!==doc)throw Error('문서가 바뀌어 붙여넣기를 취소했습니다.');const old=info(doc,context);if(!same(old.texts,before.texts))throw Error('각주 내용이 바뀌어 붙여넣기를 취소했습니다.');
  const result=object(bridge.insertTextInFootnote(context.sectionIdx,context.paraIdx,context.controlIdx,context.innerParaIdx,context.charOffset,plain));if(!result?.ok)throw Error('각주에 글자를 넣지 못했습니다.');
  const actual=info(doc,context);if(doc.getTextFileUnicode()!==bodyBefore)throw Error('본문이 변경되어 작업을 취소했습니다.');if(actual.paraCount!==before.paraCount||!same(actual.texts,expected))throw Error('각주에 붙여넣은 글자를 확인할 수 없습니다.');const afterProof=captureNoteStructure({doc,context:{...context,charOffset:after.charOffset},before:actual,selection:null,allowRuby:true});if(!verifySingleNoteInsertion(proof,afterProof,context.innerParaIdx,context.charOffset,plain))throw Error('각주의 서식이나 개체를 확인할 수 없습니다.');applied=true;return {...cursor.getPosition()};
 }});if(!applied){globalThis.alert?.('현재 편집 상태에서는 붙여넣을 수 없습니다.');return false}if(rich)globalThis.alert?.('각주·미주에는 서식과 그림을 제외한 글자만 붙여넣었습니다.');return true;
}

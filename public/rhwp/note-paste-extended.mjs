import {captureNoteStructure,verifyNoteStructure,verifyExtendedNoteChange} from './note-proof.mjs';
import {captureNoteSelection} from './note-selection.mjs';
// Research prototype only. Never enable until an independent structural verifier
// proves that offsets and inline objects are safe for the selected note.
const obj=x=>typeof x==='string'?JSON.parse(x):x;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function pasteNoteExtended(handler,plain,verifySafe){
 const c=handler.cursor,context={mode:'footnote',sectionIdx:c.fnSectionIdx,paraIdx:c.fnParaIdx,controlIdx:c.fnControlIdx,footnoteIndex:c.fnFootnoteIndex,pageNum:c.fnPageNum,innerParaIdx:c.fnInnerParaIdx,charOffset:c.fnCharOffset};
 if(![context.sectionIdx,context.paraIdx,context.controlIdx,context.innerParaIdx,context.charOffset].every(integer)||typeof plain!=='string'||!plain||plain.includes('\0'))throw Error('Invalid paste or note position');
 const d=handler.wasm.borrowDocumentHandle(),bodyBefore=d?.getTextFileUnicode(),before=obj(d.getFootnoteInfo(context.sectionIdx,context.paraIdx,context.controlIdx));if(typeof bodyBefore!=='string')throw Error('본문을 확인할 수 없습니다.');
 if(!before?.ok||!Array.isArray(before.texts)||before.texts.length!==before.paraCount||before.texts.some(x=>typeof x!=='string'))throw Error('Note cannot be verified');
 const selection=c.getFootnoteSelectionOrdered?.(),a=selection?.start??{fnParaIdx:context.innerParaIdx,charOffset:context.charOffset},b=selection?.end??a;
 if(![a.fnParaIdx,a.charOffset,b.fnParaIdx,b.charOffset].every(integer)||a.fnParaIdx>=before.paraCount||b.fnParaIdx>=before.paraCount||a.fnParaIdx>b.fnParaIdx||a.fnParaIdx===b.fnParaIdx&&a.charOffset>b.charOffset||a.charOffset>Array.from(before.texts[a.fnParaIdx]).length||b.charOffset>Array.from(before.texts[b.fnParaIdx]).length)throw Error('Invalid selection');
 // Current engine exposes no API proving positions of every nested control.
 if(typeof verifySafe!=='function')throw Error('Cannot prove structural safety');const proof=captureNoteStructure({doc:d,context,before,selection});if(!proof||(verifySafe!==verifyNoteStructure&&verifySafe({doc:d,context,before,selection,plain})!==true))throw Error('Cannot prove structural safety');
 const selectionBefore=captureNoteSelection(c,context,selection,before.texts);
 const lines=plain.replace(/\r\n?/g,'\n').split('\n'),prefix=Array.from(before.texts[a.fnParaIdx]).slice(0,a.charOffset).join(''),suffix=Array.from(before.texts[b.fnParaIdx]).slice(b.charOffset).join('');
 const next=[...before.texts.slice(0,a.fnParaIdx),...lines.map((s,i)=>(i===0?prefix:'')+s+(i===lines.length-1?suffix:'')),...before.texts.slice(b.fnParaIdx+1)];
 const after={...context,innerParaIdx:a.fnParaIdx+lines.length-1,charOffset:(lines.length===1?a.charOffset:0)+Array.from(lines.at(-1)).length};
 const args=[context.sectionIdx,context.paraIdx,context.controlIdx];let applied=false;
 handler.executeOperation({kind:'snapshot',operationType:'pastePlainTextInFootnote',editContext:context,editContextAfter:after,selectionBefore,operation:bridge=>{
  if(bridge.borrowDocumentHandle()!==d||!equal(obj(d.getFootnoteInfo(...args)).texts,before.texts))throw Error('Document changed');
  const call=(method,...parameters)=>{const r=obj(bridge[method](...args,...parameters));if(!r?.ok)throw Error('Note edit failed: '+method)};
  if(selection){for(let p=b.fnParaIdx;p>=a.fnParaIdx;p--){let from=p===a.fnParaIdx?a.charOffset:0,to=p===b.fnParaIdx?b.charOffset:Array.from(before.texts[p]).length;if(to>from)call('deleteTextInFootnote',p,from,to-from)}for(let p=a.fnParaIdx;p<b.fnParaIdx;p++)call('mergeParagraphInFootnote',a.fnParaIdx+1)}
  for(let i=0;i<lines.length;i++){let p=a.fnParaIdx+i,off=i===0?a.charOffset:0;if(lines[i])call('insertTextInFootnote',p,off,lines[i]);if(i<lines.length-1)call('splitParagraphInFootnote',p,off+Array.from(lines[i]).length)}
  const actual=obj(d.getFootnoteInfo(...args));if(d.getTextFileUnicode()!==bodyBefore)throw Error('본문이 변경되어 작업을 취소했습니다.');if(!equal(actual.texts,next))throw Error('Result not verified');const afterProof=captureNoteStructure({doc:d,context:after,before:actual,selection:null});if(!verifyExtendedNoteChange(proof,afterProof,a,b,lines))throw Error('각주의 서식이나 다른 각주를 확인할 수 없습니다.');applied=true;return {...c.getPosition()};
 }});return applied;
}

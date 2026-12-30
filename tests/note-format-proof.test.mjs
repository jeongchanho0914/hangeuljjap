import {DOMParser as TestDOMParser} from './proof-shim.mjs';
globalThis.DOMParser=TestDOMParser;
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';import {captureNoteSelection,restoreNoteSelection} from '../public/rhwp/note-selection.mjs';import {formatNoteSelection} from '../public/rhwp/note-char-format.mjs';
const root=new URL('../public/rhwp/',import.meta.url),bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');let a=bundle.indexOf('Mm=class{cursorBefore;'),b=bundle.indexOf(';function Fm(',a),c=bundle.indexOf('restoreSelectionAfterUndo(e){'),e=bundle.indexOf('restoreSelectionAfterRedo(e){',c);assert(a>=0&&b>a&&c>=0&&e>c);const ctx=vm.createContext({__rhwpRestoreNoteSelection:restoreNoteSelection});vm.runInContext('var '+bundle.slice(a,b)+';function restore(e){'+bundle.slice(c+'restoreSelectionAfterUndo(e){'.length,e-1)+'}',ctx);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root)))))});
function setup(anchor,focus,kind='footnote'){const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'BODY');const f=JSON.parse(doc[kind==='footnote'?'insertFootnote':'insertEndnote'](0,0,4));doc.insertTextInFootnote(0,0,f.controlIdx,0,0,'A😀BCD');let selected={...anchor},pos={...focus};const cursor={fnSectionIdx:0,fnParaIdx:0,fnControlIdx:f.controlIdx,fnFootnoteIndex:0,fnPageNum:0,isInFootnote:()=>true,get fnInnerParaIdx(){return pos.fnParaIdx},get fnCharOffset(){return pos.charOffset},getPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0}),getFootnoteSelection:()=>selected?{anchor:{...selected},focus:{...pos},pageNum:0,footnoteIndex:0}:null,getFootnoteSelectionOrdered(){if(!selected)return null;let cmp=selected.fnParaIdx-pos.fnParaIdx||selected.charOffset-pos.charOffset;return{start:{...(cmp<=0?selected:pos)},end:{...(cmp<=0?pos:selected)},pageNum:0,footnoteIndex:0}},recoveryCheckpoint(){const oldSelection=selected&&{...selected},oldPos={...pos};return {restore(){selected=oldSelection;pos=oldPos}}},clearSelection(){selected=null},setFnCursorPosition(p,i){pos={fnParaIdx:p,charOffset:i}},setFnAnchor(){selected||={...pos}}};const bridge={borrowDocumentHandle:()=>doc,insertTextInFootnote:(...a)=>JSON.parse(doc.insertTextInFootnote(...a)),deleteTextInFootnote:(...a)=>JSON.parse(doc.deleteTextInFootnote(...a)),splitParagraphInFootnote:(...a)=>JSON.parse(doc.splitParagraphInFootnote(...a)),mergeParagraphInFootnote:(...a)=>JSON.parse(doc.mergeParagraphInFootnote(...a)),saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:i=>doc.restoreSnapshot(i),discardSnapshot:i=>doc.discardSnapshot(i)};let cmd;const h={cursor,wasm:bridge,executeOperation(o){const p=cursor.getPosition();cmd=new ctx.Pm(o.operationType,p,p,o.operation,o.editContext,o.editContextAfter,o.selectionBefore,null);cmd.execute(bridge);let d=cmd.editContext();cursor.setFnCursorPosition(d.innerParaIdx,d.charOffset)}};return {doc,cursor,bridge,h,get cmd(){return cmd},dispose(){cmd?.discard(bridge);doc.free()}}}

for(const kind of ['footnote','endnote'])test(`${kind} actual snapshot command applies and undoes selected format`,()=>{
const a={fnParaIdx:0,charOffset:3},b={fnParaIdx:0,charOffset:1};const x=setup(a,b,kind);try{const before=x.doc.exportHwp(),get=i=>JSON.parse(x.doc.getCharPropertiesInFootnote(0,0,x.cursor.fnControlIdx,0,i));assert(formatNoteSelection(x.h,{bold:true,fontSize:2300}));assert.equal(get(0).bold,false);assert.equal(get(1).bold,true);assert.equal(get(3).bold,false);x.cmd.undo(x.bridge);assert.deepEqual(x.doc.exportHwp(),before);const state=x.cmd.editContext();x.cursor.setFnCursorPosition(state.innerParaIdx,state.charOffset);ctx.restore.call(x.h,x.cmd);assert.deepEqual(x.cursor.getFootnoteSelection().anchor,a);assert.deepEqual(x.cursor.getFootnoteSelection().focus,b);x.cmd.execute(x.bridge);assert.equal(get(1).bold,true)}finally{x.dispose()}});
test('failed second paragraph format restores entire document',()=>{
 const x=setup({fnParaIdx:0,charOffset:1},{fnParaIdx:1,charOffset:1});try{
  JSON.parse(x.doc.splitParagraphInFootnote(0,0,x.cursor.fnControlIdx,0,3));
  const before=x.doc.exportHwp();let count=0;const original=x.doc.applyCharFormatInFootnote.bind(x.doc);
  x.doc.applyCharFormatInFootnote=(...a)=>++count===2?'{"ok":false}':original(...a);
  assert.throws(()=>formatNoteSelection(x.h,{bold:true}));assert.equal(count,2);assert.deepEqual(x.doc.exportHwp(),before);
 }finally{x.dispose()}
});

test('real editor character format handler calls note operation and note properties',()=>{
 const changed=readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');
 return changed.then(bundle=>{const x=setup({fnParaIdx:0,charOffset:1},{fnParaIdx:0,charOffset:3});try{
 const a=bundle.indexOf('applyCharFormat(e){'),b=bundle.indexOf('applyCharFormatInHeaderFooterSelection(e){',a),c=bundle.indexOf('getCharPropertiesAtCursor(){'),d=bundle.indexOf('applyParaFormat(e){',c);
 assert(a>=0&&b>a&&c>=0&&d>c);let notice='';const scope=vm.createContext({__rhwpFormatNoteSelection:formatNoteSelection,alert:s=>notice=s});vm.runInContext('var Handler=class{'+bundle.slice(a,b)+bundle.slice(c,d)+'}',scope);
 const h=new scope.Handler();h.cursor=x.cursor;h.cursor.isInHeaderFooter=()=>false;h.wasm=x.bridge;h.executeOperation=x.h.executeOperation;h.applyCharFormat({bold:true});assert.equal(notice,'');assert.equal(JSON.parse(x.doc.getCharPropertiesInFootnote(0,0,x.cursor.fnControlIdx,0,1)).bold,true);assert.equal(h.getCharPropertiesAtCursor().bold,true);
 }finally{x.dispose()}})
});

test('unsafe actual ruby in note is refused without changes',()=>{
 const x=setup({fnParaIdx:0,charOffset:0},{fnParaIdx:0,charOffset:2});try{const ruby=JSON.parse(x.doc.insertRubyInFootnote(0,0,x.cursor.fnControlIdx,0,1,JSON.stringify({mainText:'A',rubyText:'a'})));assert(ruby.ok);const before=x.doc.exportHwp();assert.throws(()=>formatNoteSelection(x.h,{bold:true}),/안전하게/);assert.deepEqual(x.doc.exportHwp(),before)}finally{x.dispose()}
});

test('Korean and emoji across note paragraphs preserve surrounding glyphs and undo',()=>{
 const x=setup({fnParaIdx:0,charOffset:1},{fnParaIdx:1,charOffset:2});try{x.doc.insertTextInFootnote(0,0,x.cursor.fnControlIdx,0,0,'한글');x.doc.splitParagraphInFootnote(0,0,x.cursor.fnControlIdx,0,3);const before=x.doc.exportHwp();assert(formatNoteSelection(x.h,{bold:true}));const get=(p,c)=>JSON.parse(x.doc.getCharPropertiesInFootnote(0,0,x.cursor.fnControlIdx,p,c)).bold;assert.equal(get(0,0),false);assert.equal(get(0,1),true);assert.equal(get(1,0),true);assert.equal(get(1,2),false);x.cmd.undo(x.bridge);assert.deepEqual(x.doc.exportHwp(),before)}finally{x.dispose()}
});

test('unexpected body styling is detected and rolled back',()=>{
 const x=setup({fnParaIdx:0,charOffset:1},{fnParaIdx:0,charOffset:3});try{const before=x.doc.exportHwp(),original=x.doc.applyCharFormatInFootnote.bind(x.doc);x.doc.applyCharFormatInFootnote=(...a)=>{const result=original(...a);x.doc.applyCharFormat(0,0,0,1,JSON.stringify({bold:true}));return result};assert.throws(()=>formatNoteSelection(x.h,{fontSize:2200}),/취소/);assert.deepEqual(x.doc.exportHwp(),before)}finally{x.dispose()}
});

const JSZip=(await import('/home/chanho/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/jszip/lib/index.js')).default;
for(const kind of ['hyperlink','field','image'])test(`actual imported note ${kind} is rejected without mutation`,async()=>{
 const x=setup({fnParaIdx:0,charOffset:0},{fnParaIdx:0,charOffset:1}),source=engine.HwpDocument.createEmpty();source.createBlankDocument();source.insertText(0,0,0,'BODY');let imported;
 try{
  if(kind==='hyperlink')source.insertHyperlinkEx(JSON.stringify({target:{section:0,para:0,cellPath:[]},start:0,end:2,uri:'https://example.com/'}));
  if(kind==='field'){const f=JSON.parse(source.insertClickHereField(0,0,0,'hint','','field',true));source.setFieldValue(f.fieldId,'XY')}
  if(kind==='image'){const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lYQAAAAASUVORK5CYII=','base64');assert(JSON.parse(source.insertPicture(0,0,0,'[]',png,7200,7200,1,1,'png','')).ok)}
  let input=kind==='image'?source:x.doc;const zip=await JSZip.loadAsync(input.exportHwpx()),name='Contents/section0.xml';let xml=await zip.file(name).async('string');
  if(kind==='image'){
   const note=JSON.parse(source.insertFootnote(0,0,source.getParagraphLength(0,0))),p=JSON.parse(source.insertTextInFootnote(0,0,note.controlIdx,0,0,'ABCDE'));assert(p.ok);
   const zz=await JSZip.loadAsync(source.exportHwpx());xml=await zz.file(name).async('string');const pic=xml.match(/<hp:pic\b[\s\S]*?<\/hp:pic>/)?.[0];assert(pic);const start=xml.indexOf('<hp:footNote number='),i=xml.indexOf('<hp:t>',start);assert(i>start);zz.file(name,xml.slice(0,i)+pic+xml.slice(i));imported=new engine.HwpDocument(await zz.generateAsync({type:'uint8array',compression:'DEFLATE'}));
  }else{
   const sx=await (await JSZip.loadAsync(source.exportHwpx())).file(name).async('string'),begin=sx.match(/<hp:ctrl><hp:fieldBegin[\s\S]*?<\/hp:fieldBegin><\/hp:ctrl>/)?.[0],end=sx.match(/<hp:ctrl><hp:fieldEnd[^>]*\/><\/hp:ctrl>/)?.[0];assert(begin&&end);const start=xml.indexOf('<hp:footNote number='),i=xml.indexOf('<hp:t>',start),j=xml.indexOf('</hp:t>',i)+7;assert(i>start&&j>i);zip.file(name,xml.slice(0,i)+begin+xml.slice(i,j)+end+xml.slice(j));imported=new engine.HwpDocument(await zip.generateAsync({type:'uint8array',compression:'DEFLATE'}));
  }
  const id=JSON.parse(imported.getControls()).find(c=>c.ctrlId==='fn').controlIndex;x.cursor.fnControlIdx=id;const handler={...x.h,wasm:{...x.bridge,borrowDocumentHandle:()=>imported}},before=imported.exportHwp();assert.throws(()=>formatNoteSelection(handler,{bold:true}),/안전하게/);assert.deepEqual(imported.exportHwp(),before);
 }finally{imported?.free();source.free();x.dispose()}
});

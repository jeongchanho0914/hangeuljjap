import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {listMemos,insertMemo,editMemo,deleteMemo,memoRange} from '../public/rhwp/memo-service.mjs';
const base=new URL('../public/rhwp/',import.meta.url);const src=await readFile(new URL('rhwp.js',base));const engine=await import('data:text/javascript;base64,'+src.toString('base64'));const wasm=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base)))));await engine.default({module_or_path:wasm});
const blank=()=>{const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'가😀나다라마바사');return d};
const pos=(charOffset)=>({sectionIndex:0,paragraphIndex:0,charOffset});
const snapshot=doc=>({text:JSON.parse(doc.getTextFileUnicode()),memos:listMemos(doc)});
function roundtrip(doc){const before=snapshot(doc);for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(doc[`export${type}`]());try{assert.deepEqual(snapshot(copy),before)}finally{copy.free()}}}
test('body notes with Unicode preserve document and survive both save formats',()=>{const d=blank();try{let result=insertMemo(d,{start:pos(1),end:pos(2)},{author:'찬호',text:'메모\n둘째 줄'});assert.equal(result.ok,true);let m=listMemos(d);assert.equal(m.length,1);assert.equal(m[0].startCharIdx,1);assert.equal(m[0].endCharIdx,2);assert.equal(m[0].text,'메모\n둘째 줄');assert.equal(JSON.parse(d.getTextFileUnicode()),'가😀나다라마바사');roundtrip(d)}finally{d.free()}});
test('insert, edit and deletion are undoable and redoable with existing snapshot history',()=>{const d=blank();try{
 const first=insertMemo(d,{start:pos(0),end:pos(1)},{author:'기존',text:'기존 메모'});const before=snapshot(d),pre=d.saveSnapshot();
 const next=insertMemo(d,{start:pos(2),end:pos(4)},{author:'작성자',text:'두 번째'}),inserted=snapshot(d),post=d.saveSnapshot();
 d.restoreSnapshot(pre);assert.deepEqual(snapshot(d),before);d.restoreSnapshot(post);assert.deepEqual(snapshot(d),inserted);
 const beforeEdit=d.saveSnapshot();editMemo(d,next.id,'고친 메모');const edited=snapshot(d),afterEdit=d.saveSnapshot();assert.equal(edited.memos.find(m=>m.id===next.id).text,'고친 메모');
 d.restoreSnapshot(beforeEdit);assert.deepEqual(snapshot(d),inserted);d.restoreSnapshot(afterEdit);assert.deepEqual(snapshot(d),edited);
 const beforeDelete=d.saveSnapshot();deleteMemo(d,next.id);const deleted=snapshot(d),afterDelete=d.saveSnapshot();assert.deepEqual(deleted.memos,[edited.memos.find(m=>m.id===first.id)]);
 d.restoreSnapshot(beforeDelete);assert.deepEqual(snapshot(d),edited);d.restoreSnapshot(afterDelete);assert.deepEqual(snapshot(d),deleted);roundtrip(d)
 }finally{d.free()}});
test('table-cell notes survive HWP/HWPX and keep selected text intact',()=>{const d=blank();try{
 const {paraIdx:p,controlIdx:c}=JSON.parse(d.createTable(0,0,0,1,1));d.insertTextInCell(0,p,c,0,0,0,'표 안 메모😀');
 const pos=charOffset=>({sectionIndex:0,parentParaIndex:p,controlIndex:c,cellIndex:0,cellParaIndex:0,charOffset});
 insertMemo(d,{start:pos(1),end:pos(4)},{author:'학생',text:'셀 메모'});const m=listMemos(d)[0];assert.equal(m.place,'tableCell');assert.equal(m.text,'셀 메모');roundtrip(d)
 }finally{d.free()}});
test('invalid or unsupported selections and invalid content do not mutate the document',()=>{const d=blank();try{const before=snapshot(d);
 for(const sel of [{start:pos(1),end:{...pos(2),sectionIndex:1}},{start:pos(1),end:{...pos(2),paragraphIndex:1}},{start:pos(9),end:pos(10)},{start:pos(2),end:pos(1)},{start:{...pos(0),parentParaIndex:0,cellPath:[{controlIndex:0,cellIndex:0,cellParaIndex:0},{controlIndex:0,cellIndex:0,cellParaIndex:0}]}}])assert.throws(()=>insertMemo(d,sel,{text:'x'}));
 assert.throws(()=>insertMemo(d,{start:pos(0)},{text:'  '}));assert.throws(()=>editMemo(d,999,'x'));assert.throws(()=>deleteMemo(d,999));assert.deepEqual(snapshot(d),before)
 }finally{d.free()}});
test('notes in an existing HWP survive real HWP/HWPX save and snapshot undo',{skip:!process.env.HWP_TEST_FIXTURE},async()=>{const d=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));try{
 const before=snapshot(d),pre=d.saveSnapshot(),position=charOffset=>({sectionIndex:0,paragraphIndex:2,charOffset});
 insertMemo(d,{start:position(0),end:position(3)},{author:'찬호',text:'기존 문서 메모'});const changed=snapshot(d),post=d.saveSnapshot();assert.equal(changed.memos.length,before.memos.length+1);roundtrip(d);
 d.restoreSnapshot(pre);assert.deepEqual(snapshot(d),before);d.restoreSnapshot(post);assert.deepEqual(snapshot(d),changed);
 }finally{d.free()}});

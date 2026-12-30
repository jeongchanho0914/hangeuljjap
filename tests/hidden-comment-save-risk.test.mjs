import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import JSZip from '/home/chanho/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/jszip/lib/index.js';
import {DOMParser} from './proof-shim.mjs';
import {inspectOriginalHwpx} from '../public/rhwp/style-risk-core.mjs';
import {captureStyleRisk,getStyleRisk,markNewCharacterStyleRisk,assertProgrammaticExportSafe} from '../public/rhwp/style-risk-state.mjs';
import {guardedStyleSave} from '../public/rhwp/style-risk-save.mjs';

globalThis.DOMParser=DOMParser;
const fixture=n=>readFile(new URL(`./fixtures/${n}.hwpx`,import.meta.url));
const inspect=b=>inspectOriginalHwpx(b,{Parser:DOMParser});
const fake=()=>({documentGeneration:1,getSourceFormat:()=> 'hwpx'});
const source=()=>({name:'원본.hwpx'});
function handle(same,name='원본.hwpx') {const out={name,writes:0,async isSameEntry(){return same},async createWritable(){return {write:async()=>{out.writes++},close:async()=>{},abort:async()=>{}}}};return out}
function windowWith(answers,target){const messages=[];return {messages,confirm(m){messages.push(m);return answers.shift()??false},alert(m){messages.push(m)},...(target?{async showSaveFilePicker(){return target}}:{})}}

test('two documents with different hidden comment locations are both identified',async()=>{
 for(const n of ['hidden-risk-a','hidden-risk-b'])assert.deepEqual(inspect(await fixture(n)),{risk:'present',reasons:['hiddenComment']});
 assert.equal(inspect(await fixture('hidden-risk-plain')).risk,'none');
});
test('hidden comments are detected in body, table, header, footnote, multiple paragraphs and unusual namespace',async()=>{
 for(const n of ['body','cell','header','footnote','multi','comment-other-namespace'])assert.ok(inspect(await fixture('hidden-risk-'+n)).reasons?.includes('hiddenComment'),n);
});
test('empty, attribute-bearing and end-of-paragraph comments remain guarded',async()=>{
 const sample=await JSZip.loadAsync(await fixture('hidden-risk-a')),xml=await sample.file('Contents/section0.xml').async('string'),match=xml.match(/<hp:ctrl><hp:hiddenComment>[\s\S]*?<\/hp:hiddenComment><\/hp:ctrl>/);assert.ok(match);
 for(const comment of ['<hp:ctrl><hp:hiddenComment/></hp:ctrl>',match[0],match[0].replace('<hp:hiddenComment>','<hp:hiddenComment id="keep">')]){
  const z=await JSZip.loadAsync(await fixture('hidden-risk-plain')),entry=z.file('Contents/section0.xml'),s=await entry.async('string');z.file('Contents/section0.xml',s.replace('<hp:t>ABC</hp:t>',`<hp:t>ABC</hp:t>${comment}`));assert.ok(inspect(await z.generateAsync({type:'uint8array'})).reasons?.includes('hiddenComment'));
 }
});
test('style reference and hidden comment in the same original keep both warnings',async()=>{
 const z=await JSZip.loadAsync(await fixture('hidden-risk-a')),p='Contents/section0.xml',s=await z.file(p).async('string');z.file(p,s.replace('<hp:t>A</hp:t>','<hp:t charStyleIDRef="12">A</hp:t>'));assert.deepEqual(inspect(await z.generateAsync({type:'uint8array'})),{risk:'present',reasons:['characterStyle','hiddenComment']});
});
test('known risk and unrecognized XML retain both the specific and uncertainty warnings',async()=>{
 const z=await JSZip.loadAsync(await fixture('hidden-risk-a'));z.file('Contents/unrecognized.xml','<x/>');const bytes=await z.generateAsync({type:'uint8array'}),r=inspect(bytes);assert.equal(r.risk,'present');assert.deepEqual(r.reasons,['hiddenComment','unknown']);const w=fake();captureStyleRisk(w,bytes,null);const ui=windowWith([false]);await guardedStyleSave(w,{},'문서.hwpx','hwpx',[],'.hwpx',ui);assert.match(ui.messages[0],/숨은 설명/);assert.match(ui.messages[0],/다른 내용이나 서식/);
});
test('the tag name in recognized non-section metadata does not produce a false comment warning',async()=>{
 const z=await JSZip.loadAsync(await fixture('hidden-risk-plain'));z.file('settings.xml','<settings><hiddenComment>metadata</hiddenComment></settings>');const r=inspect(await z.generateAsync({type:'uint8array'}));assert.equal(r.risk,'none');
});
test('confirmed engine corruption is detected before export and original is never written',async()=>{
 const bytes=await fixture('hidden-risk-a'),root=new URL('../public/rhwp/',import.meta.url),js=await readFile(new URL('rhwp.js',root));
 const engine=await import('data:text/javascript;base64,'+js.toString('base64'));
 const raw=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,root)))));
 await engine.default({module_or_path:raw});const d=new engine.HwpDocument(bytes);
 try{const before=await JSZip.loadAsync(bytes),after=await JSZip.loadAsync(d.exportHwpx()),x=await before.file('Contents/section0.xml').async('string'),y=await after.file('Contents/section0.xml').async('string');assert.match(x,/<hp:t>A<\/hp:t><hp:ctrl><hp:hiddenComment>/);assert.match(y,/<hp:t>ABC<\/hp:t><hp:ctrl><hp:hiddenComment>/);
 const w=fake(),original=source(),t=handle(true),ui=windowWith([true],t);assert.equal(captureStyleRisk(w,bytes,original),'present');assert.throws(()=>assertProgrammaticExportSafe(w),/손실/);assert.equal(await guardedStyleSave(w,d.exportHwpx(),original.name,'hwpx',[],'.hwpx',ui),'cancelled');assert.equal(t.writes,0);assert.match(ui.messages[0],/숨은 설명/);assert.match(ui.messages.at(-1),/원본/)
 }finally{d.free()}
});
test('copy for HWP or HWPX requires explicit acknowledgment and leaves original handle intact',async()=>{
 for(const ext of ['.hwp','.hwpx']){const w=fake(),original=source();captureStyleRisk(w,await fixture('hidden-risk-b'),original);const t=handle(false,'새파일'+ext),ui=windowWith([true],t),res=await guardedStyleSave(w,new Blob(['copy']),original.name,ext.slice(1),[],ext,ui);assert.equal(res.method,'save-picker');assert.equal(t.writes,1);assert.match(ui.messages[0],/숨은 설명/);assert.equal(getStyleRisk(w).originalHandle,original)}
});
test('fallback uses a new descriptive copy name and warns about overwrite uncertainty',async()=>{const w=fake();captureStyleRisk(w,await fixture('hidden-risk-a'),null);const ui=windowWith([true,true]);const res=await guardedStyleSave(w,{},'원본.hwpx','hwpx',[],'.hwpx',ui);assert.equal(res.fileName,'원본-내용-확인-사본.hwpx');assert.match(ui.messages[1],/덮어쓸/)});
test('adding style risk preserves both warnings, including unknown source uncertainty',async()=>{const w=fake();captureStyleRisk(w,await fixture('hidden-risk-a'),null);markNewCharacterStyleRisk(w);let ui=windowWith([false]);assert.equal(await guardedStyleSave(w,{},'원본.hwpx','hwpx',[],'.hwpx',ui),'cancelled');assert.match(ui.messages[0],/스타일 연결/);assert.match(ui.messages[0],/숨은 설명/);const q=fake();captureStyleRisk(q,new Uint8Array([1,2]),null);markNewCharacterStyleRisk(q);ui=windowWith([false]);await guardedStyleSave(q,{},'원본.hwpx','hwpx',[],'.hwpx',ui);assert.match(ui.messages[0],/다른 내용이나 서식/)});
test('XML text, URL, XML comment and CDATA containing the tag name do not trigger warning',async()=>{const z=await JSZip.loadAsync(await fixture('hidden-risk-plain')),entry=z.file('Contents/section0.xml'),s=await entry.async('string');z.file('Contents/section0.xml',s.replace('ABC',`hiddenComment https://example.com/hiddenComment &lt;hiddenComment&gt;`));assert.equal(inspect(await z.generateAsync({type:'uint8array'})).risk,'none');z.file('Contents/section0.xml',s.replace('ABC',`ABC<!-- <hp:hiddenComment/> -->`));assert.equal(inspect(await z.generateAsync({type:'uint8array'})).risk,'none');z.file('Contents/section0.xml',s.replace('ABC',`<![CDATA[<hp:hiddenComment/>]]>`));assert.equal(inspect(await z.generateAsync({type:'uint8array'})).risk,'none')});
test('malformed XML or damaged ZIP produces unknown, not safe',async()=>{const bytes=await fixture('hidden-risk-a'),damaged=Uint8Array.from(bytes);damaged[0]^=1;assert.notEqual(inspect(damaged).risk,'none');const z=await JSZip.loadAsync(bytes);z.file('Contents/section0.xml',"<hp:sec a=''><hp:q></hp:sec>");assert.equal(inspect(await z.generateAsync({type:'uint8array'})).risk,'unknown')});

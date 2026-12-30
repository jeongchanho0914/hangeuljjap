import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {beginAsyncPaste} from '../public/rhwp/clipboard-fence.mjs';

const root=new URL('../public/rhwp/',import.meta.url);
const source=await readFile(new URL('rhwp.js',root));
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(name=>readFile(new URL('assets/'+name,root))))) });
const fixture=await readFile(new URL('fixtures/clipboard-hml/formatting_table.hml',import.meta.url));
function handlerFor(doc,visibleFormat){
 const listeners=new Map();
 const bus={on(type,fn){const entries=listeners.get(type)||new Set();entries.add(fn);listeners.set(type,entries);return ()=>entries.delete(fn)}};
 return {active:true,editMode:'normal',eventBus:bus,wasm:{borrowDocumentHandle:()=>doc,documentGeneration:1,getSourceFormat:()=>visibleFormat},cursor:{recoveryCheckpoint:()=>({unchanged:()=>true})},isFormMode:()=>false};
}
test('savable HML allows async clipboard and detects a same-document edit without events',async()=>{
 const doc=new engine.HwpDocument(fixture);try{
  assert.equal(doc.getSourceFormat(),'hml');assert.equal(JSON.parse(doc.getHmlSaveState()).hmlSavable,true);
  const fence=beginAsyncPaste(handlerFor(doc,'hml'));await new Promise(resolve=>setTimeout(resolve,1200));assert.doesNotThrow(()=>fence.verify());
  doc.insertText(0,0,0,'HML_CLIPBOARD_TEST');assert.throws(()=>fence.verify(),/문서가 변경/);fence.close();
 }finally{doc.free()}
});
test('HML with blockers fails closed before trying to export',()=>{
 let called=false;const doc={getSourceFormat:()=> 'hml',getHmlSaveState:()=>JSON.stringify({sourceFormat:'hml',hmlSavable:false,blockers:[{code:'unsupported'}]}),exportHml(){called=true}};
 assert.throws(()=>beginAsyncPaste(handlerFor(doc,'hml')),/안전하게 확인/);assert.equal(called,false);
});
test('PDF model with reported HWPX loss is not compared as if it were complete',()=>{
 let freed=false;const doc={getSourceFormat:()=> 'pdf',exportHwpxWithReport:()=>({contentLoss:()=>JSON.stringify({count:1}),takeBytes:()=>new Uint8Array([1]),free(){freed=true}})};
 assert.throws(()=>beginAsyncPaste(handlerFor(doc,'pdf')),/안전하게 확인/);assert.equal(freed,true);
});
test('PDF editor reopen uses loss-checked HWPX to detect same-document changes',async()=>{
 const pdf=Buffer.from('JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA2MTIgNzkyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSA0IDAgUiA+PiA+PiAvQ29udGVudHMgNSAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNTIgPj4Kc3RyZWFtCkJUIC9GMSAxOCBUZiA3MiA3MjAgVGQgKENsaXBib2FyZCBGaXh0dXJlKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxMTUgMDAwMDAgbiAKMDAwMDAwMDI0MSAwMDAwMCBuIAowMDAwMDAwMzExIDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNiAvUm9vdCAxIDAgUiA+PgpzdGFydHhyZWYKNDA5CiUlRU9GCg==','base64');
 const imported=engine.HwpDocument.importPdf(pdf,{});let doc,reopen;
 try{reopen=engine.PdfEditorReopen.open(imported.exportHwpx(),{},64*1024*1024,64*1024*1024,30000);doc=reopen.takeDocument();doc.convertToEditable();assert.equal(doc.getSourceFormat(),'pdf');
  const fence=beginAsyncPaste(handlerFor(doc,'pdf'));await new Promise(resolve=>setTimeout(resolve,1200));assert.doesNotThrow(()=>fence.verify());doc.insertText(0,0,0,'PDF_CLIPBOARD_TEST');assert.throws(()=>fence.verify(),/문서가 변경/);fence.close();
 }finally{doc?.free();reopen?.free();imported.free()}
});

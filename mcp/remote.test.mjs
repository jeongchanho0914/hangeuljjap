import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleMcp as guardedHandleMcp} from './remote.mjs';
// Test fixture only; production must verify identity and explicit approval.
const handleMcp=(request,ctx)=>guardedHandleMcp(request,{...ctx,authorizeUser:async()=>true});
const files=new Map();
const bucket={
 async put(key,body,options){if(files.has(key))return null;const bytes=Uint8Array.from(body);files.set(key,{bytes,meta:options.customMetadata});return {etag:'mock-etag'};},
 async get(key){const found=files.get(key);if(!found)return null;return {body:true,size:found.bytes.length,customMetadata:found.meta,arrayBuffer:async()=>found.bytes.slice().buffer};},
 async list({prefix}){return {objects:[...files].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.bytes.length,uploaded:new Date(0),customMetadata:v.meta})),truncated:false};}
};
const base=new URL('../public/rhwp/',import.meta.url);
const source=await readFile(new URL('rhwp.js',base));
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const bytes=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,base)))));
await engine.default({module_or_path:bytes});
const fixturePath=process.env.HWP_TEST_FIXTURE;
if(!fixturePath)throw Error('Set HWP_TEST_FIXTURE to a test HWP file.');
const fixture=await readFile(fixturePath);
const context={bucket,getEngine:async()=>engine};
async function rpc(user,method,params={},ctx=context){const req=new Request('https://example.invalid/mcp',{method:'POST',headers:{'Content-Type':'application/json',...(user?{'oai-authenticated-user-id':user}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const res=await handleMcp(req,ctx);return {status:res.status,body:await res.json()};}
async function call(user,name,args,ctx=context){let {body}=await rpc(user,'tools/call',{name,arguments:args},ctx);let r=body.result;return {error:!!r.isError,data:r.isError?r.content[0].text:JSON.parse(r.content[0].text)};}
let documentId;
test('rejects anonymous callers',async()=>assert.equal((await rpc(null,'tools/list')).status,401));
test('allows authenticated protocol discovery',async()=>assert.ok((await rpc('alice','tools/list')).body.result.tools.length>=5));
test('uploads an HWP into Alice scope',async()=>{const r=await call('alice','upload_document',{name:'시험.hwp',data_base64:fixture.toString('base64')});assert.equal(r.error,false);assert.equal(r.data.pages,1);documentId=r.data.document_id;});
test('other account cannot list or read Alice document',async()=>{assert.deepEqual((await call('bob','list_documents',{})).data.documents,[]);const r=await call('bob','read_document',{document_id:documentId});assert.equal(r.error,true);assert.match(r.data,/not found/);});
test('reads and searches own document',async()=>{const r=await call('alice','read_document',{document_id:documentId});assert.equal(r.error,false);assert.match(r.data.text,/생애주기별 금융설계하기/);const found=await call('alice','search_document',{document_id:documentId,query:'생애주기별 금융설계하기'});assert.equal(found.data.total,1);});
test('creates verified copy, retains original, and isolates output',async()=>{const r=await call('alice','replace_text_copy',{document_id:documentId,find:'생애주기별 금융설계하기',replace:'수정된 학습 문서',name:'사본.hwp'});assert.equal(r.error,false,JSON.stringify(r));const orig=await call('alice','read_document',{document_id:documentId});const copy=await call('alice','read_document',{document_id:r.data.document_id});assert.match(orig.data.text,/생애주기별 금융설계하기/);assert.match(copy.data.text,/수정된 학습 문서/);assert.equal((await call('bob','read_document',{document_id:r.data.document_id})).error,true);});
test('rejects invalid document names and base64',async()=>{assert.equal((await call('alice','upload_document',{name:'../escape.hwp',data_base64:'AA=='})).error,true);assert.equal((await call('alice','upload_document',{name:'x.hwp',data_base64:'%%%'})).error,true);});
test('rejects ambiguous replacements without creating a copy',async()=>{const before=(await call('alice','list_documents',{})).data.documents.length;assert.equal((await call('alice','replace_text_copy',{document_id:documentId,find:'자산',replace:'X',name:'사본.hwp'})).error,true);assert.equal((await call('alice','list_documents',{})).data.documents.length,before);});
test('reported export content loss prevents writing a copy',async()=>{
 class FakeDoc{constructor(){this.value='before'} getSectionCount(){return 1} searchAllText(){return JSON.stringify([{sec:0,para:0,charOffset:0,length:6}])} getTextFileUnicode(){return JSON.stringify(this.value)} replaceText(){this.value='after'} exportHwpWithReport(){return {contentLoss:()=>JSON.stringify({count:1,losses:[{kind:'shape'}]}),takeBytes:()=>new Uint8Array([1]),free(){}}} free(){}}
 const ctx={bucket,getEngine:async()=>({HwpDocument:FakeDoc})};const before=files.size;
 const req=new Request('https://example.invalid/mcp',{method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':'alice'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'replace_text_copy',arguments:{document_id:documentId,find:'before',replace:'after',name:'new.hwp'}}})});
 const body=await (await handleMcp(req,ctx)).json();assert.equal(body.result.isError,true);assert.match(body.result.content[0].text,/content loss/);assert.equal(files.size,before);
});
test('uploads and reads a real HWPX archive',async()=>{
 const doc=new engine.HwpDocument(fixture);let hwpx;try{hwpx=Buffer.from(doc.exportHwpx())}finally{doc.free()}
 const uploaded=await call('alice','upload_document',{name:'시험.hwpx',data_base64:hwpx.toString('base64')});
 assert.equal(uploaded.error,false,JSON.stringify(uploaded));
 const result=await call('alice','read_document',{document_id:uploaded.data.document_id});assert.equal(result.error,false,JSON.stringify(result));
 assert.match(result.data.text,/생애주기별 금융설계하기/);
});
test('rejects malformed archives and mismatched extensions before invoking engine',async()=>{
 let invoked=0;const ctx={bucket,getEngine:async()=>{invoked++;return engine}};const before=files.size;
 for(const [name,data] of [['bad.hwpx',Buffer.from('PK\x03\x04broken')],['bad.hwpx',fixture],['bad.hwp',Buffer.from('PK\x03\x04broken')]]){
  assert.equal((await call('alice','upload_document',{name,data_base64:data.toString('base64')},ctx)).error,true);
 }
 assert.equal(invoked,0);assert.equal(files.size,before);
});
test('rejects malformed stored HWPX before read or download',async()=>{
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('alice'))).toString('hex');
 const document_id=crypto.randomUUID();files.set(`users/${hash}/documents/${document_id}`,{bytes:Buffer.from('PK\x03\x04broken'),meta:{name:encodeURIComponent('bad.hwpx')}});
 let invoked=0;const ctx={bucket,getEngine:async()=>{invoked++;return engine}};
 try{for(const action of ['read_document','download_document'])assert.equal((await call('alice',action,{document_id},ctx)).error,true);assert.equal(invoked,0)}
 finally{files.delete(`users/${hash}/documents/${document_id}`)}
});
test('does not parse or store a malformed HWPX export',async()=>{
 let constructed=0;class FakeDoc{constructor(){constructed++;this.value='before'} getSectionCount(){return 1} searchAllText(){return JSON.stringify([{sec:0,para:0,charOffset:0,length:6}])} getTextFileUnicode(){return JSON.stringify(this.value)} replaceText(){this.value='after'} exportHwpxWithReport(){return {contentLoss:()=>JSON.stringify({count:0}),takeBytes:()=>Buffer.from('PK\x03\x04broken'),free(){}}} free(){}}
 const before=files.size;const result=await call('alice','replace_text_copy',{document_id:documentId,find:'before',replace:'after',name:'new.hwpx'},{bucket,getEngine:async()=>({HwpDocument:FakeDoc})});
 assert.equal(result.error,true);assert.equal(constructed,1);assert.equal(files.size,before);
});
test('creates and reads a validated HWPX copy',async()=>{
 const result=await call('alice','replace_text_copy',{document_id:documentId,find:'생애주기별 금융설계하기',replace:'수정된 학습 문서',name:'사본.hwpx'});
 assert.equal(result.error,false,JSON.stringify(result));const copy=await call('alice','read_document',{document_id:result.data.document_id});
 assert.equal(copy.error,false,JSON.stringify(copy));assert.match(copy.data.text,/수정된 학습 문서/);
});
test('multi-section table extraction failure does not produce incomplete reads or unsafe copies',async()=>{
 const doc=engine.HwpDocument.createEmpty();let input;
 try{
  doc.insertText(0,0,0,'abcdefghij');doc.splitSection(0,0,5);doc.createTable(1,0,5,2,2);
  doc.insertTextInCell(1,1,0,0,0,0,'TABLE-A');doc.insertTextInCell(1,1,0,3,0,0,'TABLE-D');
  assert.equal(doc.getSectionCount(),2);
  assert.doesNotMatch(JSON.parse(doc.getTextFileUnicode()),/TABLE-A/);
  assert.equal(JSON.parse(doc.searchAllText('TABLE-A',true,true)).length,1);
  input=Buffer.from(doc.exportHwp());
 }finally{doc.free()}
 const uploaded=await call('alice','upload_document',{name:'sections.hwp',data_base64:input.toString('base64')});assert.equal(uploaded.error,false,JSON.stringify(uploaded));
 const document_id=uploaded.data.document_id,before=files.size;
 const read=await call('alice','read_document',{document_id});assert.equal(read.error,true);assert.match(read.data,/multiple or unknown sections/);
 for(const find of ['abcde','TABLE-A']){const edit=await call('alice','replace_text_copy',{document_id,find,replace:'changed',name:'unsafe.hwp'});assert.equal(edit.error,true);assert.match(edit.data,/multiple or unknown sections/)}
 assert.equal(files.size,before);
 const download=await call('alice','download_document',{document_id});assert.equal(download.error,false);assert.deepEqual(Buffer.from(download.data.data_base64,'base64'),input);
});
test('single-section reads explicitly warn when footnotes and headers are omitted',async()=>{
 const doc=engine.HwpDocument.createEmpty();let input;
 try{
  doc.insertText(0,0,0,'BODY');doc.insertFootnote(0,0,4);doc.insertTextInFootnote(0,0,0,0,0,'FOOTNOTE-XYZ');
  doc.createHeaderFooter(0,true,0);doc.insertTextInHeaderFooter(0,true,0,0,0,'HEADER-XYZ');
  const svg=Array.from(doc.renderPageSvg(0).matchAll(/<text[^>]*>([^<]*)<\/text>/g),m=>m[1]).join('');
  assert.match(svg,/FOOTNOTE-XYZ/);assert.match(svg,/HEADER-XYZ/);input=Buffer.from(doc.exportHwp());
 }finally{doc.free()}
 const uploaded=await call('alice','upload_document',{name:'footnote.hwp',data_base64:input.toString('base64')});assert.equal(uploaded.error,false,JSON.stringify(uploaded));
 const document_id=uploaded.data.document_id,read=await call('alice','read_document',{document_id});
 assert.equal(read.error,false,JSON.stringify(read));assert.equal(read.data.text_completeness,'partial');assert.match(read.data.note,/Footnotes, headers/);
 assert.doesNotMatch(read.data.text,/FOOTNOTE-XYZ|HEADER-XYZ/);
 const copy=await call('alice','replace_text_copy',{document_id,find:'BODY',replace:'EDIT',name:'footnote-copy.hwp'});assert.equal(copy.error,false,JSON.stringify(copy));assert.match(copy.data.note,/does not cover footnotes/);
 const saved=await call('alice','download_document',{document_id:copy.data.document_id});const reopened=new engine.HwpDocument(Buffer.from(saved.data.data_base64,'base64'));
 try{const svg=Array.from(reopened.renderPageSvg(0).matchAll(/<text[^>]*>([^<]*)<\/text>/g),m=>m[1]).join('');assert.match(svg,/EDIT/);assert.match(svg,/FOOTNOTE-XYZ/);assert.match(svg,/HEADER-XYZ/)}finally{reopened.free()}
 const download=await call('alice','download_document',{document_id});assert.deepEqual(Buffer.from(download.data.data_base64,'base64'),input);
});
test('unknown or invalid section counts fail closed',async()=>{
 for(const count of [0,NaN,undefined,2]){
  class FakeDoc{getSectionCount(){return count} getTextFileUnicode(){throw Error('must not extract')} free(){}}
  const result=await call('alice','read_document',{document_id:documentId},{bucket,getEngine:async()=>({HwpDocument:FakeDoc})});
  assert.equal(result.error,true);assert.match(result.data,/multiple or unknown sections/);
 }
});
test('rendered page previews include later tables, headers and notes without exposing or changing source',async()=>{
 const doc=new engine.HwpDocument(fixture);let hwp,hwpx;
 try{
  const last=doc.getParagraphCount(0)-1;
  doc.insertText(0,last,0,'BODY-AAAA');const footnote=JSON.parse(doc.insertFootnote(0,last,9));doc.insertTextInFootnote(0,last,footnote.controlIdx,0,0,'FOOTNOTE-XYZ');
  if(!JSON.parse(doc.getHeaderFooter(0,true,0)).exists)doc.createHeaderFooter(0,true,0);
  doc.insertTextInHeaderFooter(0,true,0,0,0,'HEADER-XYZ');
  doc.splitSection(0,last,5);doc.createTable(1,0,4,2,2);
  doc.insertTextInCell(1,1,0,0,0,0,'TABLE-A');doc.insertTextInCell(1,1,0,3,0,0,'TABLE-D');
  hwp=Buffer.from(doc.exportHwp());hwpx=Buffer.from(doc.exportHwpx());
 }finally{doc.free()}
 for(const [name,input] of [['pages.hwp',hwp],['pages.hwpx',hwpx]]){
  const uploaded=await call('alice','upload_document',{name,data_base64:input.toString('base64')});assert.equal(uploaded.error,false,JSON.stringify(uploaded));
  const document_id=uploaded.data.document_id;
  assert.equal((await call('bob','read_rendered_pages',{document_id,start_page:1})).error,true);
  const preview=await call('alice','read_rendered_pages',{document_id,start_page:1,page_count:2});assert.equal(preview.error,false,JSON.stringify(preview));
  assert.equal(preview.data.representation,'rendered_page_fragments');assert.match(preview.data.note,/not complete source text/i);assert.match(preview.data.note,/Do not use.*verify edits/);
  assert.equal(preview.data.total_pages,2);assert.equal(preview.data.truncated,false);
  const visible=preview.data.pages.map(page=>page.fragments.join('')).join('\n');
  for(const text of ['HEADER-XYZ','FOOTNOTE-XYZ','TABLE-A','TABLE-D'])assert.match(visible,new RegExp(text));
  assert.equal((await call('alice','read_document',{document_id})).error,true,'ordinary read still fails closed for multiple sections');
  assert.equal((await call('alice','replace_text_copy',{document_id,find:'BODY',replace:'EDIT',name:'copy.hwp'})).error,true,'edit restrictions remain in place');
  const after=await call('alice','download_document',{document_id});assert.deepEqual(Buffer.from(after.data.data_base64,'base64'),input);
 }
});
test('rendered preview checks page ranges and validates request parameters',async()=>{
 for(const args of [
  {start_page:0},{start_page:-1},{start_page:1.1},{start_page:'1'}, {start_page:1,page_count:0},
  {start_page:1,page_count:4},{start_page:2},{start_page:1,page_count:2},{start_page:Number.MAX_SAFE_INTEGER}
 ]){
  const result=await call('alice','read_rendered_pages',{document_id:documentId,...args});assert.equal(result.error,true,JSON.stringify(args));
 }
 const result=await call('alice','read_rendered_pages',{document_id:documentId,start_page:1});assert.equal(result.error,false,JSON.stringify(result));assert.equal(result.data.pages.length,1);
});
test('rendered preview caps characters, fragment count, and oversized layout data',async()=>{
 const fakeContext=layout=>({bucket,getEngine:async()=>({HwpDocument:class{pageCount(){return 1}getPageTextLayout(){return layout}free(){}}})});
 const preview=await call('alice','read_rendered_pages',{document_id:documentId,start_page:1},fakeContext(JSON.stringify({runs:[{text:'x'.repeat(19999)+'😀'}]})));
 assert.equal(preview.error,false,JSON.stringify(preview));assert.equal(preview.data.truncated,true);assert.equal(preview.data.pages[0].fragments.join('').length,19999);
 const many=await call('alice','read_rendered_pages',{document_id:documentId,start_page:1},fakeContext(JSON.stringify({runs:Array.from({length:2001},()=>({text:'a'}))})));
 assert.equal(many.error,false);assert.equal(many.data.truncated,true);assert.equal(many.data.pages[0].fragments.length,2000);
 const huge=await call('alice','read_rendered_pages',{document_id:documentId,start_page:1},fakeContext(JSON.stringify({runs:[{text:'x'.repeat(2*1024*1024)}]})));
 assert.equal(huge.error,true);assert.match(huge.data,/too large/);
 const malformed=await call('alice','read_rendered_pages',{document_id:documentId,start_page:1},fakeContext('{"runs":[{"text":42}]}'));
 assert.equal(malformed.error,true);assert.match(malformed.data,/Invalid rendered text/);
});

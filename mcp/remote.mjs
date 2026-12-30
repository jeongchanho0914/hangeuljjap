/**
 * User-isolated, transport-agnostic Sites MCP handler.
 * Hosting integration MUST be behind the Sites trusted authentication proxy: direct
 * clients must never be able to forge oai-authenticated-user-id. Do not use with
 * a generic public proxy that forwards caller-supplied identity headers.
 *
 * The caller provides { bucket: R2Bucket, getEngine: async () => module }.
 * getEngine returns the initialized rhwp WASM module with HwpDocument.
 */
import {validateHwpxZip} from './web/zip-safety.mjs';
import {isApproved} from './approval.mjs';
const MAX_FILE=4*1024*1024, MAX_REQUEST=6*1024*1024, MAX_QUERY=1024, MAX_TEXT=60000;
const MAX_RENDER_PAGES=3, MAX_RENDER_TEXT=20000, MAX_RENDER_RUNS=2000, MAX_LAYOUT_JSON=2*1024*1024;
const SUPPORTED_PROTOCOL_VERSIONS=['2026-07-28','2025-11-25','2025-06-18','2025-03-26'];
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const S={type:'string',minLength:1};
const tools=[
 {name:'list_documents',description:'List documents belonging to your own account.',inputSchema:{type:'object',properties:{cursor:{type:'string'}},additionalProperties:false}},
 {name:'upload_document',description:'Upload your HWP or HWPX document as base64. Creates a new document; never overwrites existing documents.',inputSchema:{type:'object',properties:{name:{...S,maxLength:128},data_base64:S},required:['name','data_base64'],additionalProperties:false}},
 {name:'read_document',description:'Read available body text and metadata from a single-section document. Footnotes, headers, text boxes and other objects may be omitted; do not treat the result as complete. Text is capped at 60,000 characters.',inputSchema:{type:'object',properties:{document_id:S},required:['document_id'],additionalProperties:false}},
 {name:'read_rendered_pages',description:'Read a limited preview of text fragments rendered on specified pages, including supported tables and headers. This is NOT complete source text: fragments may be missing, repeated, split or out of reading order; never use it to verify edits.',inputSchema:{type:'object',properties:{document_id:S,start_page:{type:'integer',minimum:1},page_count:{type:'integer',minimum:1,maximum:MAX_RENDER_PAGES}},required:['document_id','start_page'],additionalProperties:false}},
 {name:'search_document',description:'Find exact text in supported parts of your document, including table cells. Some document objects may not be searched.',inputSchema:{type:'object',properties:{document_id:S,query:{...S,maxLength:1024}},required:['document_id','query'],additionalProperties:false}},
 {name:'replace_text_copy',description:'Replace one unique exact text match in a single-section document and save a NEW copy. The original remains unchanged. Text verification does not cover every object; review the entire copy.',inputSchema:{type:'object',properties:{document_id:S,find:{...S,maxLength:1024},replace:{type:'string',maxLength:10000},name:{...S,maxLength:128}},required:['document_id','find','replace','name'],additionalProperties:false}},
 {name:'download_document',description:'Return your document as base64 so the connected client can save it.',inputSchema:{type:'object',properties:{document_id:S},required:['document_id'],additionalProperties:false}}
];
const enc=new TextEncoder();
const ok=(data)=>({content:[{type:'text',text:JSON.stringify(data)}]});
const fail=(message)=>({content:[{type:'text',text:message}],isError:true});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const rpcError=(id,code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
// An absent Origin is permitted for non-browser MCP clients, but any supplied
// Origin must exactly match a deployment-configured, serialized origin. Never
// derive the allowlist from Host, forwarded headers, or the request itself.
function validOrigin(request, allowedOrigins){
 const origin=request.headers.get('Origin');
 if(origin===null)return true;
 if(origin==='null'||!Array.isArray(allowedOrigins)||!allowedOrigins.length)return false;
 try{
  const parsed=new URL(origin);
  if(!['https:','http:'].includes(parsed.protocol)||parsed.origin!==origin)return false;
  return allowedOrigins.some(allowed=>typeof allowed==='string'&&allowed===origin);
 }catch{return false}
}
function docName(n){if(typeof n!=='string'||n.length<1||n.length>128||/[\u0000-\u001f/\\]/.test(n)||! /\.(hwp|hwpx)$/i.test(n))throw Error('Name must be an HWP or HWPX filename of at most 128 characters.');return n;}
function id(v){if(typeof v!=='string'||!idPattern.test(v))throw Error('Invalid document ID.');return v.toLowerCase();}
function decodeBase64(s){if(typeof s!=='string'||s.length===0||s.length>Math.ceil(MAX_FILE/3)*4||s.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error('Invalid or oversized base64 document.');const binary=atob(s);if(binary.length>MAX_FILE)throw Error('Document exceeds 4 MiB.');return Uint8Array.from(binary,c=>c.charCodeAt(0));}
function encodeBase64(bytes){let chunks=[];for(let i=0;i<bytes.length;i+=0x8000)chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));return btoa(chunks.join(''));}
async function ownerPrefix(user){const digest=await crypto.subtle.digest('SHA-256',enc.encode(user));return 'users/'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')+'/documents/';}
async function getOwned(bucket,prefix,docId){const obj=await bucket.get(prefix+id(docId));if(!obj||!obj.body)throw Error('Document not found.');if(obj.size>MAX_FILE)throw Error('Document exceeds 4 MiB.');return obj;}
async function putCopy(bucket,prefix,name,bytes){if(bytes.length===0||bytes.length>MAX_FILE)throw Error('Document is empty or exceeds 4 MiB.');const docId=crypto.randomUUID();const condition=new Headers({'If-None-Match':'*'});const obj=await bucket.put(prefix+docId,bytes,{onlyIf:condition,httpMetadata:{contentType:'application/octet-stream'},customMetadata:{name:encodeURIComponent(docName(name))}});if(!obj)throw Error('Could not create document. Retry.');return {document_id:docId,name,bytes:bytes.length,etag:obj.etag};}
function metadataName(o){try{return docName(decodeURIComponent(o.customMetadata?.name??'document.hwp'))}catch{return 'document.hwp'}}
async function validateDocumentBytes(name,bytes){
 if(!bytes.length||bytes.length>MAX_FILE)throw Error('Document is empty or exceeds 4 MiB.');
 if(/\.hwpx$/i.test(name)){
  if(bytes.length<4||bytes[0]!==0x50||bytes[1]!==0x4b||bytes[2]!==3||bytes[3]!==4)throw Error('Invalid HWPX archive.');
  await validateHwpxZip(bytes);
 }else if(![0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((value,i)=>bytes[i]===value))throw Error('Invalid HWP document.');
}
function validObject(v){return v!==null&&typeof v==='object'&&!Array.isArray(v)}
function validText(s,max){return typeof s==='string'&&s.length>0&&s.length<=max}
// Decode the MCP sentinel only for well-formed Base64 and UTF-8. Raw values
// must be safe HTTP field values and must not have leading/trailing whitespace.
function decodeMcpName(value){
 if(typeof value!=='string'||!/^[\x09\x20-\x7e]*$/.test(value)||value!==value.trim())return null;
 if(!value.startsWith('=?base64?')||!value.endsWith('?='))return value;
 const encoded=value.slice(9,-2);
 if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))return null;
 try{const binary=atob(encoded);return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))}catch{return null}
}
// The engine's whole-document text extractor omits some tables in later
// sections.  Its output cannot safely be used for AI reads or verification
// of edits to such documents until the upstream extractor is fixed.
function requireReliableWholeDocumentText(doc){
 const count=doc.getSectionCount();
 if(!Number.isSafeInteger(count)||count!==1)throw Error('Whole-document text reading and replacement are unavailable for documents with multiple or unknown sections because table text may be omitted. The original document has not been changed.');
}
// The layout API exposes fragments from the renderer, not a semantic document
// traversal. Preserve fragment boundaries rather than fabricating reading order.
function readRenderedPages(doc,a){
 const start=a.start_page, count=a.page_count??1;
 if(!Number.isSafeInteger(start)||start<1||!Number.isSafeInteger(count)||count<1||count>MAX_RENDER_PAGES)throw Error(`start_page must be a positive integer and page_count must be 1 to ${MAX_RENDER_PAGES}.`);
 const total=doc.pageCount();
 if(!Number.isSafeInteger(total)||total<1||start>total||count>total-start+1)throw Error('Page range is outside this document.');
 let remaining=MAX_RENDER_TEXT,runBudget=MAX_RENDER_RUNS,truncated=false;const pages=[];
 for(let p=start;p<start+count;p++){
  const raw=doc.getPageTextLayout(p-1);
  if(typeof raw!=='string'||raw.length>MAX_LAYOUT_JSON)throw Error('Rendered page data is too large or invalid.');
  const layout=JSON.parse(raw);if(!layout||!Array.isArray(layout.runs))throw Error('Invalid rendered page data.');
  const fragments=[];
  for(const run of layout.runs){
   if(!run||typeof run.text!=='string'||(run.displayText!==undefined&&typeof run.displayText!=='string'))throw Error('Invalid rendered text fragment.');
   const text=run.displayText??run.text;if(!text)continue;
   if(remaining<=0||runBudget<=0){truncated=true;break;}
   let take=Math.min(remaining,text.length);
   // Avoid returning a lone UTF-16 high surrogate when a limit bisects a pair.
   if(take<text.length&&take>0&&/[\uD800-\uDBFF]/.test(text[take-1])&&/[\uDC00-\uDFFF]/.test(text[take]))take--;
   if(take)fragments.push(text.slice(0,take));
   remaining-=take;runBudget--;
   if(take<text.length){truncated=true;break;}
  }
  pages.push({page:p,fragments});
  if(truncated)break;
 }
 return {pages,total_pages:total,truncated,representation:'rendered_page_fragments',note:'Visual preview only, not complete source text. Fragments may be missing, duplicated (including repeated headers), split, or out of reading order. Do not use this output to verify edits.'};
}
async function callTool(name,a,ctx,prefix){
 if(!validObject(a))throw Error('Invalid tool arguments.');
 if(name==='list_documents'){
  if(a.cursor!==undefined&&(typeof a.cursor!=='string'||a.cursor.length>2048))throw Error('Invalid cursor.');
  const out=await ctx.bucket.list({prefix,limit:100,include:['customMetadata'],...(a.cursor?{cursor:a.cursor}:{})});
  return {documents:out.objects.filter(o=>o.key.startsWith(prefix)).map(o=>({document_id:o.key.slice(prefix.length),name:metadataName(o),bytes:o.size,uploaded:o.uploaded})),next_cursor:out.truncated?out.cursor:null};
 }
 if(name==='upload_document'){
  const filename=docName(a.name), bytes=decodeBase64(a.data_base64);await validateDocumentBytes(filename,bytes);
  const engine=await ctx.getEngine();
  const doc=new engine.HwpDocument(bytes);let pages;try{pages=doc.pageCount()}finally{doc.free()}
  return {...await putCopy(ctx.bucket,prefix,filename,bytes),pages};
 }
 if(!['read_document','read_rendered_pages','search_document','replace_text_copy','download_document'].includes(name))throw Error('Unknown tool.');
 const object=await getOwned(ctx.bucket,prefix,a.document_id), bytes=new Uint8Array(await object.arrayBuffer());
 if(bytes.length!==object.size)throw Error('Stored document size mismatch.');
 const storedName=metadataName(object);await validateDocumentBytes(storedName,bytes);
 if(name==='download_document')return {document_id:a.document_id,name:storedName,data_base64:encodeBase64(bytes)};
 const engine=await ctx.getEngine(), doc=new engine.HwpDocument(bytes);
 try{
  if(name==='read_document') {requireReliableWholeDocumentText(doc);const text=JSON.parse(doc.getTextFileUnicode());return {document_id:a.document_id,name:metadataName(object),info:JSON.parse(doc.getDocumentInfo()),text:text.slice(0,MAX_TEXT),truncated:text.length>MAX_TEXT,text_completeness:'partial',note:'Footnotes, headers, footers, text boxes and other document objects may be omitted. Do not assume this is the full document.'};}
  if(name==='read_rendered_pages')return {document_id:a.document_id,name:storedName,...readRenderedPages(doc,a)};
  if(name==='search_document'){if(!validText(a.query,MAX_QUERY))throw Error('A non-empty query of at most 1024 characters is required.');const hits=JSON.parse(doc.searchAllText(a.query,true,true));return {matches:hits.slice(0,100),total:hits.length,truncated:hits.length>100,search_completeness:'partial',note:'Some document objects may not be searched; no matches does not prove the text is absent.'};}
  if(!validText(a.find,MAX_QUERY)||typeof a.replace!=='string'||a.replace.length>10000)throw Error('Invalid find or replacement text.');
  requireReliableWholeDocumentText(doc);
  const filename=docName(a.name), hits=JSON.parse(doc.searchAllText(a.find,true,true));if(hits.length!==1)throw Error(`Expected exactly one match; found ${hits.length}.`);
  const before=JSON.parse(doc.getTextFileUnicode()), hit=hits[0];if(before.split(a.find).length!==2)throw Error('Text extraction does not identify one unique occurrence.');
  if(hit.cellContext){const c=hit.cellContext;doc.deleteTextInCell(hit.sec,c.parentPara,c.ctrlIdx,c.cellIdx,c.cellPara,hit.charOffset,hit.length);if(a.replace)doc.insertTextInCell(hit.sec,c.parentPara,c.ctrlIdx,c.cellIdx,c.cellPara,hit.charOffset,a.replace);}
  else doc.replaceText(hit.sec,hit.para,hit.charOffset,hit.length,a.replace);
  const after=JSON.parse(doc.getTextFileUnicode());if(after!==before.replace(a.find,a.replace))throw Error('Replacement verification failed; no copy created.');
  const exportResult=/\.hwpx$/i.test(filename)?doc.exportHwpxWithReport():doc.exportHwpWithReport();let out,loss;try{loss=JSON.parse(exportResult.contentLoss());if(!Number.isInteger(loss.count)||loss.count!==0)throw Error('The engine reported potential content loss; no copy was created.');out=exportResult.takeBytes();}finally{exportResult.free()}if(!out?.length||out.length>MAX_FILE)throw Error('Output is empty or exceeds 4 MiB.');
  await validateDocumentBytes(filename,out);
  const check=new engine.HwpDocument(out);try{requireReliableWholeDocumentText(check);if(JSON.parse(check.getTextFileUnicode())!==after)throw Error('Saved-copy verification failed.');}finally{check.free()}
  return {...await putCopy(ctx.bucket,prefix,filename,out),note:'New copy created. Text verification does not cover footnotes, headers, footers, text boxes and other objects. Review the entire copy, including layout and formatting, before use.'};
 }finally{doc.free()}
}
/** Requests must be forwarded only from the trusted Sites edge with authenticated identity. */
export async function handleMcp(request,ctx){
 if(!validOrigin(request,ctx?.allowedOrigins))return json(rpcError(null,-32003,'Origin not allowed'),403);
 if(request.method!=='POST')return json(rpcError(null,-32600,'POST required'),405);
 const user=request.headers.get('oai-authenticated-user-id');
 if(!user||user.length>512)return json(rpcError(null,-32001,'Authenticated account required'),401);
 // The Site owner explicitly authorizes accounts. Failure, configuration
 // omissions, and unexpected callback responses must all fail closed. This
 // checks membership; the trusted Sites edge must still authenticate identity.
 if(!await isApproved(ctx,user))return json(rpcError(null,-32003,'Account not authorized'),403);
 const protocolVersion=request.headers.get('MCP-Protocol-Version');
 if(!ctx?.bucket||typeof ctx.getEngine!=='function')return json(rpcError(null,-32603,'Document service is not configured'),503);
 if(Number(request.headers.get('content-length')||0)>MAX_REQUEST)return json(rpcError(null,-32600,'Request too large'),413);
 let body='';let bodyBytes=0;const reader=request.body?.getReader();if(reader){const decoder=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;bodyBytes+=value.byteLength;if(bodyBytes>MAX_REQUEST){await reader.cancel();return json(rpcError(null,-32600,'Request too large'),413)}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}
 let req;try{req=JSON.parse(body)}catch{return json(rpcError(null,-32700,'Parse error'),400)}
 if(!validObject(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string')return json(rpcError(req?.id,-32600,'Invalid request'),400);
 // The 2026 protocol binds routing headers to the request body. Never execute a
 // tool, or consult per-account storage, before this validation succeeds.
 const meta=req.params?._meta;
 const bodyVersion=validObject(meta)?meta['io.modelcontextprotocol/protocolVersion']:undefined;
 const modern=protocolVersion==='2026-07-28'||bodyVersion==='2026-07-28';
 const error=(code,message,data)=>json({jsonrpc:'2.0',...(req.id===undefined?{}:{id:req.id}),error:{code,message,...(data===undefined?{}:{data})}},400);
 if(protocolVersion!==null&&!SUPPORTED_PROTOCOL_VERSIONS.includes(protocolVersion))
  return error(-32022,'Unsupported protocol version',{supported:SUPPORTED_PROTOCOL_VERSIONS,requested:protocolVersion});
 // Older clients need not send this reserved field. If present, it must not
 // contradict the selected transport version (missing header means 2025-03-26).
 // Otherwise a modern body could evade routing validation by declaring an old
 // header, or intermediaries could make decisions on a different version.
 if(bodyVersion!==undefined&&bodyVersion!==(protocolVersion??'2025-03-26'))
  return error(-32020,'Protocol version header does not match the body');
 // Notifications have optional NotificationMetaObject, not RequestMetaObject.
 // Still validate the required 2026 routing header before accepting them.
 if(req.id===undefined){
  if(modern){
   if(protocolVersion!=='2026-07-28'||request.headers.get('Mcp-Method')!==req.method||
      (bodyVersion!==undefined&&bodyVersion!==protocolVersion))
    return error(-32020,'Required notification headers do not match the body');
   if(meta!==undefined&&!validObject(meta))return error(-32602,'Invalid notification metadata');
  }
  // Cancellation processing is not implemented; this accepts and ignores it.
  return new Response(null,{status:202,headers:{'Cache-Control':'no-store'}});
 }
 if(modern){
  if(protocolVersion!=='2026-07-28'||bodyVersion!==protocolVersion||request.headers.get('Mcp-Method')!==req.method)
   return error(-32020,'Required request headers do not match the body');
  if(['tools/call','resources/read','prompts/get'].includes(req.method)){
   const expected=req.method==='resources/read'?req.params?.uri:req.params?.name;
   const actual=decodeMcpName(request.headers.get('Mcp-Name'));
   if(typeof expected!=='string'||actual===null||actual!==expected)
    return error(-32020,'Required Mcp-Name header does not match the body');
  }
  const caps=meta['io.modelcontextprotocol/clientCapabilities'];
  const info=meta['io.modelcontextprotocol/clientInfo'];
  if(!validObject(caps)||(info!==undefined&&(!validObject(info)||typeof info.name!=='string'||typeof info.version!=='string')))
   return error(-32602,'Invalid request metadata');
 }
 const reply=result=>json({jsonrpc:'2.0',id:req.id,result:modern?{...result,resultType:'complete'}:result});
 if(req.method==='server/discover')return reply({supportedVersions:SUPPORTED_PROTOCOL_VERSIONS,capabilities:{tools:{}},...(modern?{ttlMs:60000,cacheScope:'private',_meta:{'io.modelcontextprotocol/serverInfo':{name:'hangul-workbench',version:'0.1.0'}}}:{})});
 if(req.method==='initialize')return reply({protocolVersion:SUPPORTED_PROTOCOL_VERSIONS.includes(req.params?.protocolVersion)?req.params.protocolVersion:SUPPORTED_PROTOCOL_VERSIONS[0],capabilities:{tools:{}},serverInfo:{name:'hangul-workbench',version:'0.1.0'}});
 if(req.method==='ping')return reply({});
 if(req.method==='tools/list')return reply({tools});
 if(req.method==='tools/call'){
  try{return reply(ok(await callTool(req.params?.name,req.params?.arguments??{},ctx,await ownerPrefix(user))))}
  catch(error){return reply(fail(error instanceof Error?error.message:'Document operation failed.'))}
 }
 return json(rpcError(req.id,-32601,'Method not found'),modern?404:200);
}

/**
 * Isolated browser document API candidate. NOT WIRED TO PRODUCTION.
 *
 * The caller MUST supply identity from a verified server-side authentication
 * boundary. Never pass a user ID from URL, request body, cookie, or a raw
 * client-provided header. The hosting proxy's header stripping and the mapping
 * between browser and MCP identities must be verified before enabling routes.
 *
 * Context: {identity: string|null, origin: 'https://site.example', bucket, authorizeUser,
 *           getEngine: async () => ({HwpDocument}), csrfSecret: string,
 *           now?: () => milliseconds}. No public storage binding is exposed.
 */
import {validateHwpxZip} from './zip-safety.mjs';
import {isApproved} from '../approval.mjs';

const MAX_FILE = 4 * 1024 * 1024;
const MAX_BODY = 6 * 1024 * 1024;
const MAX_TTL = 30 * 60;
const PATH = '/api/documents';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TAG = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();
const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store, private','x-content-type-options':'nosniff','referrer-policy':'no-referrer','vary':'Cookie'};
const json = (body, status=200) => new Response(JSON.stringify(body), {status,headers});
const bad = (status, code) => json({error:code}, status);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
async function digest(value) {return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))))}
async function sign(value, secret) {const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(value))))}
function fixedEqual(a,b) {if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function validConfig(ctx) {
 try {const u=new URL(ctx.origin);return u.protocol==='https:'&&u.origin===ctx.origin&&typeof ctx.csrfSecret==='string'&&ctx.csrfSecret.length>=32&&ctx.csrfSecret.length<=512&&!!ctx.bucket&&typeof ctx.getEngine==='function'} catch{return false}
}
function nowSeconds(ctx) {return Math.floor((ctx.now?.() ?? Date.now()) / 1000)}
async function makeCsrf(tag,ctx) {
 const expires=nowSeconds(ctx)+MAX_TTL;
 const nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
 const core=`v1.${expires}.${nonce}`;
 return {token:`${core}.${await sign(`${tag}.${core}`,ctx.csrfSecret)}`,expiresAt:expires};
}
async function verifyCsrf(token,tag,ctx) {
 if(typeof token!=='string'||token.length>180)return false;
 const parts=token.split('.');
 if(parts.length!==4||parts[0]!=='v1'||!/^[0-9]{1,12}$/.test(parts[1])||!/^[0-9a-f]{32}$/.test(parts[2])||!/^[0-9a-f]{64}$/.test(parts[3]))return false;
 const expires=Number(parts[1]), now=nowSeconds(ctx);
 if(!Number.isSafeInteger(expires)||expires<=now||expires>now+MAX_TTL)return false;
 const expected=await sign(`${tag}.${parts.slice(0,3).join('.')}`,ctx.csrfSecret);
 return fixedEqual(expected,parts[3]);
}
function nameOf(n) {
 if(typeof n!=='string'||n.length<1||n.length>128||/[\u0000-\u001f\u007f/\\]/.test(n)||! /\.(hwp|hwpx)$/i.test(n))throw new Error('invalid_name');
 return n;
}
function decode64(s) {
 if(typeof s!=='string'||!s.length||s.length>Math.ceil(MAX_FILE/3)*4||s.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw new Error('invalid_file');
 const raw=atob(s);if(raw.length>MAX_FILE)throw new Error('invalid_file');const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;
}
function encode64(bytes) {let chunks=[];for(let i=0;i<bytes.length;i+=0x8000)chunks.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));return btoa(chunks.join(''))}
function checkMagic(name, bytes) {
 const prefix=/\.hwpx$/i.test(name)?[0x50,0x4b,0x03,0x04]:[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1];
 return bytes.length>=prefix.length&&prefix.every((v,i)=>bytes[i]===v);
}
function metadataName(obj) {try{return nameOf(decodeURIComponent(obj.customMetadata?.name??'document.hwp'))}catch{return 'document.hwp'}}
async function bodyJson(req) {
 if(!/^application\/json\s*(?:;\s*charset=utf-8\s*)?$/i.test(req.headers.get('content-type')||''))throw new Error('invalid_content_type');
 const declared=req.headers.get('content-length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BODY))throw new Error('too_large');
 const reader=req.body?.getReader();if(!reader)throw new Error('invalid_body');let total=0, text='';const decoder=new TextDecoder('utf-8',{fatal:true});
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();throw new Error('too_large')}text+=decoder.decode(value,{stream:true});}
 text+=decoder.decode();let data;try{data=JSON.parse(text)}catch{throw new Error('invalid_body')}
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!['name','data_base64'].includes(k)))throw new Error('invalid_body');
 return data;
}
/** Return null for paths outside this module's namespace. */
export async function handleWebDocuments(req,ctx={}) {
 const url=new URL(req.url); if(url.pathname!==PATH&&!url.pathname.startsWith(PATH+'/'))return null;
 if(!validConfig(ctx))return bad(503,'service_unavailable');
 if(typeof ctx.identity!=='string'||ctx.identity.length<1||ctx.identity.length>512)return bad(401,'authentication_required');
 if(url.origin!==ctx.origin)return bad(400,'invalid_origin');
 if(!await isApproved(ctx,ctx.identity))return bad(403,'account_not_authorized');
 const accountTag=await digest(ctx.identity); const prefix=`users/${accountTag}/documents/`;
 const noParams=()=>[...url.searchParams.keys()].length===0;
 if(req.method==='GET'&&url.pathname===`${PATH}/account`&&noParams()) {
  const csrf=await makeCsrf(accountTag,ctx);
  return json({authenticated:true,accountTag,csrfToken:csrf.token,csrfExpiresAt:csrf.expiresAt});
 }
 // The server, not a client-provided tag, determines ownership. This extra check
 // makes a stale account tab fail closed after a sign-in/account switch.
 const expected=req.headers.get('x-expected-account');
 if(!TAG.test(expected||'')||!fixedEqual(expected,accountTag))return bad(409,'account_changed');
 if(req.method==='GET'&&url.pathname===PATH) {
  if([...url.searchParams.keys()].some(k=>k!=='cursor')||url.searchParams.getAll('cursor').length>1)return bad(400,'invalid_request');
  const cursor=url.searchParams.get('cursor');if(cursor!==null&&(!cursor||cursor.length>2048))return bad(400,'invalid_request');
  try {const out=await ctx.bucket.list({prefix,limit:100,include:['customMetadata'],...(cursor?{cursor}:{})});
   const documents=out.objects.filter(o=>o.key.startsWith(prefix)&&UUID.test(o.key.slice(prefix.length))).map(o=>({documentId:o.key.slice(prefix.length),name:metadataName(o),bytes:o.size,uploaded:o.uploaded}));
   return json({accountTag,documents,nextCursor:out.truncated?out.cursor:null});
  } catch{return bad(503,'storage_unavailable')}
 }
 const match=url.pathname.match(/^\/api\/documents\/([0-9a-f-]+)$/i);
 if(req.method==='GET'&&match&&noParams()) {
  if(!UUID.test(match[1]))return bad(400,'invalid_request');
  try {const object=await ctx.bucket.get(prefix+match[1].toLowerCase());if(!object||!object.body)return bad(404,'not_found');
   if(object.size>MAX_FILE)return bad(413,'too_large');const bytes=new Uint8Array(await object.arrayBuffer());
   if(bytes.length!==object.size||bytes.length>MAX_FILE)return bad(503,'storage_unavailable');
   return json({accountTag,documentId:match[1].toLowerCase(),name:metadataName(object),data_base64:encode64(bytes)});
  }catch{return bad(503,'storage_unavailable')}
 }
 if(req.method==='POST'&&url.pathname===`${PATH}/copies`&&noParams()) {
  const fetchSite=req.headers.get('sec-fetch-site');
  if(req.headers.get('origin')!==ctx.origin||(fetchSite&&fetchSite!=='same-origin')||!await verifyCsrf(req.headers.get('x-csrf-token'),accountTag,ctx))return bad(403,'forbidden');
  let data, name, bytes;
  try {data=await bodyJson(req);name=nameOf(data.name);bytes=decode64(data.data_base64);if(!checkMagic(name,bytes))throw Error('invalid_file')}
  catch(error){const code=error instanceof Error?error.message:'';return bad(code==='too_large'?413:400,code==='too_large'?'too_large':'invalid_request')}
  try {if(/\.hwpx$/i.test(name))await validateHwpxZip(bytes);const engine=await ctx.getEngine(),doc=new engine.HwpDocument(bytes);try{if(!Number.isInteger(doc.pageCount())||doc.pageCount()<1)throw Error('invalid_file')}finally{doc.free()}}
  catch{return bad(422,'invalid_document')}
  try {const documentId=crypto.randomUUID(), condition=new Headers({'If-None-Match':'*'});
   const obj=await ctx.bucket.put(prefix+documentId,bytes,{onlyIf:condition,httpMetadata:{contentType:'application/octet-stream'},customMetadata:{name:encodeURIComponent(name)}});
   if(!obj)return bad(503,'storage_unavailable');return json({accountTag,documentId,name,bytes:bytes.length},201);
  }catch{return bad(503,'storage_unavailable')}
 }
 return bad(404,'not_found');
}

/** Read-only MCP staging probe. No document storage, file contents, or R2 access. */
const enc = new TextEncoder();
const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers});
const error = (id,code,message) => ({jsonrpc:'2.0',id:id ?? null,error:{code,message}});
const tools = [{name:'account_identity',description:'Read-only test of the authenticated account boundary. Returns an opaque account fingerprint; no document access.',inputSchema:{type:'object',properties:{},additionalProperties:false}}];
async function authorizedProbe(candidate, expected) {
 if(typeof expected!=='string'||expected.length<32||expected.length>512||typeof candidate!=='string'||candidate.length>512)return false;
 const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(candidate)));
 const b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(expected)));
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
export async function handleProbe(request, {secret}={}){
 if(request.method!=='POST')return json(error(null,-32600,'POST required'),405);
 if(Number(request.headers.get('content-length')||0)>32768)return json(error(null,-32600,'Request too large'),413);
 let total=0,body='';const reader=request.body?.getReader();if(reader){const decoder=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>32768){await reader.cancel();return json(error(null,-32600,'Request too large'),413)}body+=decoder.decode(value,{stream:true})}body+=decoder.decode()}
 let req;try{req=JSON.parse(body)}catch{return json(error(null,-32700,'Parse error'),400)}
 if(!req||Array.isArray(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string')return json(error(req?.id,-32600,'Invalid request'),400);
 if(req.id===undefined)return new Response(null,{status:202,headers:{'Cache-Control':'no-store'}});
 const result=value=>json({jsonrpc:'2.0',id:req.id,result:value});
 if(req.method==='server/discover')return result({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
 if(req.method==='initialize')return result({protocolVersion:['2026-07-28','2025-06-18','2025-03-26'].includes(req.params?.protocolVersion)?req.params.protocolVersion:'2026-07-28',capabilities:{tools:{}},serverInfo:{name:'hangul-workbench-auth-probe',version:'0.1.0'}});
 if(req.method==='ping')return result({});
 if(req.method==='tools/list')return result({tools});
 if(req.method==='tools/call'){
  if(req.params?.name!=='account_identity')return result({content:[{type:'text',text:'This staging endpoint provides only the read-only account identity probe.'}],isError:true});
  if(!await authorizedProbe(request.headers.get('x-hwp-probe-key'),secret))return result({content:[{type:'text',text:'Probe is unavailable.'}],isError:true});
  const user=request.headers.get('oai-authenticated-user-id');
  if(!user||user.length>512)return result({content:[{type:'text',text:'Authenticated account required.'}],isError:true});
  const bytes=await crypto.subtle.digest('SHA-256',enc.encode(user));
  const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  return result({content:[{type:'text',text:JSON.stringify({authenticated:true,account_fingerprint:fingerprint,document_access:false})}]});
 }
 return json(error(req.id,-32601,'Method not found'));
}

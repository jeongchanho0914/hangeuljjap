import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {versionText} from '../scripts/version-editor-assets.mjs';

test('versioned WASM wrapper preserves its import namespace and can edit a synthetic HWP',async()=>{
 const root=new URL('../public/rhwp/',import.meta.url);
 const source=await readFile(new URL('rhwp.js',root),'utf8');
 const patched=versionText(source,'0123456789abcdef01234567',{javascript:true}).text;
 assert.match(patched,/"\.\/rhwp_bg\.js"\s*:/);
 const bytes=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(file=>readFile(new URL('assets/'+file,root)))));
 const engine=await import('data:text/javascript;base64,'+Buffer.from(patched).toString('base64'));
 await engine.default({module_or_path:bytes});const doc=engine.HwpDocument.createEmpty();
 try{doc.insertText(0,0,0,'cache test');assert.match(JSON.parse(doc.getTextFileUnicode()),/cache test/);assert.ok(doc.exportHwp().length>0)}finally{doc.free()}
});

test('versioned import worker fetches both versioned engine parts and initializes WASM',async()=>{
 const root=new URL('../public/rhwp/',import.meta.url),revision='0123456789abcdef01234567';
 const source=await readFile(new URL('assets/import-worker-De8JAo10.js',root),'utf8');
 const patched=versionText(source,revision,{javascript:true}).text;
 assert.match(patched,/"\.\/rhwp_bg\.js"\s*:/);
 const requests=[];let finish;const done=new Promise(resolve=>finish=resolve);
 const worker={postMessage(message){if(message.error||Object.hasOwn(message,'result'))finish(message)}};
 const fetchAsset=async url=>{
  const parsed=new URL(url,'https://local.invalid');requests.push(parsed);
  assert.equal(parsed.searchParams.get('rhwp_rev'),revision);
  assert.match(parsed.pathname,/^\/rhwp\/assets\/rhwp_bg-CIK5ISoF\.part[12]$/);
  const bytes=await readFile(new URL('assets/'+parsed.pathname.split('/').at(-1),root));
  return new Response(bytes,{status:200,headers:{'content-type':'application/octet-stream'}});
 };
 vm.runInNewContext(patched,{self:worker,fetch:fetchAsset,Response,Request,URL,TextEncoder,TextDecoder,console,performance,crypto,WebAssembly,setTimeout,clearTimeout});
 assert.equal(typeof worker.onmessage,'function');worker.onmessage({data:{id:1,method:'unknown'}});
 let timeout;const result=await Promise.race([done,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('worker initialization timed out')),5000)})]).finally(()=>clearTimeout(timeout));
 assert.equal(requests.length,2);assert.equal(result.error?.code,'PDF_WORKER_PROTOCOL');assert.equal(result.error?.fatal,false);
});

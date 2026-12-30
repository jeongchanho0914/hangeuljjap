import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {versionEditorAssets,versionText} from '../scripts/version-editor-assets.mjs';

async function fixture(){
 const root=await mkdtemp(path.join(tmpdir(),'rhwp-cache-test-'));
 async function file(name,value){const target=path.join(root,name);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,value)}
 await file('index.html','<head><script type="module" src="/assets/index-AAA.js"></script></head>');
 await file('assets/index-AAA.js','const fallback="https://example.com/rhwp/";const x=new URL(`/rhwp/`,location.origin);');
 await file('rhwp/index.html','<script type="module" src="/rhwp/assets/main.js"></script><link href="/rhwp/theme.css"><script src="/rhwp/init.js"></script>');
 await file('rhwp/assets/main.js','import "../feature.mjs";const w=new Worker(new URL(`/rhwp/assets/worker.js`,import.meta.url));const m=import("./plugin.js");const deps=["assets/plugin.js","assets/plugin.css"];const bindings={"./rhwp_bg.js":{}};const font="fonts/example.woff2";');
 await file('rhwp/assets/worker.js','fetch(`/rhwp/assets/engine.part${n}`);');
 await file('rhwp/assets/plugin.js','export default 1');await file('rhwp/assets/plugin.css','body{color:blue}');
 await file('rhwp/assets/engine.part1',Buffer.from([0,1,2,3]));
 await file('rhwp/feature.mjs','import "./nested.mjs";');await file('rhwp/nested.mjs','export default 1');
 await file('rhwp/theme.css','body{background:url(/rhwp/images/bg.svg)}');await file('rhwp/init.js','console.log("ready")');
 return root;
}
test('versions the host, editor HTML, nested modules, dynamic imports, workers and CSS without duplicating assets',async()=>{
 const root=await fixture();try{
  const result=await versionEditorAssets(root), revision=result.revision;
  assert.match(revision,/^[a-f0-9]{24}$/);const tag='?rhwp_rev='+revision;
  const html=await readFile(path.join(root,'rhwp/index.html'),'utf8');assert.match(html,new RegExp('/rhwp/assets/main\\.js\\?rhwp_rev='+revision));assert.ok(html.includes('/rhwp/theme.css'+tag));
  const main=await readFile(path.join(root,'rhwp/assets/main.js'),'utf8');
  for(const name of ['../feature.mjs','/rhwp/assets/worker.js','./plugin.js','assets/plugin.js','assets/plugin.css'])assert.ok(main.includes(name+tag),name);
  assert.ok(main.includes('"./rhwp_bg.js":'));assert.ok(main.includes('"fonts/example.woff2"'));
  assert.ok((await readFile(path.join(root,'rhwp/feature.mjs'),'utf8')).includes('./nested.mjs'+tag));
  assert.ok((await readFile(path.join(root,'rhwp/assets/worker.js'),'utf8')).includes('/rhwp/assets/engine.part${n}'+tag));
  assert.ok((await readFile(path.join(root,'rhwp/theme.css'),'utf8')).includes('/rhwp/images/bg.svg'+tag));
  assert.deepEqual(await readFile(path.join(root,'rhwp/assets/engine.part1')),Buffer.from([0,1,2,3]));
  const host=await readFile(path.join(root,result.hostScript.slice(1)),'utf8');assert.ok(host.includes('/rhwp/'+tag));assert.ok(host.includes('https://example.com/rhwp/'));
  assert.ok((await readFile(path.join(root,'index.html'),'utf8')).includes(result.hostScript));
  assert.match(await readFile(path.join(root,'_headers'),'utf8'),/Cache-Control: no-cache/);
  await assert.rejects(versionEditorAssets(root),/Already versioned/);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('changing a direct dependency changes both the iframe and host bundle revision',async()=>{
 const first=await fixture(),second=await fixture();try{
  await writeFile(path.join(second,'rhwp/nested.mjs'),'export default 2');
  const a=await versionEditorAssets(first),b=await versionEditorAssets(second);
  assert.notEqual(a.revision,b.revision);assert.notEqual(a.hostScript,b.hostScript);
 }finally{await rm(first,{recursive:true,force:true});await rm(second,{recursive:true,force:true})}
});
test('preserves external/data URLs, fragments and existing unrelated query parameters',()=>{
 const result=versionText('"https://example.com/rhwp/a.js" "./file.svg?x=1#part" url("data:image/svg+xml,abc")','ab12').text;
 assert.ok(result.includes('https://example.com/rhwp/a.js'));assert.ok(result.includes('./file.svg?x=1&rhwp_rev=ab12#part'));assert.ok(result.includes('data:image/svg+xml,abc'));
});
test('refuses an unrecognized host before changing any editor assets',async()=>{
 const root=await fixture();try{await writeFile(path.join(root,'assets/index-AAA.js'),'const x="no editor"');await assert.rejects(versionEditorAssets(root),/iframe entry/);assert.equal(await readFile(path.join(root,'rhwp/nested.mjs'),'utf8'),'export default 1')}finally{await rm(root,{recursive:true,force:true})}
});

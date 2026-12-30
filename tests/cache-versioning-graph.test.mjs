import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {versionText} from '../scripts/version-editor-assets.mjs';

const root=fileURLToPath(new URL('../public/rhwp/',import.meta.url));
const revision='0123456789abcdef01234567';
async function files(dir,rel='') {const out=[];for(const entry of await readdir(path.join(dir,rel),{withFileTypes:true})){const name=path.posix.join(rel,entry.name);if(entry.isDirectory())out.push(...await files(dir,name));else if(entry.isFile())out.push(name)}return out}
function referenceTarget(owner,ref){return new URL(ref,'https://editor.invalid/rhwp/'+owner)}
async function assertVersioned(owner,ref) {
 const url=referenceTarget(owner,ref);
 assert.equal(url.origin,'https://editor.invalid');assert.ok(url.pathname.startsWith('/rhwp/'));
 assert.equal(url.searchParams.get('rhwp_rev'),revision,`${owner}: ${ref}`);
 assert.ok((await stat(path.join(root,url.pathname.slice('/rhwp/'.length)))).isFile(),`${owner}: missing ${ref}`);
}
test('actual editor HTML, module imports, Vite dependency hints and CSS resolve to existing versioned files',async()=>{
 const names=await files(root);let checks=0;
 for(const name of names){
  if(!/\.(?:html|m?js|css)$/i.test(name))continue;
  const source=await readFile(path.join(root,name),'utf8'),js=/\.(?:js|mjs)$/i.test(name);
  const text=versionText(source,revision,{javascript:js}).text;
  if(js){
   const imports=/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)(["'`])((?:\/rhwp\/|\.\/|\.\.\/)[^"'`\s]+\.m?js(?:\?[^"'`\s]+)?)\1/g;
   for(const match of text.matchAll(imports)){await assertVersioned(name,match[2]);checks++}
   const viteDeps=/(["'`])(assets\/[\w./-]+\.(?:m?js|css)(?:\?[^"'`\s]+)?)\1/g;
   for(const match of text.matchAll(viteDeps)){
    const url=new URL(match[2],'https://editor.invalid/rhwp/');assert.equal(url.searchParams.get('rhwp_rev'),revision,`${name}: ${match[2]}`);
    assert.ok((await stat(path.join(root,url.pathname.slice('/rhwp/'.length)))).isFile());checks++;
   }
  }
  if(name.endsWith('.html')){
   for(const tag of text.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["'](\/rhwp\/[^"']+)["'][^>]*>/gi)){await assertVersioned(name,tag[1]);checks++}
  }
  if(name.endsWith('.css')){
   for(const match of text.matchAll(/url\(\s*["']?(\/rhwp\/[^"')\s]+)["']?\s*\)/gi)){await assertVersioned(name,match[1]);checks++}
  }
 }
 assert.ok(checks>=30,`expected broad coverage, checked ${checks}`);
});

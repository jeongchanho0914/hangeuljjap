import test from 'node:test';import assert from 'node:assert/strict';import {readFile,access} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=fileURLToPath(new URL('../public/rhwp/',import.meta.url));
test('find dialog imported modules and their relative dependencies are present and importable',async()=>{
 const bundle=await readFile(path.join(root,'assets/index-DgYYBpxg.js'),'utf8');assert.match(bundle,/from ["']\/rhwp\/find-ui\.mjs["']/);
 const pending=['find-ui.mjs'],seen=new Set();while(pending.length){const rel=pending.pop();if(seen.has(rel))continue;seen.add(rel);const full=path.join(root,rel);await access(full);const text=await readFile(full,'utf8');for(const m of text.matchAll(/(?:import|export)\s+(?:[^'";]*?\s+from\s*)?["'](\.\.?\/[^"']+)["']/g)){const dependency=path.normalize(path.join(path.dirname(rel),m[1]));assert(!dependency.startsWith('..'));pending.push(dependency)}}
 for(const required of ['find-ui.mjs','safe-replace.mjs','verified-replace.mjs','verified-metadata.mjs','verified-linked.mjs','link-edit.mjs','find-hit-guard.mjs'])assert(seen.has(required),`${required} missing from find import graph`);
 await import(new URL('../public/rhwp/find-ui.mjs',import.meta.url));
});

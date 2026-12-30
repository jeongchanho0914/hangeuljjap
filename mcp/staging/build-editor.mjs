import {spawn} from 'node:child_process';
import {rename} from 'node:fs/promises';
import path from 'node:path';
const executable=path.resolve('node_modules/vite/bin/vite.js');
const code=await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[executable,'build','--config','editor-vite.config.mjs'],{stdio:'inherit'});child.once('error',reject);child.once('exit',(status,signal)=>resolve(signal?1:status));});
if(code!==0)throw Error('Editor build failed.');
await rename('public/index.html','public/editor.html');

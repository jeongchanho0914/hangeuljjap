#!/usr/bin/env node
/**
 * Post-process a fresh Vite dist/ to cache-bust the self-hosted editor.
 * This is deliberately separate from source assets and changes only dist/.
 * One tree-wide content hash versions iframe HTML and editor dependencies;
 * assets remain single-copy. See CACHE-VERSIONING.md before deployment.
 */
import {createHash} from 'node:crypto';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const TEXT=/\.(?:html|js|mjs|css|json|webmanifest)$/i;
const ASSET=/\.(?:html|m?js|css|wasm|part(?:[0-9]+|\$\{[\w$]+\})|woff2?|ttf|otf|svg|png|jpe?g|webp|ico|json|webmanifest)(?:[?#][^\s]*)?$/i;
// Only relative or same-origin editor asset paths; never touch external URLs.
const LOCAL=/^(?:\/rhwp\/|\.\/|\.\.\/|assets\/|fonts\/|images\/|icons\/)/;
const QUOTED=/(["'`])((?:\/rhwp\/|\.\/|\.\.\/|assets\/|fonts\/|images\/|icons\/)[^"'`\s]*)\1/g;
const CSS_URL=/url\(\s*(["']?)((?:\/rhwp\/|\.\/|\.\.\/|assets\/|fonts\/|images\/|icons\/)[^"'()\s]*)\1\s*\)/gi;
const MARKER='rhwp-content-revision';

function withRevision(value,revision){
  if(!LOCAL.test(value)||!ASSET.test(value))return value;
  const hash=value.indexOf('#'),base=hash<0?value:value.slice(0,hash),fragment=hash<0?'':value.slice(hash);
  if(/[?&]rhwp_rev=/.test(base)){
    if(base.includes('rhwp_rev='+revision))return value;
    throw Error('Asset is already versioned; rebuild before running this script.');
  }
  return base+(base.includes('?')?'&':'?')+'rhwp_rev='+revision+fragment;
}
export function versionText(text,revision,{javascript=false}={}){
  let changes=0;
  // JS font paths also occur in structured font-decision metadata, not only
  // fetches. Do not rewrite them blindly or change the decision keys.
  const replaced=text.replace(QUOTED,(whole,quote,value,offset,source)=>{
    // wasm-bindgen's "./rhwp_bg.js" is an import namespace object key,
    // not a URL. Rewriting that key prevents the WASM from instantiating.
    if(javascript&&(/^\s*:/.test(source.slice(offset+whole.length))||/^(?:fonts\/|\/rhwp\/fonts\/)/.test(value)))return whole;
    const next=withRevision(value,revision);if(next!==value)changes++;return quote+next+quote;
  });
  return {text:replaced.replace(CSS_URL,(whole,quote,value)=>{const next=withRevision(value,revision);if(next!==value)changes++;return 'url('+quote+next+quote+')';}),changes};
}
async function filesUnder(dir,relative=''){
 const items=await readdir(path.join(dir,relative),{withFileTypes:true});let files=[];
 for(const item of items.sort((a,b)=>a.name.localeCompare(b.name,'en'))){
  const name=path.posix.join(relative,item.name);
  if(item.isSymbolicLink())throw Error('Symbolic links in editor assets are not supported.');
  if(item.isDirectory())files.push(...await filesUnder(dir,name));else if(item.isFile())files.push(name);else throw Error('Unsupported asset type.');
 }
 return files;
}
export async function versionEditorAssets(distDir){
 const dist=path.resolve(distDir),root=path.join(dist,'rhwp'),indexPath=path.join(dist,'index.html');
 const index=await readFile(indexPath,'utf8');
 if(index.includes(MARKER))throw Error('Already versioned; run a fresh build first.');
 const scriptTags=[...index.matchAll(/<script\b[^>]*\btype=["']module["'][^>]*>/gi)];
 if(scriptTags.length!==1)throw Error('Expected exactly one module script in the host HTML.');
 const src=scriptTags[0][0].match(/\bsrc=["'](\/assets\/[^"']+\.js)["']/i)?.[1];
 if(!src||src.includes('..'))throw Error('Host script path was not recognized.');
 const parentPath=path.join(dist,src.slice(1)),parent=await readFile(parentPath,'utf8');
 const entry=/new URL\(\s*(["'`])\/rhwp\/\1\s*,\s*location\.origin\s*\)/g;
 if([...parent.matchAll(entry)].length!==1)throw Error('Editor iframe entry was not recognized exactly once.');
 const files=await filesUnder(root);if(!files.includes('index.html')||!files.length)throw Error('Editor build files are missing.');
 const digest=createHash('sha256');
 for(const name of files){const bytes=await readFile(path.join(root,name));digest.update(String(Buffer.byteLength(name))+':'+name+':'+bytes.length+':');digest.update(bytes);}
 const revision=digest.digest('hex').slice(0,24);let changes=0;const updates=[];
 for(const name of files){if(!TEXT.test(name))continue;const file=path.join(root,name),original=await readFile(file,'utf8');const result=versionText(original,revision,{javascript:/\.(?:js|mjs)$/i.test(name)});if(result.text!==original){updates.push([file,result.text]);changes+=result.changes}}
 const nextParent=parent.replace(entry,(_match,q)=>`new URL(${q}/rhwp/?rhwp_rev=${revision}${q},location.origin)`);
 const parentHash=createHash('sha256').update(nextParent).digest('hex').slice(0,20),nextSrc=`/assets/editor-host-${parentHash}.js`;
 const nextIndex=index.replace(src,nextSrc).replace('</head>',`<meta name="${MARKER}" content="${revision}"></head>`);
 if(nextIndex===index||!changes)throw Error('No editor assets were versioned.');
 // The original host bundle is retained for already-open pages. Large editor
 // assets are never copied; only their URL references are changed in place.
 for(const [file,text] of updates)await writeFile(file,text);
 await writeFile(path.join(dist,nextSrc.slice(1)),nextParent);
 await writeFile(indexPath,nextIndex);
 const headersPath=path.join(dist,'_headers');let headers='';try{headers=await readFile(headersPath,'utf8')}catch(error){if(error.code!=='ENOENT')throw error}
 if(!headers.includes('# rhwp-cache-headers'))headers+='\n# rhwp-cache-headers\n/\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n';
 await writeFile(headersPath,headers);
 return {revision,files:files.length,rewrittenFiles:updates.length,versionedReferences:changes,hostScript:nextSrc};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 if(process.argv.length!==3){console.error('Usage: node scripts/version-editor-assets.mjs <fresh-dist-directory>');process.exitCode=2}
 else versionEditorAssets(process.argv[2]).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1});
}

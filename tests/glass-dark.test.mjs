import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root=new URL('../public/rhwp/',import.meta.url);
const [css,html]=await Promise.all(['glass-dark.css','index.html'].map(name=>readFile(new URL(name,root),'utf8')));
function luminance(hex){const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]}
function contrast(a,b){const [x,y]=[luminance(a),luminance(b)];return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
function token(name){const found=css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})(?:;|\\s)`));assert.ok(found,`missing ${name}`);return found[1]}

test('dark glass is linked after the base theme and only targets dark mode',()=>{
 assert.ok(html.indexOf('memo-dark.css')<html.indexOf('glass-dark.css'));
 for(const rule of css.replace(/\/\*[\s\S]*?\*\//g,'').split('}')){
  const selector=rule.split('{').at(-2)?.trim();
  if(!selector||selector.startsWith('@'))continue;
  assert.match(selector,/data-theme-effective="dark"/);
 }
 assert.match(css,/prefers-reduced-transparency:reduce/);
 assert.match(css,/--doc-paper:#fff/);
});
test('dark surfaces retain readable text and menu contrast',()=>{
 for(const text of ['--ui-text','--ui-text-secondary','--ui-text-muted','--ui-text-hint']){
  for(const surface of ['--ui-bg','--ui-surface','--ui-surface-raised'])assert.ok(contrast(token(text),token(surface))>=4.5,`${text} on ${surface}`);
 }
 assert.ok(contrast('#ffffff',token('--ui-menu-open'))>=4.5);
});

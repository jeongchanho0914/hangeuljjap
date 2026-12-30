import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url);
const theme=await readFile(new URL('glass-theme.css',root),'utf8');
const memo=await readFile(new URL('memo-ui.css',root),'utf8');
const block=(s,pattern)=>{let a=[...s.matchAll(pattern)];assert.ok(a.length,`missing rule ${pattern}`);return a.at(-1)[1]};
const property=(s,name)=>{let m=s.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|white|black)(?=\\s*(?:;|$))`));assert.ok(m,`missing ${name}`);return m[1]};
function luminance(color){let c=color.toLowerCase();if(c==='white')c='#ffffff';if(c==='black')c='#000000';if(c.length===4)c='#'+[...c.slice(1)].map(x=>x+x).join('');const ch=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*ch[0]+.7152*ch[1]+.0722*ch[2]}
function contrast(fg,bg){const [a,b]=[luminance(fg),luminance(bg)];return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
function readable(fg,bg){assert.ok(contrast(fg,bg)>=4.5,`${fg} on ${bg} has ${contrast(fg,bg).toFixed(2)}:1 contrast`)}
test('muted and hint text remain legible over light editor surfaces',()=>{
 const vars=block(theme,/html:root,html:root\[data-theme-effective="dark"\],html:root\[data-theme-skin\]\[data-theme-effective\]\s*\{([^}]*)\}/g);
 for(const token of ['--ui-text-muted','--ui-text-hint','--ui-text-placeholder'])for(const bg of ['#e5efff','#e6e8ff','#f2f7ff','#ffffff'])readable(property(vars,token),bg);
 const status=block(theme,/#status-bar,:root\[data-theme-skin\] #status-bar\s*\{([^}]*)\}/g);for(const bg of ['#e5efff','#e6e8ff','#f2f7ff'])readable(property(status,'color'),bg);
});
test('selected and primary controls keep white text legible',()=>{
 const vars=block(theme,/html:root,html:root\[data-theme-effective="dark"\],html:root\[data-theme-skin\]\[data-theme-effective\]\s*\{([^}]*)\}/g);readable('#ffffff',property(vars,'--ui-menu-open'));readable('#ffffff',property(vars,'--accent-primary'));
 const combo=block(theme,/\.form-combo-dropdown \.form-combo-item\.selected\s*\{([^}]*)\}/g);readable(property(combo,'color'),property(combo,'background'));
 const primary=block(memo,/\.memo-primary\s*\{([^}]*)\}/g);readable(property(primary,'color'),property(primary,'background'));
 for(const re of [/\.dialog-btn-primary,\.dialog-btn\.dialog-btn-primary\s*\{([^}]*)\}/g,/\.dialog-btn-primary:not\(:disabled\):hover,\.dialog-btn\.dialog-btn-primary:not\(:disabled\):hover\s*\{([^}]*)\}/g]){const rule=block(theme,re),grad=rule.match(/linear-gradient\((#[0-9a-fA-F]{6}),(#[0-9a-fA-F]{6})\)/);assert.ok(grad);readable(property(rule,'color'),grad[1]);readable(property(rule,'color'),grad[2])}
});

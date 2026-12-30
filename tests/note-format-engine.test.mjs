import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root)))))});
const json=JSON.parse;
for(const kind of ['footnote','endnote']) test(`${kind} character formatting preserves text, other formatting and round trips`,()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();
 try {
  d.insertText(0,0,0,'BODY');const n=json(d[kind==='footnote'?'insertFootnote':'insertEndnote'](0,0,4));
  d.insertTextInFootnote(0,0,n.controlIdx,0,0,'A😀BCD');
  const args=[0,0,n.controlIdx,0],get=(p)=>json(d.getCharPropertiesInFootnote(...args,p));
  const before=json(d.getFootnoteInfo(0,0,n.controlIdx)).texts, fonts=get(0).fontFamilies;
  assert.equal(json(d.applyCharFormatInFootnote(...args,1,3,JSON.stringify({bold:true,fontSize:2300}))).ok,true);
  assert.equal(get(0).bold,false);assert.equal(get(1).bold,true);assert.equal(get(2).bold,true);assert.equal(get(3).bold,false);assert.equal(get(1).fontSize,2300);
  assert.deepEqual(json(d.getFootnoteInfo(0,0,n.controlIdx)).texts,before);
  assert.equal(json(d.applyCharFormatInFootnote(...args,2,4,JSON.stringify({fontLanguageChanges:{1:'Arial'}}))).ok,true);
  assert.equal(get(1).fontFamilies[1],fonts[1]);assert.equal(get(2).fontFamilies[1],'Arial');assert.equal(get(2).bold,true);assert.equal(get(3).bold,false);
  for(const fmt of ['Hwp','Hwpx']){const c=new engine.HwpDocument(d['export'+fmt]());try{const id=json(c.getControls()).find(x=>x.ctrlId===(kind==='footnote'?'fn':'en')).controlIndex;const read=p=>json(c.getCharPropertiesInFootnote(0,0,id,0,p));assert.deepEqual(json(c.getFootnoteInfo(0,0,id)).texts,before);assert.equal(read(1).bold,true);assert.equal(read(2).fontFamilies[1],'Arial');assert.equal(read(3).bold,false)}finally{c.free()}}
  const snapshot=d.saveSnapshot(),pre=d.exportHwp();d.applyCharFormatInFootnote(...args,0,1,JSON.stringify({bold:true}));d.restoreSnapshot(snapshot);assert.deepEqual(d.exportHwp(),pre);d.discardSnapshot(snapshot);
  const bytes=d.exportHwp();assert.throws(()=>d.applyCharFormatInFootnote(...args,3,999,JSON.stringify({bold:true})));assert.deepEqual(d.exportHwp(),bytes);
 }finally{d.free()}
});

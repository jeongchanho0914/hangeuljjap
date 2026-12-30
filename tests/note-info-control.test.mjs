import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url).pathname;
const source=await readFile(process.env.RHWP_JS??root+'rhwp.js');
const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const wasm=process.env.RHWP_WASM?await readFile(process.env.RHWP_WASM):Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))));
await engine.default({module_or_path:wasm});
for(const kind of ['Footnote','Endnote']){
 test(`${kind}: control characters, Unicode, multiple paragraphs, format, round-trip and snapshot`,()=>{
  const d=engine.HwpDocument.createEmpty();d.createBlankDocument();
  try{
   const {controlIdx:id}=JSON.parse(d['insert'+kind](0,0,0));
   const beforeInfo=JSON.parse(d.getFootnoteInfo(0,0,id));
   const beforePara=JSON.parse(d.getParaPropertiesInFootnote(0,0,id,0));
   const snap=d.saveSnapshot();
   assert.equal(JSON.parse(d.insertTextInFootnote(0,0,id,0,0,'a\tβ"\\🙂')).ok,true);
   assert.equal(JSON.parse(d.splitParagraphInFootnote(0,0,id,0,3)).ok,true);
   assert.equal(JSON.parse(d.insertTextInFootnote(0,0,id,1,0,'두번째')).ok,true);
   const expected=JSON.parse(d.getFootnoteInfo(0,0,id));
   assert.equal(expected.ok,true);assert.equal(expected.paraCount,2);
   assert.deepEqual(expected.texts,['a\tβ','두번째"\\🙂  ']);
   assert.equal(expected.totalTextLen,expected.texts.reduce((n,s)=>n+Array.from(s).length,0));
   assert.deepEqual(JSON.parse(d.getParaPropertiesInFootnote(0,0,id,0)),beforePara);
   for(const f of ['Hwp','Hwpx']){
    const c=new engine.HwpDocument(d['export'+f]());
    try {assert.deepEqual(JSON.parse(c.getFootnoteInfo(0,0,id)),expected)} finally {c.free()}
   }
   d.restoreSnapshot(snap);
   assert.deepEqual(JSON.parse(d.getFootnoteInfo(0,0,id)),beforeInfo);
   d.discardSnapshot(snap);
  }finally{d.free()}
 });
}

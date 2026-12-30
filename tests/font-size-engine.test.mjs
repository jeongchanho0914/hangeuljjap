import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {planFontLanguageRuns} from '../public/rhwp/font-language-runs.mjs';
const base=new URL('../public/rhwp/',import.meta.url);
const code=await readFile(new URL('assets/index-DgYYBpxg.js',base),'utf8');
const begin=code.indexOf('Xp=class{'),end=code.indexOf(';function Zp(',begin);
assert.ok(begin>=0&&end>begin);
const context=vm.createContext({
  __rhwpPlanFontLanguageRuns:planFontLanguageRuns,
  U:p=>p.parentParaIndex!==undefined,
  Ep:p=>p.cellPath?.length?p.cellPath.at(-1).cellParaIndex:p.cellParaIndex,
  wp:(p,para)=>JSON.stringify((p.cellPath?.length?p.cellPath:[{controlIndex:p.controlIndex,cellIndex:p.cellIndex,cellParaIndex:p.cellParaIndex}]).map((part,i,a)=>i===a.length-1?{...part,cellParaIndex:para}:{...part})),
  Ps:()=>false, Ms:class extends Error{}, Ns:class extends Error{},
});
vm.runInContext('var '+code.slice(begin,end)+';',context);
const source=await readFile(new URL('rhwp.js',base));const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
const wasm=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base)))));await engine.default({module_or_path:wasm});
function adapter(doc,failAt=Infinity){let applied=0;return {
  getParagraphLength:(...a)=>doc.getParagraphLength(...a),
  getCellParagraphLengthByPath:(...a)=>doc.getCellParagraphLengthByPath(...a),
  getCharShapeRuns:(...a)=>JSON.parse(doc.getCharShapeRuns(...a)),
  getCharShapeRunsInCellByPath:(...a)=>JSON.parse(doc.getCharShapeRunsInCellByPath(...a)),
  setCharShapeRuns:(s,p,start,end,runs)=>doc.setCharShapeRuns(s,p,start,end,JSON.stringify(runs)),
  setCharShapeRunsInCellByPath:(s,p,path,start,end,runs)=>doc.setCharShapeRunsInCellByPath(s,p,path,start,end,JSON.stringify(runs)),
  getCharPropertiesAt:(...a)=>JSON.parse(doc.getCharPropertiesAt(...a)),
  getCellCharPropertiesAtByPath:(...a)=>JSON.parse(doc.getCellCharPropertiesAtByPath(...a)),
  findOrCreateFontIdForLang:(...a)=>doc.findOrCreateFontIdForLang(...a),
  applyCharFormat:(...a)=>{if(++applied===failAt)throw Error('simulated apply failure');return doc.applyCharFormat(...a)},
  applyCharFormatInCellByPath:(...a)=>{if(++applied===failAt)throw Error('simulated apply failure');return doc.applyCharFormatInCellByPath(...a)},
  runInBatch:f=>f(),
};}
const names=(doc,para,offset)=>JSON.parse(doc.getCharPropertiesAt(0,para,offset)).fontFamilies;
const cellNames=(doc,para,path,offset)=>JSON.parse(doc.getCellCharPropertiesAtByPath(0,para,path,offset)).fontFamilies;
const ids=(doc,arr)=>arr.map((name,i)=>doc.findOrCreateFontIdForLang(i,name));
function blank(){const d=engine.HwpDocument.createEmpty();d.createBlankDocument();return d}
function bodyFixture(){const d=blank();d.insertText(0,0,0,'abcdefghij');d.splitParagraph(0,0,5);const altered=[...names(d,0,0)];altered[2]='Arial';d.findOrCreateFontId('Arial');d.applyCharFormat(0,0,2,5,JSON.stringify({fontIds:ids(d,altered)}));d.applyCharFormat(0,1,0,3,JSON.stringify({fontIds:ids(d,altered)}));return d}
function startBody(){return {sectionIndex:0,paragraphIndex:0,charOffset:0}}
function endBody(){return {sectionIndex:0,paragraphIndex:1,charOffset:5}}
function props(){return {fontIds:[0,0,0,0,0,0,0],fontLanguageChanges:{1:'Times New Roman'}}}
const bodyViews=d=>[names(d,0,0),names(d,0,2),names(d,1,0),names(d,1,3)];
const expected=before=>before.map(row=>row.map((name,i)=>i===1?'Times New Roman':name));

test('actual dialog formatting command preserves other fonts across runs and paragraphs; undo/redo and HWP/HWPX preserve results',()=>{
 const d=bodyFixture();try{
  const before=bodyViews(d),command=new context.Xp(startBody(),endBody(),props()),a=adapter(d);
  command.execute(a);const after=expected(before);assert.deepEqual(bodyViews(d),after);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(bodyViews(copy),after)}finally{copy.free()}}
  command.undo(a);assert.deepEqual(bodyViews(d),before);command.execute(a);assert.deepEqual(bodyViews(d),after);
 }finally{d.free()}
});

test('failed formatting of a later run restores the earlier runs',()=>{
 const d=bodyFixture();try{const before=bodyViews(d),command=new context.Xp(startBody(),endBody(),props());
  assert.throws(()=>command.execute(adapter(d,2)));assert.deepEqual(bodyViews(d),before);
 }finally{d.free()}
});

test('table-cell mixed formats preserve untouched fonts with undo and HWP/HWPX roundtrips',()=>{
 const d=blank();try{
  const result=JSON.parse(d.createTable(0,0,0,1,1));assert.equal(result.ok,true);
  const para=result.paraIdx,control=result.controlIdx,path=JSON.stringify([{controlIndex:control,cellIndex:0,cellParaIndex:0}]);
  d.insertTextInCell(0,para,control,0,0,0,'abcdefghij');const altered=[...cellNames(d,para,path,0)];altered[2]='Arial';d.findOrCreateFontId('Arial');
  d.applyCharFormatInCellByPath(0,para,path,5,10,JSON.stringify({fontIds:ids(d,altered)}));
  const before=[cellNames(d,para,path,0),cellNames(d,para,path,5)];
  const cursor=offset=>({sectionIndex:0,parentParaIndex:para,controlIndex:control,cellIndex:0,cellParaIndex:0,charOffset:offset});
  const command=new context.Xp(cursor(0),cursor(10),props()),a=adapter(d);command.execute(a);const after=expected(before);
  const view=doc=>[cellNames(doc,para,path,0),cellNames(doc,para,path,5)];assert.deepEqual(view(d),after);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(view(copy),after)}finally{copy.free()}}
  command.undo(a);assert.deepEqual(view(d),before);command.execute(a);assert.deepEqual(view(d),after);
 }finally{d.free()}
});

test('cross-section and cross-cell formatting is rejected before any modification',()=>{
 let calls=0;const fake={getCharPropertiesAt(){calls++;throw Error('unexpected')}};
 assert.throws(()=>planFontLanguageRuns(fake,{sectionIndex:0,charOffset:0},{sectionIndex:1,charOffset:1},[],{1:'Arial'}),/다른 구역/);
 const cursor=(cellIndex)=>({sectionIndex:0,parentParaIndex:0,controlIndex:0,cellIndex,cellParaIndex:0,charOffset:0});
 assert.throws(()=>planFontLanguageRuns(fake,cursor(0),cursor(1),[],{1:'Arial'}),/다른 표 셀/);assert.equal(calls,0);
});

test('multiple paragraphs in one cell preserve individual language fonts',()=>{
 const d=blank();try{
  const {paraIdx:para,controlIdx:control}=JSON.parse(d.createTable(0,0,0,1,1));
  d.insertTextInCell(0,para,control,0,0,0,'abcdefghij');d.splitParagraphInCell(0,para,control,0,0,5);
  const path=i=>JSON.stringify([{controlIndex:control,cellIndex:0,cellParaIndex:i}]);
  const alternate=[...cellNames(d,para,path(1),0)];alternate[2]='Arial';d.findOrCreateFontId('Arial');
  d.applyCharFormatInCellByPath(0,para,path(1),0,5,JSON.stringify({fontIds:ids(d,alternate)}));
  const view=doc=>[cellNames(doc,para,path(0),0),cellNames(doc,para,path(1),0)],before=view(d);
  const cursor=(paragraph,offset)=>({sectionIndex:0,parentParaIndex:para,controlIndex:control,cellIndex:0,cellParaIndex:paragraph,charOffset:offset});
  const command=new context.Xp(cursor(0,0),cursor(1,5),props()),a=adapter(d);command.execute(a);const after=expected(before);assert.deepEqual(view(d),after);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(view(copy),after)}finally{copy.free()}}
  command.undo(a);assert.deepEqual(view(d),before);
 }finally{d.free()}
});

test('existing HWP mixed formatting survives language changes, undo and both export formats',{skip:!process.env.HWP_TEST_FIXTURE},async()=>{
 const d=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));try{
  assert.ok(d.getParagraphLength(0,2)>=4&&d.getParagraphLength(0,3)>=3);
  const alternate=[...names(d,2,0)];alternate[2]='Arial';d.findOrCreateFontId('Arial');
  d.applyCharFormat(0,2,2,4,JSON.stringify({fontIds:ids(d,alternate)}));
  const view=doc=>[names(doc,2,0),names(doc,2,2),names(doc,3,0)],before=view(d);
  const command=new context.Xp({sectionIndex:0,paragraphIndex:2,charOffset:0},{sectionIndex:0,paragraphIndex:3,charOffset:3},props()),a=adapter(d);
  command.execute(a);const after=expected(before);assert.deepEqual(view(d),after);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(view(copy),after)}finally{copy.free()}}
  command.undo(a);assert.deepEqual(view(d),before);
 }finally{d.free()}
});

test('different nested cells and invalid positions are rejected before changing formatting',()=>{
 let touched=false;const fake={getCharPropertiesAt(){touched=true},getCellCharPropertiesAtByPath(){touched=true}};
 const position=(offset)=>({sectionIndex:0,parentParaIndex:0,charOffset:offset,cellPath:[{controlIndex:0,cellIndex:0,cellParaIndex:0},{controlIndex:0,cellIndex:0,cellParaIndex:0}]});
 const other=position(1);other.cellPath[1].cellIndex=1;
 assert.throws(()=>planFontLanguageRuns(fake,position(0),other,[],{1:'Arial'}),/서로 다른 표 셀/);
 assert.throws(()=>planFontLanguageRuns(fake,{sectionIndex:0,charOffset:0},{sectionIndex:0,charOffset:1},[],{1:'Arial'}),/본문 범위/);
 assert.equal(touched,false);
});

test('nested table mixed font runs preserve all other languages, save, undo and redo',()=>{
 const d=blank();try{
  const table=JSON.parse(d.createTable(0,0,0,1,1));d.insertTextInCell(0,table.paraIdx,table.controlIdx,0,0,0,'outer');
  const root=[{controlIndex:table.controlIdx,cellIndex:0,cellParaIndex:0}],nested=JSON.parse(d.createTableInCellByPath(0,table.paraIdx,JSON.stringify(root),2,JSON.stringify({rowCount:1,colCount:1})));
  const path=JSON.stringify(nested.cellPath);d.insertTextInCellByPath(0,table.paraIdx,path,0,'abcdefgh');
  const alternate=[...cellNames(d,table.paraIdx,path,0)];alternate[2]='Arial';d.applyCharFormatInCellByPath(0,table.paraIdx,path,4,8,JSON.stringify({fontIds:ids(d,alternate)}));
  const view=doc=>[cellNames(doc,table.paraIdx,path,0),cellNames(doc,table.paraIdx,path,4)],before=view(d),pathObj=nested.cellPath;
  const position=offset=>({sectionIndex:0,parentParaIndex:table.paraIdx,controlIndex:pathObj[0].controlIndex,cellIndex:pathObj[0].cellIndex,cellParaIndex:0,cellPath:pathObj,charOffset:offset});
  const command=new context.Xp(position(0),position(8),props()),adapterForDoc=adapter(d);command.execute(adapterForDoc);assert.deepEqual(view(d),expected(before));
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(view(copy),expected(before))}finally{copy.free()}}
  command.undo(adapterForDoc);assert.deepEqual(view(d),before);command.execute(adapterForDoc);assert.deepEqual(view(d),expected(before));
 }finally{d.free()}
});

test('nested table selection across paragraphs respects offsets, undo, redo and both file formats',()=>{
 const d=blank();try{
  const table=JSON.parse(d.createTable(0,0,0,1,1));d.insertTextInCell(0,table.paraIdx,table.controlIdx,0,0,0,'outer');
  const root=[{controlIndex:table.controlIdx,cellIndex:0,cellParaIndex:0}],nested=JSON.parse(d.createTableInCellByPath(0,table.paraIdx,JSON.stringify(root),2,JSON.stringify({rowCount:1,colCount:1})));
  const path=i=>JSON.stringify(nested.cellPath.map((part,j,a)=>j===a.length-1?{...part,cellParaIndex:i}:part));
  d.insertTextInCellByPath(0,table.paraIdx,path(0),0,'abcdefghij');
  d.splitParagraphInCellByPath(0,table.paraIdx,path(0),5);
  const view=doc=>[cellNames(doc,table.paraIdx,path(0),3),cellNames(doc,table.paraIdx,path(0),4),cellNames(doc,table.paraIdx,path(1),1),cellNames(doc,table.paraIdx,path(1),2)];
  const before=view(d),position=(paragraph,charOffset)=>({sectionIndex:0,parentParaIndex:table.paraIdx,cellPath:JSON.parse(path(paragraph)),charOffset});
  const command=new context.Xp(position(0,4),position(1,2),props()),a=adapter(d);command.execute(a);
  const after=[before[0],expected([before[1]])[0],expected([before[2]])[0],before[3]];assert.deepEqual(view(d),after);
  for(const type of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(d[`export${type}`]());try{assert.deepEqual(view(copy),after)}finally{copy.free()}}
  command.undo(a);assert.deepEqual(view(d),before);command.execute(a);assert.deepEqual(view(d),after);
 }finally{d.free()}
});

test('invalid nested paragraph order is rejected before formatting',()=>{
 let touched=false;const fake={getCellCharPropertiesAtByPath(){touched=true}};
 const p=(paragraph,charOffset)=>({sectionIndex:0,parentParaIndex:0,charOffset,cellPath:[{controlIndex:0,cellIndex:0,cellParaIndex:0},{controlIndex:0,cellIndex:0,cellParaIndex:paragraph}]});
 assert.throws(()=>planFontLanguageRuns(fake,p(1,0),p(0,4),[],{1:'Arial'}),/표 셀 범위/);
 assert.throws(()=>planFontLanguageRuns(fake,p(0,4),p(0,2),[],{1:'Arial'}),/표 셀 범위/);
 assert.equal(touched,false);
});

test('nested multi-paragraph font failure restores previously changed runs',()=>{
 const d=blank();try{
  const table=JSON.parse(d.createTable(0,0,0,1,1));d.insertTextInCell(0,table.paraIdx,table.controlIdx,0,0,0,'outer');
  const root=[{controlIndex:table.controlIdx,cellIndex:0,cellParaIndex:0}],nested=JSON.parse(d.createTableInCellByPath(0,table.paraIdx,JSON.stringify(root),2,JSON.stringify({rowCount:1,colCount:1})));
  const path=i=>JSON.stringify(nested.cellPath.map((part,j,a)=>j===a.length-1?{...part,cellParaIndex:i}:part));
  d.insertTextInCellByPath(0,table.paraIdx,path(0),0,'abcdefghij');d.splitParagraphInCellByPath(0,table.paraIdx,path(0),5);
  const view=doc=>[cellNames(doc,table.paraIdx,path(0),3),cellNames(doc,table.paraIdx,path(0),4),cellNames(doc,table.paraIdx,path(1),0),cellNames(doc,table.paraIdx,path(1),2)];
  const before=view(d),position=(paragraph,charOffset)=>({sectionIndex:0,parentParaIndex:table.paraIdx,cellPath:JSON.parse(path(paragraph)),charOffset});
  const command=new context.Xp(position(0,4),position(1,2),props());assert.throws(()=>command.execute(adapter(d,2)));assert.deepEqual(view(d),before);
 }finally{d.free()}
});

test('font size applies to selected Korean across body paragraphs and survives undo redo HWP HWPX',()=>{
 const d=blank();try{d.insertText(0,0,0,'가나다라마한글');d.splitParagraph(0,0,4);const size=(doc,p,i)=>JSON.parse(doc.getCharPropertiesAt(0,p,i)).fontSize;
 const before=[size(d,0,0),size(d,0,1),size(d,1,0),size(d,1,2)],a=adapter(d),command=new context.Xp({sectionIndex:0,paragraphIndex:0,charOffset:1},{sectionIndex:0,paragraphIndex:1,charOffset:2},{fontSize:2200});
 command.execute(a);const view=doc=>[size(doc,0,0),size(doc,0,1),size(doc,1,0),size(doc,1,2)];assert.deepEqual(view(d),[before[0],2200,2200,before[3]]);
 for(const fmt of ['Hwp','Hwpx']){const reopened=new engine.HwpDocument(d['export'+fmt]());try{assert.deepEqual(view(reopened),[before[0],2200,2200,before[3]])}finally{reopened.free()}}
 command.undo(a);assert.deepEqual(view(d),before);command.execute(a);assert.deepEqual(view(d),[before[0],2200,2200,before[3]])
 }finally{d.free()}
});

test('font size applies across Korean table-cell paragraphs and survives undo HWP HWPX',()=>{
 const d=blank();try{const {paraIdx:p,controlIdx:c}=JSON.parse(d.createTable(0,0,0,1,1));d.insertTextInCell(0,p,c,0,0,0,'가나다라마한글');d.splitParagraphInCell(0,p,c,0,0,4);const path=i=>JSON.stringify([{controlIndex:c,cellIndex:0,cellParaIndex:i}]);const size=(doc,i,o)=>JSON.parse(doc.getCellCharPropertiesAtByPath(0,p,path(i),o)).fontSize;
 const view=doc=>[size(doc,0,0),size(doc,0,1),size(doc,1,0),size(doc,1,2)],before=view(d),cursor=(i,o)=>({sectionIndex:0,parentParaIndex:p,controlIndex:c,cellIndex:0,cellParaIndex:i,charOffset:o}),a=adapter(d),command=new context.Xp(cursor(0,1),cursor(1,2),{fontSize:1700});command.execute(a);assert.deepEqual(view(d),[before[0],1700,1700,before[3]]);
 for(const fmt of ['Hwp','Hwpx']){const reopened=new engine.HwpDocument(d['export'+fmt]());try{assert.deepEqual(view(reopened),[before[0],1700,1700,before[3]])}finally{reopened.free()}}command.undo(a);assert.deepEqual(view(d),before);command.execute(a);assert.deepEqual(view(d),[before[0],1700,1700,before[3]])
 }finally{d.free()}
});

test('pending font size styles subsequently inserted Korean characters in normal and composition-aware paths',()=>{
 const from=code.indexOf('stagePendingCharShape(e){'),to=code.indexOf('applyCharFormatToCellBlock(e,t){',from);assert(from>=0&&to>from);
 for(const composing of [false,true]){const d=blank();try{let pos={sectionIndex:0,paragraphIndex:0,charOffset:0};const script='({'+code.slice(from,to).replaceAll('}getPendingCharShape()', '},getPendingCharShape()').replaceAll('}applyPendingCharShapeToRange(', '},applyPendingCharShapeToRange(').replaceAll('}advancePendingCharShapeAnchor(', '},advancePendingCharShapeAnchor(').replace(/}\s*$/, '}})');const sandbox={zm:{comparePositions:(a,b)=>JSON.stringify(a)===JSON.stringify(b)?0:1},Bp:(_bridge,p,start,end,props)=>d.applyCharFormat(p.sectionIndex,p.paragraphIndex,start,end,JSON.stringify(props))};const h=vm.runInNewContext(script,sandbox);h.cursor={getPosition:()=>({...pos}),isInHeaderFooter:()=>false,isInFootnote:()=>false};h.wasm={logicalToTextOffset:(_s,_p,o)=>o};h.compositionBodyLogical=composing;h.stagePendingCharShape({fontSize:2300});d.insertText(0,0,0,'한');h.applyPendingCharShapeToRange({...pos},1);assert.equal(JSON.parse(d.getCharPropertiesAt(0,0,0)).fontSize,2300)}finally{d.free()}}
});

test('real HWP body Korean selection font size survives HWP HWPX and undo',{skip:!process.env.HWP_TEST_FIXTURE},async()=>{const d=new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));try{let p=-1;for(let i=0;i<d.getParagraphCount(0);i++)if(d.getParagraphLength(0,i)>=4){p=i;break}assert(p>=0);const size=doc=>[0,1,2,3].map(i=>JSON.parse(doc.getCharPropertiesAt(0,p,i)).fontSize),before=size(d),a=adapter(d),command=new context.Xp({sectionIndex:0,paragraphIndex:p,charOffset:1},{sectionIndex:0,paragraphIndex:p,charOffset:3},{fontSize:1900});command.execute(a);const expected=[before[0],1900,1900,before[3]];assert.deepEqual(size(d),expected);for(const fmt of ['Hwp','Hwpx']){const reopened=new engine.HwpDocument(d['export'+fmt]());try{assert.deepEqual(size(reopened),expected)}finally{reopened.free()}}command.undo(a);assert.deepEqual(size(d),before)}finally{d.free()}});

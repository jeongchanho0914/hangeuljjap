import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
const start=bundle.indexOf('var MO=class{'),end=bundle.indexOf(';function NO(',start);
assert.ok(start>=0 && end>start,'character formatting dialog exists in the actual bundle');
const context=vm.createContext({});
vm.runInContext(bundle.slice(start,end)+';',context);

function dialog() {
  const d=new context.MO(null,null);
  d.props={fontSize:1000,fontFamilies:Array(7).fill('Test'),ratios:[100,90,95,100,100,100,100],spacings:[0,1,2,0,0,0,0],relativeSizes:[100,90,100,100,100,100,100],charOffsets:[0,2,0,0,0,0,0],shadowOffsetX:0,shadowOffsetY:0};
  d.initialProps=JSON.parse(JSON.stringify(d.props));
  d.fontSelect={value:'Test'};
  d.langInputs=Object.fromEntries(['cs-ratio','cs-spacing','cs-relative-size','cs-char-offset'].map(id=>[id,{value:''}]));
  d.updateLangFields();
  const input=value=>({value:String(value)});
  d.baseSizeInput=input('10');d.attrBtns=Object.fromEntries(['bold','italic','underline','strikethrough','outline','shadow','superscript','subscript'].map(id=>[id,{classList:{contains:()=>false}}]));
  d.textColorInput=input('#000000');d.shadeColorInput=input('#ffffff');
  d.shadowRadios=[{checked:true},{checked:false},{checked:false}];d.shadowColorInput=input('#b2b2b2');d.shadowXInput=input('0');d.shadowYInput=input('0');
  d.ulPosSelect=input('None');d.ulShapeSelect=input('0');d.ulColorInput=input('#000000');d.strikeShapeSelect=input('0');d.strikeColorInput=input('#000000');
  d.outlineTypeSelect=input('0');d.emphasisSelect=input('0');d.kerningCheckbox={checked:false};
  d.borderTypeSelect=input('0');d.borderWidthSelect=input('0');d.borderColorInput=input('#000000');
  d.faceColorSelect=input('none');d.faceColorPicker=input('#ffffff');d.patColorInput=input('#000000');d.patShapeSelect=input('0');
  return d;
}

test('opening and accepting does not change language-specific settings or effects',()=>{
  const d=dialog(); assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{});
});
test('changing one representative field preserves other language-specific settings',()=>{
  const d=dialog(); d.langInputs['cs-ratio'].value='110';
  const result=JSON.parse(JSON.stringify(d.collectMods()));
  assert.deepEqual(result,{ratios:Array(7).fill(110)});
  assert.deepEqual([...d.props.spacings],[0,1,2,0,0,0,0]);
});
test('changing a particular language does not overwrite the remaining languages',()=>{
  const d=dialog(); d.currentLang=2;d.updateLangFields();d.langInputs['cs-spacing'].value='-3';
  const result=JSON.parse(JSON.stringify(d.collectMods()));
  assert.deepEqual(result,{spacings:[0,-3,2,0,0,0,0]});
});
test('changes to unrelated font settings do not change outline or shadow',()=>{
  const d=dialog(); d.baseSizeInput.value='12';
  assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{fontSize:1200});
});
test('zero shadow offset is displayed instead of replaced by default',()=>{
  const d=dialog();
  assert.match(bundle,/this\.shadowXInput\.value=String\(e\.shadowOffsetX\?\?10\)/);
  assert.match(bundle,/this\.shadowYInput\.value=String\(e\.shadowOffsetY\?\?10\)/);
  assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{});
});
test('changing language tabs without editing preserves each language value',()=>{
  const d=dialog(); d.saveLangFields(); d.currentLang=2;d.updateLangFields();
  assert.equal(d.langInputs['cs-ratio'].value,'90');
  d.saveLangFields();d.currentLang=0;d.updateLangFields();
  assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{});
});

test('font changes remain pending after switching languages and apply only to the selected language',()=>{
  const d=dialog();
  d.props.fontFamilies=['Korean','English','Chinese','Japanese','Other','Symbol','User'];
  d.initialProps.fontFamilies=[...d.props.fontFamilies];
  d.wasm={findOrCreateFontId:()=>0,findOrCreateFontIdForLang:(i,name)=>`${i}:${name}`};
  // IDs returned by the real engine are nonnegative integers.
  let requested=[];d.wasm.findOrCreateFontIdForLang=(i,name)=>{requested.push([i,name]);return 100+i};
  d.currentLang=2;d.updateLangFields();
  d.fontSelect.value='Arial';d.saveLangFields();
  d.currentLang=3;d.updateLangFields();d.currentLang=2;d.updateLangFields();
  assert.equal(d.fontSelect.value,'Arial');
  const result=JSON.parse(JSON.stringify(d.collectMods()));
  assert.deepEqual(result.fontIds,[100,101,102,103,104,105,106]);
  assert.deepEqual(requested,[[0,'Korean'],[1,'Arial'],[2,'Chinese'],[3,'Japanese'],[4,'Other'],[5,'Symbol'],[6,'User']]);
});

test('representative font selection applies to each language and survives switching',()=>{
  const d=dialog();let requested=[];
  d.wasm={findOrCreateFontId:()=>0,findOrCreateFontIdForLang:(i,name)=>{requested.push(name);return i}};
  d.fontSelect.value='Arial';d.saveLangFields();
  d.currentLang=4;d.updateLangFields();assert.equal(d.fontSelect.value,'Arial');
  const result=JSON.parse(JSON.stringify(d.collectMods()));
  assert.deepEqual(result.fontIds,[0,1,2,3,4,5,6]);assert.deepEqual(requested,Array(7).fill('Arial'));
});

test('restoring the original font cancels the change',()=>{
  const d=dialog();d.wasm={findOrCreateFontId:()=>assert.fail('unchanged fonts do not register')};
  d.fontSelect.value='Arial';d.saveLangFields();d.fontSelect.value='Test';d.saveLangFields();
  assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{});
});

test('missing language fonts cannot silently overwrite other language selections',()=>{
  const d=dialog();d.props.fontFamilies=['Test'];d.currentLang=2;d.fontBaseline='Test';d.fontSelect.value='Arial';
  assert.throws(()=>d.saveLangFields(),/다른 언어의 글꼴 정보를 확인할 수 없어/);
});

const loadEngine=async()=>{
  const base=new URL('../public/rhwp/',import.meta.url);
  const source=await readFile(new URL('rhwp.js',base));
  const engine=await import('data:text/javascript;base64,'+source.toString('base64'));
  const bytes=Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base)))));
  await engine.default({module_or_path:bytes});return engine;
};

for(const kind of ['blank','fixture'])test(`language-specific fonts survive a real ${kind} HWP export and reopen`,{skip:kind==='fixture'&&!process.env.HWP_TEST_FIXTURE},async()=>{
  const engine=await loadEngine();
  const document=kind==='blank'?engine.HwpDocument.createEmpty():new engine.HwpDocument(await readFile(process.env.HWP_TEST_FIXTURE));
  try{
    if(kind==='blank')document.insertText(0,0,0,'Test 가나다');
    const before=JSON.parse(document.getCharPropertiesAt(0,0,0));
    const d=dialog();d.wasm=document;d.props=JSON.parse(JSON.stringify(before));d.initialProps=JSON.parse(JSON.stringify(before));
    d.currentLang=2;d.updateLangFields();d.fontSelect.value='Arial';d.saveLangFields();
    d.currentLang=3;d.updateLangFields();d.currentLang=2;d.updateLangFields();assert.equal(d.fontSelect.value,'Arial');
    const mods=d.collectMods();assert.equal(mods.fontIds.length,7);assert.ok(mods.fontIds.every(id=>Number.isInteger(id)&&id>=0));
    document.applyCharFormat(0,0,0,2,JSON.stringify({fontIds:mods.fontIds}));
    const after=JSON.parse(document.getCharPropertiesAt(0,0,0)).fontFamilies;
    const expected=[...before.fontFamilies];expected[1]='Arial';assert.deepEqual(after,expected);
    const reopened=new engine.HwpDocument(document.exportHwp());
    try{assert.deepEqual(JSON.parse(reopened.getCharPropertiesAt(0,0,0)).fontFamilies,expected)}finally{reopened.free()}
  }finally{document.free()}
});

test('reverting one language while changing another does not flatten its mixed formatting',()=>{
 const d=dialog();d.wasm={findOrCreateFontId:()=>0,findOrCreateFontIdForLang:(i)=>i};
 d.currentLang=1;d.updateLangFields();d.fontSelect.value='Arial';d.saveLangFields();d.fontSelect.value='Test';d.saveLangFields();
 d.currentLang=2;d.updateLangFields();d.fontSelect.value='Times New Roman';
 const mods=JSON.parse(JSON.stringify(d.collectMods()));assert.deepEqual(mods.fontLanguageChanges,{'1':'Times New Roman'});
});

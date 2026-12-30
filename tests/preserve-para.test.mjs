import {readFile} from 'node:fs/promises';import vm from 'node:vm';import test from 'node:test';import assert from 'node:assert/strict';import {preserveUnchangedParagraphFields} from '../public/rhwp/preserve-para.mjs';
const root=new URL('../public/rhwp/',import.meta.url);const e=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',root))).toString('base64'));await e.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(new URL('assets/'+x,root))))) });
const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8');let start=bundle.indexOf('var ek=class{'),end=bundle.indexOf('};function W(',start);let a=bundle.indexOf('function JO('),b=bundle.indexOf('var ek=class{',a);const scope=vm.createContext({__rhwpPreserveUnchangedParagraphFields:preserveUnchangedParagraphFields});vm.runInContext('var qO=100;'+bundle.slice(a,b)+bundle.slice(start,end+2),scope);
function make(){let doc=e.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'text');doc.applyParaFormat(0,0,JSON.stringify({marginLeft:515,marginRight:235,indent:125,spacingBefore:215,spacingAfter:345,borderSpacing:[141,283,425,567]}));let p=JSON.parse(doc.getParaPropertiesAt(0,0));const d=new scope.ek(null,null);d.initialProps=p;d.props=p;d.getSelectedAlignment=()=>p.alignment||'justify';const inp=v=>({value:String(v)}),pt=n=>(n*72/96).toFixed(1), cb=checked=>({checked:!!checked});d.marginLeftInput=inp(pt(p.marginLeft));d.marginRightInput=inp(pt(p.marginRight));d.indentInput=inp(pt(Math.abs(p.indent)));d.firstLineRadios=[{value:'none',checked:!p.indent},{value:'indent',checked:p.indent>0},{value:'hanging',checked:p.indent<0}];d.lineSpacingTypeSelect=inp(p.lineSpacingType);d.lineSpacingInput=inp(p.lineSpacingType==='Percent'?p.lineSpacing:pt(p.lineSpacing));d.spacingBeforeInput=inp(pt(p.spacingBefore));d.spacingAfterInput=inp(pt(p.spacingAfter));d.headTypeRadios=[{value:p.headType??'None',checked:true}];d.paraLevelSelect=inp(p.paraLevel??0);for(const k of ['widowOrphan','keepWithNext','keepLines','pageBreakBefore','fontLineHeight','singleLine','autoSpaceKrEn','autoSpaceKrNum'])d[k+'Cb']=cb(p[k]);d.verticalAlignSelect=inp(p.verticalAlign??0);d.koreanBreakSelect=inp(p.koreanBreakUnit??0);d.englishBreakSelect=inp(p.englishBreakUnit??0);d.tabResult={tabAutoLeftCb:cb(p.tabAutoLeft),tabAutoRightCb:cb(p.tabAutoRight)};d.tabState.currentTabStops=p.tabStops??[];for(const key of ['left','right','top','bottom'])d.borderStates[key]=p['border'+key[0].toUpperCase()+key.slice(1)]??{type:0,width:0,color:'#000000'};let sp=p.borderSpacing??[0,0,0,0],mm=n=>(n/(7200/25.4)).toFixed(2);d.borderResult={bgFillSelect:inp(p.fillType??'none'),bgFillPicker:inp(p.fillColor??'#ffffff'),bgPatColorInput:inp(p.patternColor??'#000000'),bgPatShapeSelect:inp(p.patternType??-1),bdSpacingInputs:[inp(mm(sp[0])),inp(mm(sp[2])),inp(mm(sp[1])),inp(mm(sp[3]))],bdConnectCb:cb(p.borderConnect),bdIgnoreMarginCb:cb(p.borderIgnoreMargin)};
return {doc,d,p};}
const fmt=x=>Object.fromEntries(['marginLeft','marginRight','indent','spacingBefore','spacingAfter','borderSpacing'].map(k=>[k,x[k]]));
const plain=x=>JSON.parse(JSON.stringify(x));
test('opening and accepting preserves fractional paragraph spacing and borders',()=>{const {doc,d,p}=make();try{const original=plain(d.collectMods());assert.ok(Object.keys(original).length>0,'reproduces the existing defect');assert.deepEqual(plain(preserveUnchangedParagraphFields(d,original)),{});}finally{doc.free()}});
test('changing alignment preserves unrelated spacing through HWP and HWPX',()=>{const {doc,d,p}=make();try{d.getSelectedAlignment=()=>p.alignment==='left'?'right':'left';let mods=preserveUnchangedParagraphFields(d,plain(d.collectMods()));assert.deepEqual(Object.keys(mods),['alignment']);doc.applyParaFormat(0,0,JSON.stringify(mods));for(const type of ['Hwp','Hwpx']){let copy=new e.HwpDocument(doc['export'+type]());try{assert.deepEqual(fmt(JSON.parse(copy.getParaPropertiesAt(0,0))),fmt(p));}finally{copy.free()}}}finally{doc.free()}});
test('changing one border spacing keeps other border values exactly',()=>{const {doc,d,p}=make();try{d.borderResult.bdSpacingInputs[2].value='1.20';const mods=preserveUnchangedParagraphFields(d,plain(d.collectMods()));assert.deepEqual(mods.borderSpacing,[p.borderSpacing[0],340,p.borderSpacing[2],p.borderSpacing[3]]);}finally{doc.free()}});
test('setting zero percent line spacing is a valid edit',()=>{const {doc,d}=make();try{d.lineSpacingInput.value='0';const mods=preserveUnchangedParagraphFields(d,plain(d.collectMods()));assert.equal(mods.lineSpacing,0);doc.applyParaFormat(0,0,JSON.stringify(mods));assert.equal(JSON.parse(doc.getParaPropertiesAt(0,0)).lineSpacing,0);}finally{doc.free()}});
test('intentional margin change is retained and unrelated fields are preserved',()=>{const {doc,d}=make();try{d.marginLeftInput.value='4.0';const mods=preserveUnchangedParagraphFields(d,plain(d.collectMods()));assert.deepEqual(mods,{marginLeft:800});}finally{doc.free()}});

test('actual paragraph dialog confirm closes without applying untouched fields',()=>{
 const {doc,d}=make();try{
  let applied=0,hidden=0;d.onApply=()=>applied++;d.hide=()=>hidden++;
  d.handleOk();assert.equal(applied,0);assert.equal(hidden,1);
 }finally{doc.free()}
});

test('actual paragraph dialog applies edited zero spacing and preserves other values in HWP and HWPX',()=>{
 const {doc,d,p}=make();try{
  let changed,hidden=0;d.lineSpacingInput.value='0';d.onApply=mods=>{changed=plain(mods);doc.applyParaFormat(0,0,JSON.stringify(mods))};d.hide=()=>hidden++;
  d.handleOk();assert.deepEqual(changed,{lineSpacing:0});assert.equal(hidden,1);
  for(const type of ['Hwp','Hwpx']){
   let copy=new e.HwpDocument(doc['export'+type]());try{const props=JSON.parse(copy.getParaPropertiesAt(0,0));assert.equal(props.lineSpacing,0);assert.deepEqual(fmt(props),fmt(p))}finally{copy.free()}
  }
 }finally{doc.free()}
});

test('actual paragraph dialog applies an intentional text alignment change',()=>{
 const {doc,d,p}=make();try{
  let changed;d.getSelectedAlignment=()=>p.alignment==='left'?'right':'left';d.onApply=mods=>changed=plain(mods);d.hide=()=>{};
  d.handleOk();assert.deepEqual(Object.keys(changed),['alignment']);
 }finally{doc.free()}
});

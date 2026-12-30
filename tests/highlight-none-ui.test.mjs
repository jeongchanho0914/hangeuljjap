import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
function segment(start,end){const a=bundle.indexOf(start),b=bundle.indexOf(end,a);assert.ok(a>=0&&b>a,`missing ${start}`);return bundle.slice(a,b)}
const gb=segment('function gb(e){','var _b=class{');
const registration=segment('n.on(`highlight-pick`,e=>','),n.on(`highlight-pen-exit`')+')';
const pen=segment('setHighlightPen(e){','updateViewportOverlayPositions(){');
const apply=segment('applyCharFormat(e){','applyCharFormatInHeaderFooterSelection(e){');
function setup(){
 const handlers={},events=[],calls=[],styles={},alerts=[];
 const bus={on:(name,fn)=>handlers[name]=fn,emit:(...x)=>events.push(x)};
 const context=vm.createContext({encodeURIComponent,alert:x=>alerts.push(x),Mm:{},Xp:{},__rhwpMakeCharFormatCommand:(_a,_b,start,end,payload)=>({start,end,payload})});
 const C=vm.runInContext(gb+'\nclass C{register(n){'+registration+'}'+pen+apply+'};C',context);
 const x=new C();Object.assign(x,{active:true,editMode:'edit',eventBus:bus,highlightPenColor:null,selection:null,headerSelection:null,block:null,
  cursor:{footnote:false,header:false,selected:false,isInFootnote(){return this.footnote},isInHeaderFooter(){return this.header},hasSelection(){return this.selected},clearSelection(){this.selected=false;calls.push('clear')}},
  container:{classList:{toggle:(...x)=>calls.push(['toggle',...x])},style:{setProperty:(k,v)=>styles[k]=v,removeProperty:k=>delete styles[k]}},
  getNonEmptySelection(){return this.selection},getNonEmptyHeaderFooterSelection(){return this.headerSelection},getSelectedCellBlock(){return this.block},
  focusTextarea(){calls.push('focus')},applyCharFormatInHeaderFooterSelection(v){calls.push(['header',v])},applyCharFormatToCellBlock(b,v){calls.push(['cell',b,v])},
  executeOperation(v){calls.push(['operation',v])},stagePendingCharShape(v){calls.push(['pending',v])}
 });x.register(bus);return {x,handlers,events,calls,styles,alerts};
}
test('existing body selection sends none to the formatting command',()=>{const {x,handlers,calls}=setup();x.selection={start:{p:0},end:{p:1}};handlers['highlight-pick']('none');const item=calls.find(x=>x[0]==='operation');assert.equal(item[1].command.payload.shadeColor,'none');assert.ok(calls.includes('focus'))});
test('header/footer and selected table cells receive the semantic no-shade value',()=>{for(const mode of ['header','cell']){const {x,handlers,calls}=setup();if(mode==='header'){x.cursor.header=true;x.headerSelection={start:{},end:{}}}else x.block={cellIndices:[0,1]};handlers['highlight-pick']('none');const item=calls.find(x=>x[0]===mode);assert.ok(item,mode);assert.equal(item.at(-1).shadeColor,'none')}});
test('without selection the none pen remains active, has a visible cursor and applies on drag',()=>{const {x,handlers,calls,styles,events}=setup();handlers['highlight-pick']('none');assert.equal(x.highlightPenColor,'none');assert.equal(events.at(-1)[1],'none');const cursor=decodeURIComponent(styles['--highlight-pen-cursor']);assert.match(cursor,/#64748b/);assert.doesNotMatch(cursor,/stroke='none'/);x.selection={start:{p:0},end:{p:1}};x.cursor.selected=true;x.applyHighlightPenToSelection();assert.equal(calls.find(x=>x[0]==='operation')[1].command.payload.shadeColor,'none');assert.equal(x.cursor.selected,false);assert.equal(x.highlightPenColor,'none')});
test('none pen after a header/footer drag uses the header formatting path',()=>{const {x,handlers,calls}=setup();x.cursor.header=true;handlers['highlight-pick']('none');x.headerSelection={start:{},end:{}};x.cursor.selected=true;x.applyHighlightPenToSelection();assert.equal(calls.find(x=>x[0]==='header')[1].shadeColor,'none');assert.equal(x.cursor.selected,false)});
test('footnote selection reports current unsupported editing instead of changing a different range',()=>{const {x,handlers,alerts,calls}=setup();x.cursor.footnote=true;x.cursor.selected=true;handlers['highlight-pick']('none');assert.equal(alerts.length,1);assert.equal(calls.some(x=>x[0]==='operation'),false)});
test('unrelated character-dialog edits preserve the white-compatible no-shade value',()=>{
 const code=segment('var MO=class{',';function NO('),context=vm.createContext({});vm.runInContext(code+';',context);const d=new context.MO(null,null),input=value=>({value:String(value)});
 d.props={fontSize:1000,fontFamilies:Array(7).fill('Test'),ratios:Array(7).fill(100),spacings:Array(7).fill(0),relativeSizes:Array(7).fill(100),charOffsets:Array(7).fill(0),shadowOffsetX:0,shadowOffsetY:0,shadeColor:'#ffffff'};d.initialProps=JSON.parse(JSON.stringify(d.props));d.fontSelect=input('Test');d.langInputs=Object.fromEntries(['cs-ratio','cs-spacing','cs-relative-size','cs-char-offset'].map(id=>[id,input('')]));d.updateLangFields();d.baseSizeInput=input('12');d.attrBtns=Object.fromEntries(['bold','italic','underline','strikethrough','outline','shadow','superscript','subscript'].map(id=>[id,{classList:{contains:()=>false}}]));d.textColorInput=input('#000000');d.shadeColorInput=input('#ffffff');d.shadowRadios=[{checked:true},{checked:false},{checked:false}];d.shadowColorInput=input('#b2b2b2');d.shadowXInput=input('0');d.shadowYInput=input('0');d.ulPosSelect=input('None');d.ulShapeSelect=input('0');d.ulColorInput=input('#000000');d.strikeShapeSelect=input('0');d.strikeColorInput=input('#000000');d.outlineTypeSelect=input('0');d.emphasisSelect=input('0');d.kerningCheckbox={checked:false};d.borderTypeSelect=input('0');d.borderWidthSelect=input('0');d.borderColorInput=input('#000000');d.faceColorSelect=input('none');d.faceColorPicker=input('#ffffff');d.patColorInput=input('#000000');d.patShapeSelect=input('0');
 assert.deepEqual(JSON.parse(JSON.stringify(d.collectMods())),{fontSize:1200});
});

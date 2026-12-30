import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
const root=new URL('../public/rhwp/',import.meta.url),src=await readFile(new URL('rhwp.js',root)),engine=await import('data:text/javascript;base64,'+src.toString('base64'));await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(p=>readFile(new URL('assets/'+p,root))))) });
const bundle=await readFile(new URL('assets/index-DgYYBpxg.js',root),'utf8'),start=bundle.indexOf('dk=7200/25.4;function fk('),end=bundle.indexOf('function Uk(e,t)',start);assert.ok(start>=0&&end>start);const scope=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end),scope);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9S0AAAAASUVORK5CYII=','base64');
function setup(){const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'본문 보존');let x=JSON.parse(d.insertPicture(0,0,0,'[]',png,60000,60000,1,1,'png',''));let p=x.paraIdx,k=x.controlIdx;assert.equal(JSON.parse(d.setPictureProperties(0,p,k,JSON.stringify({width:44443,height:44443}))).ok,true);let props=JSON.parse(d.getPictureProperties(0,p,k));return{d,p,k,props}}
const initialScale=t=>({x:(t.width/t.originalWidth*100).toFixed(2),y:(t.height/t.originalHeight*100).toFixed(2)});
function mods(t,{w=(t.width/(7200/25.4)).toFixed(2),h=(t.height/(7200/25.4)).toFixed(2),scale=initialScale(t),protect=false}={}){let m={};scope.Sk(m,t,{sizeProtect:protect,width:w,height:h});scope.Rk(m,t,{common:{sizeProtect:protect},image:{scale}});return JSON.parse(JSON.stringify(m))}
test('no edits do not drift rounded image dimensions',()=>{let {d,props}=setup();try{assert.deepEqual(mods(props),{})}finally{d.free()}});
test('basic width and height changes survive unchanged image-tab scales and undo',()=>{let {d,p,k,props}=setup();let snap=d.saveSnapshot();try{let m=mods(props,{w:'100.00',h:'100.00'});assert.deepEqual(m,{width:28346,height:28346});assert.equal(JSON.parse(d.setPictureProperties(0,p,k,JSON.stringify(m))).ok,true);for(let form of ['Hwp','Hwpx']){let x=new engine.HwpDocument(d['export'+form]());try{let v=JSON.parse(x.getPictureProperties(0,p,k));assert.equal(v.width,28346);assert.equal(v.height,28346);assert.match(JSON.parse(x.getTextFileUnicode()),/본문 보존/)}finally{x.free()}}d.restoreSnapshot(snap);let v=JSON.parse(d.getPictureProperties(0,p,k));assert.equal(v.width,44443);assert.equal(v.height,44443)}finally{d.discardSnapshot(snap);d.free()}});
test('explicit image-tab scale changes apply only to edited axes',()=>{let {d,props}=setup();try{let scale=initialScale(props);scale.x='125';let m=mods(props,{w:'100.00',h:'100.00',scale});assert.equal(m.width,75000);assert.equal(m.height,28346)}finally{d.free()}});
test('proportional resize remains intact if both basic fields change',()=>{let {d,props}=setup();try{let m=mods(props,{w:'50.00',h:'50.00'});assert.deepEqual(m,{width:14173,height:14173})}finally{d.free()}});
test('scale boundary inputs clamp to 1–1000 percent and locked size is not resized',()=>{let {d,props}=setup();try{let a=initialScale(props);a.x='0';a.y='2000';let m=mods(props,{scale:a});assert.equal(m.width,600);assert.equal(m.height,600000);let lock=mods(props,{w:'1',h:'2',scale:a,protect:true});assert.equal(lock.width,undefined);assert.equal(lock.height,undefined)}finally{d.free()}});
test('real picture dialog collector keeps basic size when the scale tab is untouched',()=>{let {d,props}=setup();try{let n={common:{...props,width:'100.00',height:'100.00',horzOffset:(props.horzOffset/(7200/25.4)).toFixed(2),vertOffset:(props.vertOffset/(7200/25.4)).toFixed(2)},transform:{},outerMargin:{},caption:{present:false},line:{},image:{scale:initialScale(props)}};let actual=JSON.parse(JSON.stringify(scope.Hk('image',props,null,n)));assert.deepEqual(actual,{width:28346,height:28346})}finally{d.free()}});
test('explicitly choosing the original 100% overrides an earlier basic size edit',()=>{let {d,props}=setup();try{let base={...props,width:60000,height:60000};let m=mods(base,{w:'100.00',h:'100.00',scale:{x:'100',y:'100',editedX:true,editedY:true}});assert.deepEqual(m,{width:60000,height:60000})}finally{d.free()}});
test('explicit scale rounding to original size overrides an earlier basic edit',()=>{let {d,props}=setup();try{let m=mods(props,{w:'100.00',h:'100.00',scale:{x:'74.071',y:'74.071',editedX:true,editedY:true}});assert.deepEqual(m,{width:44443,height:44443})}finally{d.free()}});
test('actual dialog events give each axis to the most recent size or scale action',()=>{
 const input=()=>({value:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},fire(k){this.handlers[k]?.()}});
 const ui={widthInput:input(),heightInput:input(),picScaleXInput:input(),picScaleYInput:input(),keepRatioCheck:{checked:false},picKeepRatioCheck:{checked:false},originalWidth:60000,originalHeight:60000,syncingBasicSize:false,picScaleDirtyX:false,picScaleDirtyY:false};
 const get=(a,b)=>{const x=bundle.indexOf(a),y=bundle.indexOf(b,x);assert.ok(x>=0&&y>x);return bundle.slice(x,y)};
 const basic=get('this.widthInput.addEventListener(`input`',';let c=this.fieldset(');vm.runInContext('(function(){'+basic+'})',scope).call(ui);
 const picture=get('this.picScaleXInput.addEventListener(`input`',';let d=this.fieldset(');vm.runInContext('(function(){'+picture+'})',scope).call(ui);
 const pre=get('t.addEventListener(`click`,()=>{this.picScaleXInput.value=String(e.pct)',',this.sizeLockControls.push(t)');const preset=input();vm.runInContext('(function(t,e){'+pre+'})',scope).call(ui,preset,{pct:100});
 ui.widthInput.value='100';ui.widthInput.fire('input');assert.equal(ui.picScaleDirtyX,false);preset.fire('click');assert.equal(ui.picScaleDirtyX,true);assert.equal(ui.picScaleDirtyY,false);
 ui.widthInput.fire('input');assert.equal(ui.picScaleDirtyX,false);ui.picScaleXInput.value='80';ui.picScaleXInput.fire('input');assert.equal(ui.picScaleDirtyX,true);ui.heightInput.fire('input');assert.equal(ui.picScaleDirtyX,true);assert.equal(ui.picScaleDirtyY,false);
 ui.keepRatioCheck.checked=true;ui.widthInput.value='80';ui.widthInput.fire('input');assert.equal(ui.picScaleDirtyX,false);assert.equal(ui.picScaleDirtyY,false);assert.equal(ui.heightInput.value,'80.00');
 ui.picKeepRatioCheck.checked=true;ui.picScaleYInput.value='90';ui.picScaleYInput.fire('input');assert.equal(ui.picScaleDirtyX,true);assert.equal(ui.picScaleDirtyY,true);assert.equal(ui.picScaleXInput.value,'90');
});

test('non-square resize and image bytes survive both formats',()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'보존');const x=JSON.parse(d.insertPicture(0,0,0,'[]',png,60000,30000,1,1,'png',''));try{
  const p=x.paraIdx,k=x.controlIdx;assert.equal(JSON.parse(d.setPictureProperties(0,p,k,JSON.stringify({width:45000,height:22500}))).ok,true);
  const before=Buffer.from(d.getControlImageData(0,p,'[]',k));assert.deepEqual(before,png);
  let props=JSON.parse(d.getPictureProperties(0,p,k)),m=mods(props,{w:'100',h:'50'});assert.deepEqual(m,{width:28346,height:14173});
  let snap=d.saveSnapshot();assert.equal(JSON.parse(d.setPictureProperties(0,p,k,JSON.stringify(m))).ok,true);
  for(const fmt of ['Hwp','Hwpx']){const o=new engine.HwpDocument(d['export'+fmt]());try{const v=JSON.parse(o.getPictureProperties(0,p,k));assert.equal(v.width,28346);assert.equal(v.height,14173);assert.deepEqual(Buffer.from(o.getControlImageData(0,p,'[]',k)),png)}finally{o.free()}}
  d.restoreSnapshot(snap);d.discardSnapshot(snap);assert.deepEqual(Buffer.from(d.getControlImageData(0,p,'[]',k)),before)
 }finally{d.free()}
});
test('picture inside table cell retains original image and resized dimensions across save/undo',()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'보존');const t=JSON.parse(d.createTable(0,0,1,1,1));try{
  let path=JSON.stringify([{controlIndex:t.controlIdx,cellIndex:0,cellParaIndex:0}]);
  const x=JSON.parse(d.insertPictureInCell(0,t.paraIdx,0,path,png,60000,30000,1,1,'png',''));assert.equal(x.ok,true);const idx=x.controlIndex??x.innerControlIdx??x.controlIdx;assert.ok(Number.isInteger(idx),JSON.stringify(x));
  const get=o=>JSON.parse(o.getCellPicturePropertiesByPath(0,t.paraIdx,path,idx));const set=(o,changes)=>JSON.parse(o.setCellPicturePropertiesByPath(0,t.paraIdx,path,idx,JSON.stringify(changes)));
  assert.equal(set(d,{width:45000,height:22500}).ok,true);const props=get(d),m=mods(props,{w:'100',h:'50'});assert.deepEqual(m,{width:28346,height:14173});const snap=d.saveSnapshot();assert.equal(set(d,m).ok,true);
  for(const fmt of ['Hwp','Hwpx']){let o=new engine.HwpDocument(d['export'+fmt]());try{let v=get(o);assert.equal(v.width,28346);assert.equal(v.height,14173);assert.deepEqual(Buffer.from(o.getControlImageData(0,t.paraIdx,path,idx)),png)}finally{o.free()}}
  d.restoreSnapshot(snap);d.discardSnapshot(snap);assert.equal(get(d).width,45000);assert.deepEqual(Buffer.from(d.getControlImageData(0,t.paraIdx,path,idx)),png)
 }finally{d.free()}
});
test('picture inside a nested table retains image and dimensions through HWP/HWPX',()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'보존');const t=JSON.parse(d.createTable(0,0,1,1,1));try{
  let outer=[{controlIndex:t.controlIdx,cellIndex:0,cellParaIndex:0}];const nested=JSON.parse(d.createTableInCellByPath(0,t.paraIdx,JSON.stringify(outer),0,JSON.stringify({rowCount:1,colCount:1})));const path=JSON.stringify(nested.cellPath);
  const x=JSON.parse(d.insertPictureInCell(0,t.paraIdx,0,path,png,60000,30000,1,1,'png',''));assert.equal(x.ok,true);const idx=x.controlIndex??x.innerControlIdx??x.controlIdx;assert.ok(Number.isInteger(idx),JSON.stringify(x));
  const get=o=>JSON.parse(o.getCellPicturePropertiesByPath(0,t.paraIdx,path,idx));const set=(o,c)=>JSON.parse(o.setCellPicturePropertiesByPath(0,t.paraIdx,path,idx,JSON.stringify(c)));
  assert.equal(set(d,{width:45000,height:22500}).ok,true);const m=mods(get(d),{w:'100',h:'50'});assert.deepEqual(m,{width:28346,height:14173});const snap=d.saveSnapshot();assert.equal(set(d,m).ok,true);
  for(const fmt of ['Hwp','Hwpx']){const o=new engine.HwpDocument(d['export'+fmt]());try{assert.equal(get(o).width,28346);assert.equal(get(o).height,14173);assert.deepEqual(Buffer.from(o.getControlImageData(0,t.paraIdx,path,idx)),png)}finally{o.free()}}
  d.restoreSnapshot(snap);d.discardSnapshot(snap);assert.equal(get(d).width,45000)
 }finally{d.free()}
});

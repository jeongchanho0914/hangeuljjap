import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createCaptionPositionOperation,executeCaptionPositionSelection} from '../public/rhwp/caption-position.mjs';
const base=new URL('../public/rhwp/',import.meta.url);
const engine=await import('data:text/javascript;base64,'+(await readFile(new URL('rhwp.js',base))).toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(name=>readFile(new URL('assets/'+name,base))))) });
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9S0AAAAASUVORK5CYII=','base64');
const positions={top:[2,0,'Top','Top'],lt:[0,0,'Left','Top'],lm:[0,1,'Left','Center'],lb:[0,2,'Left','Bottom'],rt:[1,0,'Right','Top'],rm:[1,1,'Right','Center'],rb:[1,2,'Right','Bottom'],bottom:[3,0,'Bottom','Top']};
const parse=JSON.parse;
function make(type){
 const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'본문 보존');
 const result=parse(type==='table'?doc.createTable(0,0,0,2,2):doc.insertPicture(0,0,0,'[]',image,7200,7200,1,1,'png',''));
 const {paraIdx:p,controlIdx:c}=result;
 const get=type==='table'?'getTableProperties':'getPictureProperties',set=type==='table'?'setTableProperties':'setPictureProperties';
 const target={type,sec:0,ppi:p,ci:c};const cursor={sectionIndex:0,paragraphIndex:p,charOffset:0};
 const service={doc,getTableProperties:(...args)=>parse(doc.getTableProperties(...args)),getPictureProperties:(...args)=>parse(doc.getPictureProperties(...args)),
 setTableProperties:(sec,para,ctrl,props)=>parse(doc.setTableProperties(sec,para,ctrl,JSON.stringify(props))),
 setPictureProperties:(sec,para,ctrl,props)=>parse(doc.setPictureProperties(sec,para,ctrl,JSON.stringify(props))),
 saveSnapshot:()=>doc.saveSnapshot(),restoreSnapshot:id=>doc.restoreSnapshot(id),discardSnapshot:id=>doc.discardSnapshot(id)};
 const captionCell=type==='table'?65534:0;
 const captionText=owner=>{const len=owner.getCellParagraphLength(0,p,c,captionCell,0);return owner.getTextInCell(0,p,c,captionCell,0,0,len)};
 if(type==='table')doc.insertTextInCell(0,p,c,0,0,0,'셀 내용 보존');
 return {doc,p,c,get,set,target,cursor,service,captionCell,captionText};
}
function sourcePreserved(x,owner){
 assert.match(parse(owner.getTextFileUnicode()),/본문 보존/);
 if(x.target.type==='table')assert.match(owner.getTextInCell(0,x.p,x.c,0,0,0,6),/셀 내용/);
 else assert.deepEqual(Buffer.from(owner.getControlImageData(0,x.p,'[]',x.c)),image);
}
function properties(x,owner){return parse(owner[x.get](0,x.p,x.c));}
function expected(x,position,actual){
 const [tableDirection,tableAlign,direction,align]=positions[position];
 assert.equal(actual.hasCaption,true);assert.equal(actual.captionDirection,x.target.type==='table'?tableDirection:direction);
 assert.equal(actual.captionVertAlign,x.target.type==='table'?tableAlign:align);
}
for(const type of ['table','image'])test(`${type}: all caption positions preserve caption, source data and HWP/HWPX roundtrips`,()=>{
 const x=make(type);try{
  createCaptionPositionOperation({position:'top',target:x.target,cursor:x.cursor})(x.service);
  x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,0,'CAPTION-KEEP');
  for(const position of Object.keys(positions)){
   createCaptionPositionOperation({position,target:x.target,cursor:x.cursor})(x.service);
   expected(x,position,properties(x,x.doc));assert.match(x.captionText(x.doc),/CAPTION-KEEP/);sourcePreserved(x,x.doc);
   for(const format of ['Hwp','Hwpx']){
    const copy=new engine.HwpDocument(x.doc[`export${format}`]());try{
      expected(x,position,properties(x,copy));assert.match(x.captionText(copy),/CAPTION-KEEP/);sourcePreserved(x,copy);
    }finally{copy.free()}
   }
  }
 }finally{x.doc.free()}
});

test('caption removal is undoable and restores removed caption text',async()=>{
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('Mm=class{cursorBefore;'),end=bundle.indexOf(',Nm=class extends Mm',start);assert.ok(start>=0&&end>start);
 const scope=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end)+';',scope);
 for(const type of ['table','image']){
  const x=make(type);try{
    createCaptionPositionOperation({position:'rm',target:x.target,cursor:x.cursor})(x.service);
    x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,0,'CAPTION-KEEP');
    const remove=createCaptionPositionOperation({position:'none',target:x.target,cursor:x.cursor});
    const command=new scope.Mm('captionPosition',x.cursor,x.cursor,remove);
    command.execute(x.service);assert.equal(properties(x,x.doc).hasCaption,false);sourcePreserved(x,x.doc);
    for(const fmt of ['Hwp','Hwpx']){const copy=new engine.HwpDocument(x.doc[`export${fmt}`]());try{assert.equal(properties(x,copy).hasCaption,false);sourcePreserved(x,copy)}finally{copy.free()}}
    command.undo(x.service);expected(x,'rm',properties(x,x.doc));assert.match(x.captionText(x.doc),/CAPTION-KEEP/);
    command.execute(x.service);assert.equal(properties(x,x.doc).hasCaption,false);command.discard(x.service);
  }finally{x.doc.free()}
 }
});

test('unsupported or unsafe targets are rejected before mutation',()=>{
 const target={type:'image',sec:0,ppi:0,ci:0},cursor={sectionIndex:0,paragraphIndex:0,charOffset:0};
 assert.equal(createCaptionPositionOperation({position:'top',target:{...target,cellPath:[{}]},cursor}),null);
 assert.equal(createCaptionPositionOperation({position:'top',target:{...target,headerFooter:{}},cursor}),null);
 assert.equal(createCaptionPositionOperation({position:'top',target:{...target,type:'shape'},cursor}),null);
 assert.throws(()=>createCaptionPositionOperation({position:'diagonal',target,cursor}),/Invalid caption/);
});

test('position setter failure rolls back to the prior caption using the actual editor snapshot command',async()=>{
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('Mm=class{cursorBefore;'),end=bundle.indexOf(',Nm=class extends Mm',start);assert.ok(start>=0&&end>start);
 const scope=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end)+';',scope);
 const x=make('table');try{
  createCaptionPositionOperation({position:'top',target:x.target,cursor:x.cursor})(x.service);
  x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,0,'CAPTION-KEEP');
  const op=createCaptionPositionOperation({position:'rb',target:x.target,cursor:x.cursor});
  const service={...x.service,setTableProperties:(...args)=>{x.service.setTableProperties(...args);return {ok:false}}};
  const command=new scope.Mm('captionPosition',x.cursor,x.cursor,op);
  assert.throws(()=>command.execute(service),/변경할 수 없습니다/);assert.equal(command.failureRecovery(),'restored');
  expected(x,'top',properties(x,x.doc));assert.match(x.captionText(x.doc),/CAPTION-KEEP/);sourcePreserved(x,x.doc);
 }finally{x.doc.free()}
});


test('new table and picture captions enter editing at the new text position',async()=>{
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('Mm=class{cursorBefore;'),end=bundle.indexOf(',Nm=class extends Mm',start);assert.ok(start>=0&&end>start);
 const scope=vm.createContext({});vm.runInContext('var '+bundle.slice(start,end)+';',scope);
 for(const type of ['table','image']){
  const x=make(type);try{
   let exited=0,enter=[],command;
   const input={getCursorPosition:()=>x.cursor,getPositionOutsideSelectedPicture:()=>x.cursor,
     isInPictureObjectSelection:()=>type==='image',getSelectedPictureRef:()=>x.target,isMultiPictureSelection:()=>false,
     isInTableObjectSelection:()=>type==='table',getSelectedTableRef:()=>x.target,
     exitPictureObjectSelectionAndAfterEdit:()=>exited++,exitTableObjectSelection:()=>exited++,
     enterInlineEditing:(...args)=>enter.push(args),enterTableCaptionEditing:(...args)=>enter.push(args),
     executeOperation:job=>{command=new scope.Mm(job.operationType,x.cursor,x.cursor,job.operation);return command.execute(x.service)}};
   const result=executeCaptionPositionSelection(input,'lt');assert.equal(result.status,'applied');assert.equal(result.created,true);
   assert.equal(exited,1);assert.equal(enter.length,1);assert.deepEqual(enter[0].slice(0,3),[0,x.p,x.c]);
   const offset=enter[0][3];assert.equal(offset,type==='table'?3:4);
   x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,offset,'새 캡션 내용');assert.match(x.captionText(x.doc),/새 캡션 내용/);
   sourcePreserved(x,x.doc);for(const fmt of ['Hwp','Hwpx']){
    const copy=new engine.HwpDocument(x.doc[`export${fmt}`]());try{assert.match(x.captionText(copy),/새 캡션 내용/);sourcePreserved(x,copy)}finally{copy.free()}
   }
  }finally{x.doc.free()}
 }
});

test('existing captions are moved without restarting editing and no-ops stay unchanged',()=>{
 const x=make('table');try{
  let entered=0;const input={getCursorPosition:()=>x.cursor,isInPictureObjectSelection:()=>false,
    isInTableObjectSelection:()=>false,getCellTableContext:()=>({...x.target,cellPath:[{controlIndex:x.c,cellIndex:0,cellParaIndex:0}]}),
    executeOperation:job=>job.operation(x.service),enterTableCaptionEditing:()=>entered++};
  assert.equal(executeCaptionPositionSelection(input,'none').status,'unchanged');
  assert.equal(executeCaptionPositionSelection(input,'top').created,true);assert.equal(entered,1);
  x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,0,'KEEP');
  assert.equal(executeCaptionPositionSelection(input,'rb').status,'applied');assert.equal(entered,1);assert.match(x.captionText(x.doc),/KEEP/);
  assert.equal(executeCaptionPositionSelection(input,'rb').status,'unchanged');assert.equal(entered,1);
 }finally{x.doc.free()}
});

test('caption selection rejects unsupported nested or mixed object selection before any edit',()=>{
 let calls=0;const base={getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0}),executeOperation:()=>calls++};
 const pic={...base,isInPictureObjectSelection:()=>true,isMultiPictureSelection:()=>false,
   getSelectedPictureRef:()=>({type:'image',sec:0,ppi:0,ci:0,cellPath:[{}]})};
 assert.equal(executeCaptionPositionSelection(pic,'top').status,'unsupported');
 assert.equal(executeCaptionPositionSelection({...pic,isMultiPictureSelection:()=>true},'top').status,'unsupported');
 const nested={...base,isInPictureObjectSelection:()=>false,isInTableObjectSelection:()=>true,
   getSelectedTableRef:()=>({sec:0,ppi:0,ci:0,cellPath:[{},{}]})};
 assert.equal(executeCaptionPositionSelection(nested,'top').status,'unsupported');assert.equal(calls,0);
});

async function captionCommandFactory(helper,showAlert){
 const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
 const start=bundle.indexOf('function __rhwpCaptionCommand('),end=bundle.indexOf('var Aj=null',start);
 assert.ok(start>=0&&end>start,'actual caption command factory exists');
 const scope=vm.createContext({__rhwpExecuteCaptionPositionSelection:helper,alert:showAlert});
 vm.runInContext(bundle.slice(start,end),scope);return {bundle,factory:scope.__rhwpCaptionCommand};
}

test('actual caption menu commands enable only with an editable document and object selection',async()=>{
 let result='applied',selected=null,alerts=[];const input={};
 const {bundle,factory}=await captionCommandFactory((arg,position)=>{assert.equal(arg,input);selected=position;return {status:result}},text=>alerts.push(text));
 for(const position of [...Object.keys(positions),'none']){
  const id=`insert:caption-${position}`,command=factory(id,'캡션',position);
  assert.ok(bundle.includes(`__rhwpCaptionCommand(\`${id}\`,`),`${id} is registered using the actual factory`);
  assert.equal(command.canExecute({hasDocument:false,inTable:true}),false);
  assert.equal(command.canExecute({hasDocument:true,isEditable:false,inTable:true}),false);
  assert.equal(command.canExecute({hasDocument:true,isEditable:true}),false);
  for(const flag of ['inTable','inTableObjectSelection','inPictureObjectSelection'])assert.equal(command.canExecute({hasDocument:true,isEditable:true,[flag]:true}),true);
  result='applied';command.execute({getInputHandler:()=>input});assert.equal(selected,position);
 }
 const command=factory('insert:caption-top','캡션','top');
 for(const [status,pattern] of [['unsupported',/표나 그림/],['failed',/실패|못했/],['failed_after_change',/변경되었을 수/],['rejected',/현재 편집 상태/]]){
  result=status;command.execute({getInputHandler:()=>input});assert.match(alerts.pop(),pattern);
 }
 result='unchanged';command.execute({getInputHandler:()=>input});assert.equal(alerts.length,0);
});

test('actual menu commands create a caption and enter text editing for table and picture',async()=>{
 const {factory}=await captionCommandFactory(executeCaptionPositionSelection,text=>assert.fail(text));
 for(const type of ['table','image']){
  const x=make(type);try{
   let entered=[];const input={getCursorPosition:()=>x.cursor,getPositionOutsideSelectedPicture:()=>x.cursor,
    isInPictureObjectSelection:()=>type==='image',getSelectedPictureRef:()=>x.target,isMultiPictureSelection:()=>false,
    isInTableObjectSelection:()=>type==='table',getSelectedTableRef:()=>x.target,
    exitPictureObjectSelectionAndAfterEdit:()=>{},exitTableObjectSelection:()=>{},
    enterInlineEditing:(...args)=>entered.push(args),enterTableCaptionEditing:(...args)=>entered.push(args),
    executeOperation:job=>job.operation(x.service)};
   factory('insert:caption-rb','캡션','rb').execute({getInputHandler:()=>input});
   assert.equal(entered.length,1);expected(x,'rb',properties(x,x.doc));
   x.doc.insertTextInCell(0,x.p,x.c,x.captionCell,0,entered[0][3],'메뉴에서 입력');
   assert.match(x.captionText(x.doc),/메뉴에서 입력/);sourcePreserved(x,x.doc);
  }finally{x.doc.free()}
 }
});

test('caption operation is rejected when the editor does not run the snapshot callback',()=>{
 const x=make('table');try{
  const input={getCursorPosition:()=>x.cursor,isInPictureObjectSelection:()=>false,isInTableObjectSelection:()=>false,
    getCellTableContext:()=>x.target,enterTableCaptionEditing:()=>assert.fail('must not enter editing'),executeOperation:()=>{}};
  assert.equal(executeCaptionPositionSelection(input,'top').status,'rejected');assert.equal(properties(x,x.doc).hasCaption,false);
 }finally{x.doc.free()}
});

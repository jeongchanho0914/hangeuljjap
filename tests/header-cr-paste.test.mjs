import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const base=new URL('../public/rhwp/',import.meta.url),bundle=await readFile(new URL('assets/index-DgYYBpxg.js',base),'utf8');
function part(a,b){const i=bundle.indexOf(a),j=bundle.indexOf(b,i);assert(i>=0&&j>i);return bundle.slice(i,j)}
const ctx=vm.createContext({console});
vm.runInContext(part('function ay(e){','function oy(')+';var Header=class{'+part('replaceHeaderFooterSelection(e,t){','beginHeaderFooterSelectionComposition(){')+'};',ctx);
const glue=await readFile(new URL('rhwp.js',base)),engine=await import('data:text/javascript;base64,'+glue.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,base))))) });
for(const isHeader of [true,false])test(`${isHeader?'header':'footer'} mixed CR CRLF and LF handler preserves paragraphs, saved content and snapshot undo`,()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();d.createHeaderFooter(0,isHeader,0);const before=d.exportHwp();let saved,op;
 const cursor={isInPictureObjectSelection:()=>false,isInTableObjectSelection:()=>false,isInFootnote:()=>false,isInHeaderFooter:()=>true,hasSelection:()=>false,headerFooterMode:isHeader?'header':'footer',hfSectionIdx:0,hfApplyTo:0,hfParaIdx:0,hfCharOffset:0,hfPreviewPage:0,getPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0}),clearSelection(){}};
 const handler=new ctx.Header();Object.assign(handler,{active:true,cursor,isFormMode:()=>false,getNonEmptyHeaderFooterSelection:()=>null,executeOperation(x){saved=d.saveSnapshot();op=x.operation;op({replaceRangeInHeaderFooter:(...a)=>JSON.parse(d.replaceRangeInHeaderFooter(...a))})}});
 const text='A\rB\r\nC\nD',event={preventDefault(){},clipboardData:{getData:k=>k==='text/plain'?text:'',items:[]}};
 try{ctx.ay.call(handler,event);let info=JSON.parse(d.getHeaderFooter(0,isHeader,0));assert.equal(info.paraCount,4);assert.equal(info.text,'A\nB\nC\nD');for(const format of ['Hwp','Hwpx']){const c=new engine.HwpDocument(d['export'+format]());try{assert.equal(JSON.parse(c.getHeaderFooter(0,isHeader,0)).text,'A\nB\nC\nD')}finally{c.free()}}d.restoreSnapshot(saved);assert.deepEqual(d.exportHwp(),before);op({replaceRangeInHeaderFooter:(...a)=>JSON.parse(d.replaceRangeInHeaderFooter(...a))});assert.equal(JSON.parse(d.getHeaderFooter(0,isHeader,0)).text,'A\nB\nC\nD');d.discardSnapshot(saved)}finally{d.free()}
});

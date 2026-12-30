import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {executeCellGrouping,planGrouping} from '../public/rhwp/cell-grouping.mjs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/rhwp/',import.meta.url));
const src=await readFile(root+'rhwp.js');const e=await import('data:text/javascript;base64,'+src.toString('base64'));
await e.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))))});
function run(value){const doc=e.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'검사');const a=JSON.parse(doc.createTable(0,0,2,1,1));doc.insertTextInCell(0,a.paraIdx,a.controlIdx,0,0,0,value);doc.applyCharFormatInCell(0,a.paraIdx,a.controlIdx,0,0,1,2,JSON.stringify({bold:true,textColor:'#cc1122'}));const cursor={sectionIndex:0,parentParaIndex:a.paraIdx,controlIndex:a.controlIdx,cellIndex:0,cellParaIndex:0,charOffset:value.length};let next;doc.borrowDocumentHandle=()=>doc;doc.documentGeneration=1;const ctx={wasm:doc,getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:op=>{next=op.operation(doc)}})};return{doc,a,ctx,getNext:()=>next}}
function read(doc,a){let len=doc.getCellParagraphLength(0,a.paraIdx,a.controlIdx,0,0);return doc.getTextInCell(0,a.paraIdx,a.controlIdx,0,0,0,len)}
function props(doc,a){let len=doc.getCellParagraphLength(0,a.paraIdx,a.controlIdx,0,0);return Array.from({length:len},(_,i)=>{let v=JSON.parse(doc.getCellCharPropertiesAt(0,a.paraIdx,a.controlIdx,0,0,i));return [v.bold,v.textColor]})}
test('insert preserves whitespace and each digit formatting with HWP and HWPX round trips and undo',()=>{let {doc,a,ctx,getNext}=run(' 1234567.80 ');try{const prev=props(doc,a),snap=doc.saveSnapshot(),before=doc.exportHwp();executeCellGrouping(ctx);assert.equal(read(doc,a),' 1,234,567.80 ');assert.equal(getNext().charOffset,14);const got=props(doc,a);for(let i=0,j=0;i<got.length;i++){if(read(doc,a)[i]===',')continue;assert.deepEqual(got[i],prev[j++])}for(const f of ['Hwp','Hwpx']){let copy=new e.HwpDocument(doc['export'+f]());try{assert.equal(read(copy,a),' 1,234,567.80 ');assert.deepEqual(props(copy,a),got)}finally{copy.free()}}doc.restoreSnapshot(snap);assert.deepEqual(doc.exportHwp(),before);doc.discardSnapshot(snap)}finally{doc.free()}});
test('remove separators without changing the remaining formats',()=>{let {doc,a,ctx}=run(' -1,234,567.80 ');try{const prev=props(doc,a),before=read(doc,a);executeCellGrouping(ctx);assert.equal(read(doc,a),' -1234567.80 ');let n=0;for(let i=0;i<before.length;i++){if(before[i]===',')continue;assert.deepEqual(props(doc,a)[n++],prev[i])}}finally{doc.free()}});
test('invalid and no-op input are untouched',()=>{for(const s of ['hello','100','']) assert.deepEqual(planGrouping(s),s==='100'?[]:null);assert.deepEqual(planGrouping('1,23'),[{at:1,remove:1}]);assert.deepEqual(planGrouping('1.2,3'),[{at:3,remove:1}])});
test('a failure after the first mutation restores the original HWP snapshot',()=>{let {doc,ctx}=run('1234567');try{const before=doc.exportHwp(),original=doc.insertTextInCellByPath.bind(doc);let calls=0;doc.insertTextInCellByPath=(...args)=>{if(++calls===2)throw Error('injected failure');return original(...args)};const warn=console.warn;console.warn=()=>{};try{executeCellGrouping(ctx)}finally{console.warn=warn}assert.equal(calls,2);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}});
test('nested cell preserves each original character style, sibling content and round trips',()=>{
  const doc=e.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'검사');
  const a=JSON.parse(doc.createTable(0,0,2,1,2));
  doc.insertTextInCell(0,a.paraIdx,a.controlIdx,1,0,0,'변경되면 안 되는 셀');
  const outer=JSON.stringify([{controlIndex:a.controlIdx,cellIndex:0,cellParaIndex:0}]);
  const nested=JSON.parse(doc.createTableInCellByPath(0,a.paraIdx,outer,0,JSON.stringify({rowCount:1,colCount:1})));
  const path=JSON.stringify(nested.cellPath), value=' -1234567.89 ';
  doc.insertTextInCellByPath(0,a.paraIdx,path,0,value);
  doc.applyCharFormatInCellByPath(0,a.paraIdx,path,2,4,JSON.stringify({bold:true,textColor:'#cc1122'}));
  const read=d=>d.getTextInCellByPath(0,a.paraIdx,path,0,d.getCellParagraphLengthByPath(0,a.paraIdx,path));
  const props=d=>Array.from({length:d.getCellParagraphLengthByPath(0,a.paraIdx,path)},(_,i)=>{const x=JSON.parse(d.getCellCharPropertiesAtByPath(0,a.paraIdx,path,i));return [x.bold,x.textColor]});
  const old=props(doc), snap=doc.saveSnapshot();doc.borrowDocumentHandle=()=>doc;doc.documentGeneration=1;
  const cursor={sectionIndex:0,parentParaIndex:a.paraIdx,controlIndex:a.controlIdx,cellIndex:0,cellParaIndex:0,cellPath:nested.cellPath,charOffset:value.length};
  const ctx={wasm:doc,getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:op=>op.operation(doc)})};
  try {executeCellGrouping(ctx);assert.equal(read(doc),' -1,234,567.89 ');assert.equal(doc.getTextInCell(0,a.paraIdx,a.controlIdx,1,0,0,13),'변경되면 안 되는 셀');const got=props(doc);let j=0;for(let i=0;i<got.length;i++)if(read(doc)[i]!==',')assert.deepEqual(got[i],old[j++]);
    for(const f of ['Hwp','Hwpx']){const copy=new e.HwpDocument(doc['export'+f]());try{assert.equal(read(copy),' -1,234,567.89 ');assert.deepEqual(props(copy),got)}finally{copy.free()}}
    doc.restoreSnapshot(snap);assert.equal(read(doc),value);doc.discardSnapshot(snap);
  } finally {doc.free()}
});
test('table in a later section uses the section-local paragraph index',()=>{
  const doc=e.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'first section');doc.splitSection(0,0,5);doc.insertText(1,0,0,'1234');
  const a=JSON.parse(doc.createTable(1,0,2,1,1));doc.insertTextInCell(1,a.paraIdx,a.controlIdx,0,0,0,'1234567');doc.borrowDocumentHandle=()=>doc;doc.documentGeneration=1;
  const cursor={sectionIndex:1,parentParaIndex:a.paraIdx,controlIndex:a.controlIdx,cellIndex:0,cellParaIndex:0,charOffset:7};
  const ctx={wasm:doc,getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:op=>op.operation(doc)})};
  try{executeCellGrouping(ctx);assert.equal(doc.getTextInCell(1,a.paraIdx,a.controlIdx,0,0,0,9),'1,234,567')}finally{doc.free()}
});
test('paragraphs with embedded controls are left intact',()=>{
  const doc=e.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'검사');const a=JSON.parse(doc.createTable(0,0,2,1,1));
  const path=[{controlIndex:a.controlIdx,cellIndex:0,cellParaIndex:0}];
  doc.createTableInCellByPath(0,a.paraIdx,JSON.stringify(path),0,JSON.stringify({rowCount:1,colCount:1}));doc.borrowDocumentHandle=()=>doc;doc.documentGeneration=1;
  const cursor={sectionIndex:0,parentParaIndex:a.paraIdx,cellPath:path,charOffset:0};let invoked=false;
  const ctx={wasm:doc,getInputHandler:()=>({getCursorPosition:()=>cursor,executeOperation:()=>{invoked=true}})};
  try{const before=doc.exportHwp();executeCellGrouping(ctx);assert.equal(invoked,false);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});

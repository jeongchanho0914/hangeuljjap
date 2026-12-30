import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {inflateRawSync} from 'node:zlib';
const root=new URL('../public/rhwp/',import.meta.url).pathname;const js=await readFile(process.env.RHWP_JS??root+'rhwp.js');const e=await import('data:text/javascript;base64,'+js.toString('base64'));const wasm=process.env.RHWP_WASM?await readFile(process.env.RHWP_WASM):Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))));await e.default({module_or_path:wasm});const j=JSON.parse;
function section(d){const b=Buffer.from(d.exportHwpx());let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50){end=i;break}assert.ok(end>=0);let p=b.readUInt32LE(end+16),n=b.readUInt16LE(end+10);for(let i=0;i<n;i++){assert.equal(b.readUInt32LE(p),0x02014b50);let method=b.readUInt16LE(p+10),size=b.readUInt32LE(p+20),nl=b.readUInt16LE(p+28),xl=b.readUInt16LE(p+30),cl=b.readUInt16LE(p+32),off=b.readUInt32LE(p+42),name=b.subarray(p+46,p+46+nl).toString();if(name==='Contents/section0.xml'){let st=off+30+b.readUInt16LE(off+26)+b.readUInt16LE(off+28),part=b.subarray(st,st+size);return(method===8?inflateRawSync(part):part).toString()}p+=46+nl+xl+cl}throw Error('No section')}
function zones(d){return[...section(d).matchAll(/<hp:cellzone\b[^>]*\/?\s*>/g)].map(m=>{let a={};for(let x of m[0].matchAll(/(\w+)="([^"]*)"/g))a[x[1]]=x[2];return a})}
function setup(rows=2,cols=2){const d=e.HwpDocument.createEmpty();d.createBlankDocument();const t=j(d.createTable(0,0,0,rows,cols));for(let i=0;i<rows*cols;i++)d.insertTextInCell(0,t.paraIdx,t.controlIdx,i,0,0,`CELL-${i}`);return{d,t}}
function info(d,t){let dims=j(d.getTableDimensions(0,t.paraIdx,t.controlIdx));return Array.from({length:dims.cellCount},(_,i)=>{let v=j(d.getCellInfo(0,t.paraIdx,t.controlIdx,i)),p=j(d.getCellProperties(0,t.paraIdx,t.controlIdx,i)),len=d.getCellParagraphLength(0,t.paraIdx,t.controlIdx,i,0);return{...v,...p,text:d.getTextInCell(0,t.paraIdx,t.controlIdx,i,0,0,len)}})}
function addZone(d,t,sr,sc,er,ec,color){return j(d.setCellZoneProperties(0,t.paraIdx,t.controlIdx,sr,sc,er,ec,JSON.stringify({fillType:'solid',fillColor:color})))}
function reopened(d,callback){for(const fmt of ['Hwp','Hwpx']){const c=new e.HwpDocument(d['export'+fmt]());try{callback(c,fmt)}finally{c.free()}}}

test('many partial rectangles retain each original cell text, effective fill and local styling across both formats',()=>{
 let seed=27493, rand=n=>(seed=(seed*48271)%2147483647)%n;
 for(let trial=0;trial<60;trial++){
  const rows=2+rand(4),cols=2+rand(4),{d,t}=setup(rows,cols);
  try{
   for(let z=0;z<4;z++){let a=rand(rows),b=rand(cols),c=a+rand(rows-a),f=b+rand(cols-b);addZone(d,t,a,b,c,f,`#${((z+2)*241901).toString(16).padStart(6,'0')}`)}
   const old=info(d,t);let sr=rand(rows),sc=rand(cols),er=sr+rand(rows-sr),ec=sc+rand(cols-sc),nr=1+rand(3),nc=1+rand(3);
   const result=j(d.splitTableCellsInRange(0,t.paraIdx,t.controlIdx,sr,sc,er,ec,nr,nc,true));
   assert.equal(result.ok,true);assert.equal(result.cellMap.length,old.length);let after=info(d,t);
   for(let i=0;i<old.length;i++){const newer=after[result.cellMap[i]];assert.equal(newer.text,old[i].text,`trial ${trial},cell ${i}`);assert.equal(newer.fillColor,old[i].fillColor,`effective fill trial ${trial},cell ${i}`);assert.equal(newer.fillType,old[i].fillType)}
   if(trial%10===0)reopened(d,copy=>{const dims=j(copy.getTableDimensions(0,t.paraIdx,t.controlIdx));for(let i=0;i<old.length;i++){let idx=result.cellMap[i];assert.ok(idx<dims.cellCount);let n=copy.getCellParagraphLength(0,t.paraIdx,t.controlIdx,idx,0);assert.equal(copy.getTextInCell(0,t.paraIdx,t.controlIdx,idx,0,0,n),old[i].text);assert.equal(j(copy.getCellProperties(0,t.paraIdx,t.controlIdx,idx)).fillColor,old[i].fillColor)}});
  }finally{d.free()}
 }
});

test('failed split preserves a prior snapshot and the complete table',()=>{
 const d=e.HwpDocument.createEmpty();d.createBlankDocument();try{
  let first=j(d.createTable(0,0,0,2,2));d.insertTextInCell(0,first.paraIdx,first.controlIdx,0,0,0,'첫 번째');
  const snap=d.saveSnapshot(),before=Buffer.from(d.exportHwp());assert.throws(()=>d.splitTableCellsInRange(0,first.paraIdx,first.controlIdx,0,0,5,5,2,2,true));assert.deepEqual(Buffer.from(d.exportHwp()),before);
  const okay=j(d.splitTableCellsInRange(0,first.paraIdx,first.controlIdx,0,0,1,1,2,2,true));assert.equal(okay.ok,true);d.restoreSnapshot(snap);assert.deepEqual(Buffer.from(d.exportHwp()),before);d.discardSnapshot(snap);
 }finally{d.free()}
});

test('splitting one of two tables preserves the other table and both survive undo and reload',()=>{
 const d=e.HwpDocument.createEmpty();d.createBlankDocument();try{
  const a=j(d.createTable(0,0,0,2,2)),b=j(d.createTable(0,0,1,2,2));
  for(let i=0;i<4;i++){d.insertTextInCell(0,a.paraIdx,a.controlIdx,i,0,0,`A${i}`);d.insertTextInCell(0,b.paraIdx,b.controlIdx,i,0,0,`B${i}`)}
  j(d.setCellProperties(0,b.paraIdx,b.controlIdx,3,JSON.stringify({fillType:'solid',fillColor:'#5a33c9',width:14000,height:2500})));
  const before=Buffer.from(d.exportHwp()),snapshot=d.saveSnapshot();
  const secondBefore=j(d.getCellProperties(0,b.paraIdx,b.controlIdx,3));
  const result=j(d.splitTableCellsInRange(0,a.paraIdx,a.controlIdx,0,0,1,1,2,2,true));assert.equal(result.ok,true);
  assert.deepEqual(j(d.getTableDimensions(0,b.paraIdx,b.controlIdx)),{rowCount:2,colCount:2,cellCount:4});
  assert.deepEqual(j(d.getCellProperties(0,b.paraIdx,b.controlIdx,3)),secondBefore);
  for(const fmt of ['Hwp','Hwpx']){const copy=new e.HwpDocument(d['export'+fmt]());try{assert.equal(copy.getTextInCell(0,b.paraIdx,b.controlIdx,3,0,0,2),'B3');let p=j(copy.getCellProperties(0,b.paraIdx,b.controlIdx,3));assert.equal(p.fillColor,secondBefore.fillColor);assert.equal(p.width,secondBefore.width);assert.equal(p.height,secondBefore.height)}finally{copy.free()}}
  d.restoreSnapshot(snapshot);assert.deepEqual(Buffer.from(d.exportHwp()),before);d.discardSnapshot(snapshot);
 }finally{d.free()}
});

test('splitting selected cells retains unrelated cell dimensions and produces positive split geometry',()=>{
 const {d,t}=setup();try{
  const original=info(d,t);const result=j(d.splitTableCellsInRange(0,t.paraIdx,t.controlIdx,0,0,0,0,2,2,true));const after=info(d,t);
  for(let i=1;i<original.length;i++){assert.equal(after[result.cellMap[i]].width,original[i].width);assert.equal(after[result.cellMap[i]].height,original[i].height)}
  const changed=after.filter(x=>x.row<2&&x.col<2);assert.equal(changed.length,4);assert.ok(changed.every(x=>x.width>0&&x.height>0));assert.equal(changed[0].width+changed[1].width,original[0].width);assert.equal(changed[0].height+changed[2].height,original[0].height);
 }finally{d.free()}
});

test('cell links, picture, fields and border properties survive range split and file round trips',()=>{
 const {d,t}=setup();try{
  const path0=[{controlIndex:t.controlIdx,cellIndex:0,cellParaIndex:0}],target=idx=>({section:0,para:t.paraIdx,cellPath:[[t.controlIdx,idx,0]]});
  const uri='https://example.org/financial-literacy';assert.ok(d.insertHyperlinkEx(JSON.stringify({target:target(0),start:0,end:4,uri}))>0);
  const path3=[{controlIndex:t.controlIdx,cellIndex:3,cellParaIndex:0}],png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9S0AAAAASUVORK5CYII=','base64');
  assert.equal(j(d.insertPictureInCell(0,t.paraIdx,0,JSON.stringify(path3),png,6000,3000,1,1,'png','')).ok,true);
  assert.equal(j(d.insertClickHereFieldInCell(0,t.paraIdx,t.controlIdx,2,0,1,false,'GUIDE','MEMO','FIELD_ID',true)).ok,true);
  j(d.setCellProperties(0,t.paraIdx,t.controlIdx,0,JSON.stringify({borderLeft:{type:1,width:2,color:'#ab2277'},borderTop:{type:1,width:3,color:'#2244aa'}})));
  const left=j(d.getCellOwnProperties(0,t.paraIdx,t.controlIdx,0)).borderLeft,top=j(d.getCellOwnProperties(0,t.paraIdx,t.controlIdx,0)).borderTop;
  const linkBefore=j(d.getHyperlinkContext(JSON.stringify(target(0))));assert.equal(linkBefore.links[0].uri,uri);assert.match(section(d),/<hp:pic\b/);assert.match(section(d),/FIELD_ID/);
  const snap=d.saveSnapshot(),baseline=Buffer.from(d.exportHwp()),r=j(d.splitTableCellsInRange(0,t.paraIdx,t.controlIdx,0,0,1,1,2,2,true));
  assert.equal(j(d.getHyperlinkContext(JSON.stringify(target(r.cellMap[0])))).links[0].uri,uri);
  assert.deepEqual(j(d.getCellOwnProperties(0,t.paraIdx,t.controlIdx,r.cellMap[0])).borderLeft,left);assert.deepEqual(j(d.getCellOwnProperties(0,t.paraIdx,t.controlIdx,r.cellMap[0])).borderTop,top);
  for(const fmt of ['Hwp','Hwpx']){const copy=new e.HwpDocument(d['export'+fmt]());try{assert.equal(j(copy.getHyperlinkContext(JSON.stringify(target(r.cellMap[0])))).links[0].uri,uri);assert.match(section(copy),/<hp:pic\b/);assert.match(section(copy),/FIELD_ID/)}finally{copy.free()}}
  d.restoreSnapshot(snap);assert.deepEqual(Buffer.from(d.exportHwp()),baseline);d.discardSnapshot(snap);
 }finally{d.free()}
});

test('merged cell partially crossing the requested range is rejected without altering either format',()=>{
 const {d,t}=setup(3,3);try{j(d.mergeTableCells(0,t.paraIdx,t.controlIdx,0,0,1,1));const h=Buffer.from(d.exportHwp()),x=Buffer.from(d.exportHwpx());assert.throws(()=>d.splitTableCellsInRange(0,t.paraIdx,t.controlIdx,0,0,0,0,2,2,true));assert.deepEqual(Buffer.from(d.exportHwp()),h);assert.deepEqual(Buffer.from(d.exportHwpx()),x)}finally{d.free()}
});

/** Isolated prototype: plan top-level cell-property changes before mutation.
 * Call applySelectedCells inside the editor's snapshot transaction. */
const borders=['borderLeft','borderRight','borderTop','borderBottom'];
const fills=['fillType','fillColor','patternColor','patternType'];
const u32=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
const equalBorder=(a,b)=>!!a&&!!b&&['type','width','color'].every(k=>a[k]===b[k]);
const has=(o,k)=>Object.hasOwn(o,k);
const clone=value=>JSON.parse(JSON.stringify(value));

export function captureSelectedCells(wasm,block,referenceIndex){
  if(!block || ![block.sec,block.ppi,block.ci,referenceIndex].every(u32) ||
     (block.cellPath?.length??0)>1 || !Array.isArray(block.cellIndices) ||
     block.cellIndices.length<1 || block.cellIndices.length>1000 ||
     block.cellIndices.some(i=>!u32(i)) || new Set(block.cellIndices).size!==block.cellIndices.length ||
     !block.cellIndices.includes(referenceIndex)) throw Error('선택한 셀을 확인할 수 없습니다.');
  const dims=wasm.getTableDimensions(block.sec,block.ppi,block.ci);
  if(!u32(dims?.cellCount)||block.cellIndices.some(i=>i>=dims.cellCount))throw Error('선택한 표가 변경되었습니다.');
  const cells=block.cellIndices.map(index=>({index,properties:clone(wasm.getCellProperties(block.sec,block.ppi,block.ci,index))}));
  return {sec:block.sec,ppi:block.ppi,ci:block.ci,cellCount:dims.cellCount,referenceIndex,cells};
}

/** Merge only the caller's actual edits, retaining each cell's other styles.
 * The engine needs all four border sides or a complete solid-fill group when
 * any part of that group is updated. */
export function mergeSelectedCellPatch(reference,target,patch,forced=new Set()){
  if(!reference||!target||!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('셀 속성을 확인할 수 없습니다.');
  const output={};
  for(const [key,value] of Object.entries(patch)){
    if(borders.includes(key)||fills.includes(key))continue;
    if(['width','height'].includes(key))throw Error('여러 셀의 크기는 한 번에 변경할 수 없습니다.');
    if((forced.has(key)||value!==reference[key]) && value!==target[key])output[key]=value;
  }
  const changedBorders=borders.filter(k=>has(patch,k)&&(forced.has(k)||!equalBorder(patch[k],reference[k])));
  if(changedBorders.length){
    for(const key of borders){
      if(!target[key])throw Error('기존 셀 테두리를 확인할 수 없습니다.');
      output[key]=clone(target[key]);
      if(changedBorders.includes(key))for(const part of ['type','width','color'])if(forced.has(key)||patch[key][part]!==reference[key]?.[part])output[key][part]=patch[key][part];
    }
  }
  const fillFields=fills.filter(k=>has(patch,k)&&(forced.has(k)||patch[k]!==reference[k]));
  if(fillFields.length){
    const desiredType=patch.fillType??target.fillType;
    if(desiredType==='solid'){
      // A non-solid target needs a complete solid fill when the user applies
      // a source solid fill to the selection.
      const fromSource=target.fillType!=='solid';
      output.fillType='solid';for(const key of fills.slice(1))output[key]=fillFields.includes(key)||fromSource?patch[key]:target[key];
      if(output.fillColor===undefined||output.patternColor===undefined||output.patternType===undefined)throw Error('셀 채우기 설정을 확인할 수 없습니다.');
    }else if(fillFields.includes('fillType')) output.fillType=patch.fillType;
    else throw Error('선택한 셀의 배경을 함께 바꿀 수 없습니다.');
  }
  return output;
}

export function planSelectedCellChanges(wasm,capture,patch,forced=new Set()){
  if(!capture || !Array.isArray(capture.cells))throw Error('선택한 셀을 확인할 수 없습니다.');
  const now=captureSelectedCells(wasm,{sec:capture.sec,ppi:capture.ppi,ci:capture.ci,cellIndices:capture.cells.map(x=>x.index)},capture.referenceIndex);
  if(now.cellCount!==capture.cellCount || JSON.stringify(now.cells)!==JSON.stringify(capture.cells))throw Error('문서의 셀 속성이 변경되었습니다. 다시 선택해 주세요.');
  const reference=capture.cells.find(c=>c.index===capture.referenceIndex)?.properties;
  return capture.cells.map(({index,properties})=>({index,changes:mergeSelectedCellPatch(reference,properties,patch,forced)})).filter(job=>Object.keys(job.changes).length);
}

export function applySelectedCells(wasm,capture,patch,forced=new Set()){
  const jobs=planSelectedCellChanges(wasm,capture,patch,forced);
  const reference=capture.cells.find(c=>c.index===capture.referenceIndex).properties;
  const borderChanges=borders.filter(k=>has(patch,k)&&(forced.has(k)||!equalBorder(patch[k],reference[k])));
  let expected;
  if(borderChanges.length)expected=expectedSharedBorders(wasm,capture,patch,reference,borderChanges,forced);
  // Re-read each cell: a previous cell's changed shared edge is also this
  // cell's edge and must not be replaced with a stale captured value.
  for(const job of jobs){const current=wasm.getCellProperties(capture.sec,capture.ppi,capture.ci,job.index),changes=mergeSelectedCellPatch(reference,current,patch,forced);const result=wasm.setCellProperties(capture.sec,capture.ppi,capture.ci,job.index,changes);if(!result||result.ok!==true)throw Error('선택한 셀 속성을 변경하지 못했습니다.');}
  if(expected)for(const {index,edges} of expected){const after=wasm.getCellProperties(capture.sec,capture.ppi,capture.ci,index);for(const key of borders)if(!equalBorder(after[key],edges[key]))throw Error('공유 테두리 결과를 확인할 수 없어 변경을 취소했습니다.');}
  return jobs.length;
}

function expectedSharedBorders(wasm,capture,patch,reference,changed,forced){
  const {sec,ppi,ci,cellCount}=capture;
  if(cellCount>2000||typeof wasm.getCellInfo!=='function')throw Error('이 표의 공유 테두리를 확인할 수 없습니다.');
  const dimensions=wasm.getTableDimensions(sec,ppi,ci);
  if(!u32(dimensions?.rowCount)||!u32(dimensions?.colCount)||dimensions.rowCount*dimensions.colCount!==cellCount)throw Error('병합되거나 불규칙한 표의 테두리 일괄 변경은 아직 지원하지 않습니다.');
  const cells=Array.from({length:cellCount},(_,index)=>({index,info:wasm.getCellInfo(sec,ppi,ci,index),props:wasm.getCellProperties(sec,ppi,ci,index)}));
  const grid=new Map();
  for(const cell of cells){const {row,col,rowSpan,colSpan}=cell.info??{};if(!u32(row)||!u32(col)||row>=dimensions.rowCount||col>=dimensions.colCount||rowSpan!==1||colSpan!==1||grid.has(`${row},${col}`))throw Error('병합되거나 불규칙한 표의 테두리 일괄 변경은 아직 지원하지 않습니다.');grid.set(`${row},${col}`,cell)}
  const expected=cells.map(({index,props})=>({index,edges:Object.fromEntries(borders.map(k=>[k,clone(props[k])]))}));
  const requests=new Map(),dirs={borderLeft:[0,-1,'borderRight'],borderRight:[0,1,'borderLeft'],borderTop:[-1,0,'borderBottom'],borderBottom:[1,0,'borderTop']};
  for(const index of capture.cells.map(c=>c.index)){
    const cell=cells[index],merged=mergeSelectedCellPatch(reference,cell.props,patch,forced);
    for(const key of changed){const [dr,dc,opposite]=dirs[key],neighbor=grid.get(`${cell.info.row+dr},${cell.info.col+dc}`),side=merged[key];
      const edge=neighbor?[`${index}:${key}`,`${neighbor.index}:${opposite}`].sort().join('|'):`${index}:${key}`;
      if(requests.has(edge)&&!equalBorder(requests.get(edge),side))throw Error('같은 공유 테두리에 서로 다른 설정을 적용할 수 없습니다.');
      requests.set(edge,side);expected[index].edges[key]=clone(side);if(neighbor)expected[neighbor.index].edges[opposite]=clone(side);
    }
  }
  return expected;
}

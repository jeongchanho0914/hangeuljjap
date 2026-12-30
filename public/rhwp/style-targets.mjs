const integer=n=>Number.isSafeInteger(n)&&n>=0;
const read=x=>typeof x==='string'?JSON.parse(x):x;

/** Validate the complete selection before any document changes. */
export function planStyleTargets(bridge,targets,styleId,scope={}){
  if(!integer(styleId))throw Error('유효하지 않은 스타일입니다.');
  const styles=read(bridge.getStyleList());
  if(!Array.isArray(styles)||!styles.some(x=>x?.id===styleId))throw Error('스타일을 찾을 수 없습니다.');
  const style=styles.find(x=>x.id===styleId);
  if(style.type!==0&&style.type!==1)throw Error('이 스타일 유형은 아직 지원하지 않습니다. 문서가 변경되지 않았습니다.');
  if(!Array.isArray(targets)||!targets.length)throw Error('스타일을 적용할 문단이 없습니다.');
  const sectionCount=bridge.getSectionCount(),result=[],seen=new Set();let model;
  if(!integer(sectionCount)||sectionCount===0)throw Error('문서 구역을 확인할 수 없습니다.');
  for(const target of targets){
    if(!integer(target?.sec)||target.sec>=sectionCount)throw Error('선택한 구역을 확인할 수 없습니다.');
    const count=bridge.getParagraphCount(target.sec);if(!integer(count))throw Error('문단 수를 확인할 수 없습니다.');
    let item;
    if(target.kind==='body'){
      if(!integer(target.para)||target.para>=count)throw Error('선택한 문단을 확인할 수 없습니다.');
      item={kind:'body',sec:target.sec,para:target.para};
    }else{
      let parentPara,controlIdx,cellIdx,cellParaIdx;
      if(target.kind==='cellPath'){
        if(!Array.isArray(target.path)||target.path.length!==1)throw Error('중첩 표에는 스타일 적용을 아직 지원하지 않습니다. 문서가 변경되지 않았습니다.');
        parentPara=target.parentPara;({controlIndex:controlIdx,cellIndex:cellIdx,cellParaIndex:cellParaIdx}=target.path[0]);
      }else if(target.kind==='cell'){
        ({parentPara,controlIdx,cellIdx,cellParaIdx}=target);
      }else throw Error('선택한 문단 유형은 스타일 적용을 지원하지 않습니다.');
      if(![parentPara,controlIdx,cellIdx,cellParaIdx].every(integer)||parentPara>=count)throw Error('표의 선택 범위를 확인할 수 없습니다.');
      const dims=read(bridge.getTableDimensions(target.sec,parentPara,controlIdx));
      if(!integer(dims?.cellCount)||cellIdx>=dims.cellCount)throw Error('선택한 표 셀을 확인할 수 없습니다.');
      const cellCount=bridge.getCellParagraphCount(target.sec,parentPara,controlIdx,cellIdx);
      if(!integer(cellCount)||cellParaIdx>=cellCount)throw Error('선택한 셀 문단을 확인할 수 없습니다.');
      // Cell-block targets can omit descendant lists. Refuse the whole command
      // if this cell contains a nested table; never silently skip visible text.
      if(!model){const doc=bridge.borrowDocumentHandle?.();if(!doc)throw Error('표 구조를 확인할 수 없습니다.');model=read(doc.getCursorModel());if(!Array.isArray(model?.lists))throw Error('표 구조를 확인할 수 없습니다.');}
      const roots=model.lists.filter(x=>x?.isCell===true&&x.hostListId===0&&x.sectionIndex===target.sec&&x.hostPara===parentPara&&x.controlIndex===controlIdx&&x.cellIndex===cellIdx);
      if(roots.length!==1||!integer(roots[0].listId))throw Error('표 구조를 확인할 수 없습니다.');
      if(model.lists.some(x=>x?.isCell===true&&x.hostListId===roots[0].listId))throw Error('중첩 표가 포함된 셀에는 스타일 적용을 아직 지원하지 않습니다. 문서가 변경되지 않았습니다.');
      item={kind:'cell',sec:target.sec,parentPara,controlIdx,cellIdx,cellParaIdx};
    }
    const key=JSON.stringify(item);if(!seen.has(key)){seen.add(key);result.push(item)}
  }
  if(style.type===1)verifyWholeParagraphSelection(bridge,result,scope);
  return result;
}

function verifyWholeParagraphSelection(bridge,targets,scope){
  const fail=()=>{throw Error('글자 스타일은 문단이나 표 셀의 글자를 전부 선택했을 때만 적용할 수 있습니다. 문서가 변경되지 않았습니다.')};
  const block=scope?.block;
  if(block){
    if(!Array.isArray(block.cellIndices)||!block.cellIndices.length||!integer(block.sec)||!integer(block.ppi)||!integer(block.ci)||block.cellPath?.length>1)fail();
    const cells=new Set(block.cellIndices);if(cells.size!==block.cellIndices.length||[...cells].some(x=>!integer(x)))fail();
    const expected=new Set();for(const cell of cells){const n=bridge.getCellParagraphCount(block.sec,block.ppi,block.ci,cell);if(!integer(n)||n<1)fail();for(let p=0;p<n;p++)expected.add(`${block.sec}:${block.ppi}:${block.ci}:${cell}:${p}`)}
    if(targets.some(t=>t.kind!=='cell'||!expected.delete(`${t.sec}:${t.parentPara}:${t.controlIdx}:${t.cellIdx}:${t.cellParaIdx}`))||expected.size)fail();
    return;
  }
  const a=scope?.range?.start,b=scope?.range?.end;
  if(!a||!b||![a.sectionIndex,a.paragraphIndex,a.charOffset,b.sectionIndex,b.paragraphIndex,b.charOffset].every(integer))fail();
  const aCell=a.parentParaIndex!==undefined,bCell=b.parentParaIndex!==undefined;
  if(aCell!==bCell)fail();
  if(!aCell){
    if(a.cellPath?.length||b.cellPath?.length||a.isTextBox||b.isTextBox||a.sectionIndex>b.sectionIndex||a.charOffset!==0)fail();
    const lastLength=bridge.getParagraphLength(b.sectionIndex,b.paragraphIndex);
    if(!integer(lastLength)||b.charOffset!==lastLength)fail();
    // A trailing empty paragraph has the same position at both boundaries.
    // Only a proven selection of the entire document may style that paragraph.
    if(lastLength===0&&(a.sectionIndex!==0||a.paragraphIndex!==0||b.sectionIndex!==bridge.getSectionCount()-1||b.paragraphIndex!==bridge.getParagraphCount(b.sectionIndex)-1||a.sectionIndex===b.sectionIndex&&a.paragraphIndex===b.paragraphIndex))fail();
    const body=targets.filter(t=>t.kind==='body');let expected=0;
    for(let sec=a.sectionIndex;sec<=b.sectionIndex;sec++){const n=bridge.getParagraphCount(sec),first=sec===a.sectionIndex?a.paragraphIndex:0,last=sec===b.sectionIndex?b.paragraphIndex:n-1;if(!integer(n)||first>last||last>=n)fail();for(let p=first;p<=last;p++){if(!body.some(t=>t.sec===sec&&t.para===p))fail();expected++}}
    if(body.length!==expected)fail();
    return;
  }
  const parse=p=>{const path=p.cellPath?.length?p.cellPath:[{controlIndex:p.controlIndex,cellIndex:p.cellIndex,cellParaIndex:p.cellParaIndex}];return path.length===1?path[0]:null};
  const ac=parse(a),bc=parse(b);if(!ac||!bc||a.sectionIndex!==b.sectionIndex||a.parentParaIndex!==b.parentParaIndex||ac.controlIndex!==bc.controlIndex||ac.cellIndex!==bc.cellIndex||![a.parentParaIndex,ac.controlIndex,ac.cellIndex,ac.cellParaIndex,bc.cellParaIndex].every(integer)||ac.cellParaIndex>bc.cellParaIndex||a.charOffset!==0)fail();
  const len=bridge.getCellParagraphLengthByPath(b.sectionIndex,b.parentParaIndex,JSON.stringify([{controlIndex:bc.controlIndex,cellIndex:bc.cellIndex,cellParaIndex:bc.cellParaIndex}]));
  if(!integer(len)||len===0||b.charOffset!==len||targets.length!==bc.cellParaIndex-ac.cellParaIndex+1)fail();
  for(let i=0;i<targets.length;i++){const t=targets[i];if(t.kind!=='cell'||t.sec!==a.sectionIndex||t.parentPara!==a.parentParaIndex||t.controlIdx!==ac.controlIndex||t.cellIdx!==ac.cellIndex||t.cellParaIdx!==ac.cellParaIndex+i)fail()}
}
/** Called only inside the existing snapshot-backed command. */
export function applyStyleTargets(bridge,targets,styleId){
  for(const t of targets){
    const value=t.kind==='body'?bridge.applyStyle(t.sec,t.para,styleId):bridge.applyCellStyle(t.sec,t.parentPara,t.controlIdx,t.cellIdx,t.cellParaIdx,styleId);
    if(read(value)?.ok!==true)throw Error('스타일을 적용하지 못해 변경을 취소했습니다.');
  }
}

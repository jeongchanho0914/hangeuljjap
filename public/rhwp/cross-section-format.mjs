/** Apply a body selection spanning sections as one undoable transaction. */
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const read=value=>typeof value==='string'?JSON.parse(value):value;
const selected=(a,b,sec,para,off)=>
  (sec>a.sectionIndex || sec===a.sectionIndex && (para>a.paragraphIndex || para===a.paragraphIndex && off>=a.charOffset)) &&
  (sec<b.sectionIndex || sec===b.sectionIndex && (para<b.paragraphIndex || para===b.paragraphIndex && off<b.charOffset));

/** Match visible text highlights to the same body range used for formatting. */
export function getBodySelectionRects(bridge,start,end){
  if(!start||!end||!integer(start.sectionIndex)||!integer(end.sectionIndex)||start.sectionIndex>end.sectionIndex)throw Error('선택한 구역을 확인할 수 없습니다.');
  if(start.sectionIndex===end.sectionIndex)return bridge.getSelectionRects(start.sectionIndex,start.paragraphIndex,start.charOffset,end.paragraphIndex,end.charOffset);
  const count=bridge.getSectionCount();if(!integer(count)||end.sectionIndex>=count)throw Error('선택한 구역을 확인할 수 없습니다.');
  const result=[];
  for(let sec=start.sectionIndex;sec<=end.sectionIndex;sec++){
    const paragraphs=bridge.getParagraphCount(sec);if(!integer(paragraphs)||paragraphs<1)throw Error('선택한 문단을 확인할 수 없습니다.');
    const a=sec===start.sectionIndex?start.paragraphIndex:0,ao=sec===start.sectionIndex?start.charOffset:0;
    const b=sec===end.sectionIndex?end.paragraphIndex:paragraphs-1,bo=sec===end.sectionIndex?end.charOffset:bridge.getParagraphLength(sec,b);
    if(![a,ao,b,bo].every(integer)||a>=paragraphs||b>=paragraphs||a>b||ao>bridge.getParagraphLength(sec,a)||bo>bridge.getParagraphLength(sec,b))throw Error('선택한 글자 범위를 확인할 수 없습니다.');
    const rects=bridge.getSelectionRects(sec,a,ao,b,bo);if(!Array.isArray(rects))throw Error('선택 표시를 확인할 수 없습니다.');result.push(...rects);
  }
  return result;
}

// A selected body-range table is highlighted as a whole by the editor. Its
// text lives in separate lists and must therefore be formatted explicitly.
function selectedTableSpans(bridge, first, last, counts,{includeEmpty=false}={}){
  const doc=bridge.borrowDocumentHandle?.();
  if(!doc)throw Error('선택한 표의 구조를 확인할 수 없습니다.');
  const controls=read(doc.getControls());
  if(!Array.isArray(controls))throw Error('선택한 표의 구조를 확인할 수 없습니다.');
  const offsets=[];let total=0;for(const count of counts){offsets.push(total);total+=count;}
  const roots=[];
  for(const c of controls){
    if(c?.ctrlId!=='tbl'||c.list!==0)continue;
    if(!integer(c.para)||!integer(c.controlIndex))throw Error('표의 위치를 확인할 수 없습니다.');
    let sec=offsets.length-1;while(sec>0&&c.para<offsets[sec])sec--;
    const para=c.para-offsets[sec];if(!integer(para)||para>=counts[sec])throw Error('표의 위치를 확인할 수 없습니다.');
    if(sec<first.sectionIndex||sec>last.sectionIndex||sec===first.sectionIndex&&para<first.paragraphIndex||sec===last.sectionIndex&&para>last.paragraphIndex)continue;
    const positions=read(doc.getControlTextPositions(sec,para));const off=positions?.[c.controlIndex];
    if(!integer(off))throw Error('표의 선택 범위를 확인할 수 없습니다.');
    if(selected(first,last,sec,para,off))roots.push({sec,para,control:c.controlIndex});
  }
  if(!roots.length)return [];
  const model=read(doc.getCursorModel());
  if(!Array.isArray(model?.lists))throw Error('선택한 표의 구조를 확인할 수 없습니다.');
  if(model.lists.length>100000)throw Error('선택한 표의 범위가 너무 큽니다.');
  const seen=new Set(),result=[],byHost=new Map();
  for(const item of model.lists){
    if(item?.isCell!==true)continue;
    if(![item.hostListId,item.sectionIndex,item.hostPara,item.controlIndex].every(integer))throw Error('선택한 표의 구조를 확인할 수 없습니다.');
    const key=`${item.hostListId}:${item.sectionIndex}:${item.hostPara}`;
    let groups=byHost.get(key);if(!groups)byHost.set(key,groups=new Map());
    let group=groups.get(item.controlIndex);if(!group)groups.set(item.controlIndex,group=[]);group.push(item);
  }
  const children=(host,sec,para)=>byHost.get(`${host}:${sec}:${para}`)??new Map();
  function visitGroup(group,sec,parentPara,prefix){
    if(!group.length||!integer(group[0].cellCount)||group[0].cellCount!==group.length)throw Error('선택한 표의 셀을 확인할 수 없습니다.');
    const indexes=new Set();
    for(const cell of group){
      if(!integer(cell.listId)||seen.has(cell.listId)||!integer(cell.cellIndex)||!integer(cell.controlIndex)||!integer(cell.paraCount)||cell.cellCount!==group.length||indexes.has(cell.cellIndex))throw Error('선택한 표의 셀을 확인할 수 없습니다.');
      seen.add(cell.listId);indexes.add(cell.cellIndex);
      for(let para=0;para<cell.paraCount;para++){
        const path=[...prefix,{controlIndex:cell.controlIndex,cellIndex:cell.cellIndex,cellParaIndex:para}];
        const len=bridge.getCellParagraphLengthByPath(sec,parentPara,JSON.stringify(path));
        if(!integer(len))throw Error('선택한 표의 글자를 확인할 수 없습니다.');
        const pos={sectionIndex:sec,paragraphIndex:para,charOffset:0,parentParaIndex:parentPara,controlIndex:path[0].controlIndex,cellIndex:path[0].cellIndex,cellParaIndex:para,cellPath:path};
        if(len||includeEmpty)result.push([pos,{...pos,charOffset:len}]);
        const descendants=children(cell.listId,sec,para);
        for(const nested of descendants.values())visitGroup(nested,sec,parentPara,path);
      }
    }
  }
  for(const table of roots){
    const group=children(0,table.sec,table.para).get(table.control)??[];
    const dimensions=bridge.getTableDimensions(table.sec,table.para,table.control);
    if(!integer(dimensions?.cellCount)||dimensions.cellCount!==group.length)throw Error('선택한 표의 셀을 확인할 수 없습니다.');
    visitGroup(group,table.sec,table.para,[]);
  }
  return result;
}

/** Collect each paragraph selected in the body and highlighted tables. */
export function getBodyParagraphTargets(bridge,start,end){
  const isBody=p=>p&&integer(p.sectionIndex)&&integer(p.paragraphIndex)&&integer(p.charOffset)&&p.parentParaIndex===undefined&&!p.cellPath?.length&&!p.isTextBox;
  if(!isBody(start)||!isBody(end))throw Error('선택한 본문 문단을 확인할 수 없습니다.');
  const order=(a,b)=>a.sectionIndex-b.sectionIndex||a.paragraphIndex-b.paragraphIndex||a.charOffset-b.charOffset;
  const [first,last]=order(start,end)<=0?[start,end]:[end,start];
  const n=bridge.getSectionCount();if(!integer(n)||last.sectionIndex>=n)throw Error('선택한 구역을 확인할 수 없습니다.');
  const counts=[];for(let sec=0;sec<n;sec++){const count=bridge.getParagraphCount(sec);if(!integer(count)||count<1)throw Error('선택한 문단을 확인할 수 없습니다.');counts.push(count)}
  if(first.paragraphIndex>=counts[first.sectionIndex]||last.paragraphIndex>=counts[last.sectionIndex]||first.charOffset>bridge.getParagraphLength(first.sectionIndex,first.paragraphIndex)||last.charOffset>bridge.getParagraphLength(last.sectionIndex,last.paragraphIndex))throw Error('선택한 문단이 변경됐습니다.');
  const result=[];
  for(let sec=first.sectionIndex;sec<=last.sectionIndex;sec++){
    const from=sec===first.sectionIndex?first.paragraphIndex:0,to=sec===last.sectionIndex?last.paragraphIndex:counts[sec]-1;
    for(let para=from;para<=to;para++)result.push({kind:'body',sec,para});
  }
  for(const [position] of selectedTableSpans(bridge,first,last,counts,{includeEmpty:true}))result.push({kind:'cellPath',sec:position.sectionIndex,parentPara:position.parentParaIndex,path:position.cellPath});
  return result;
}
export function makeCharFormatCommand(SnapshotCommand, CharCommand, start, end, props) {
  // Preserve the underlying guard for ambiguous table, note, or malformed selections.
  const isBody = p => p && Number.isSafeInteger(p.sectionIndex) && p.sectionIndex >= 0 &&
    Number.isSafeInteger(p.paragraphIndex) && p.paragraphIndex >= 0 &&
    Number.isSafeInteger(p.charOffset) && p.charOffset >= 0 &&
    p.parentParaIndex === undefined && !p.cellPath?.length && !p.isTextBox;
  if (!isBody(start) || !isBody(end) || start.sectionIndex > end.sectionIndex ||
      start.sectionIndex===end.sectionIndex&&(start.paragraphIndex>end.paragraphIndex||start.paragraphIndex===end.paragraphIndex&&start.charOffset>=end.charOffset)) return new CharCommand(start, end, props);
  const first={...start},last={...end};
  function plan(bridge){
    const sectionCount=bridge.getSectionCount();
    if (!Number.isSafeInteger(sectionCount) || last.sectionIndex >= sectionCount) throw Error('선택한 구역을 확인할 수 없습니다.');
    const spans=[],counts=[];
    for(let section=0;section<sectionCount;section++){
      const count=bridge.getParagraphCount(section);
      if(!Number.isSafeInteger(count) || count<1) throw Error('선택한 문단을 확인할 수 없습니다.');
      counts.push(count);
    }
    for(let section=first.sectionIndex;section<=last.sectionIndex;section++){
      const count=counts[section];
      const a=section===first.sectionIndex?first:{sectionIndex:section,paragraphIndex:0,charOffset:0};
      const b=section===last.sectionIndex?last:{sectionIndex:section,paragraphIndex:count-1,charOffset:bridge.getParagraphLength(section,count-1)};
      if(a.paragraphIndex>=count||b.paragraphIndex>=count||a.paragraphIndex>b.paragraphIndex ||
        a.charOffset>bridge.getParagraphLength(section,a.paragraphIndex)|| b.charOffset>bridge.getParagraphLength(section,b.paragraphIndex)) throw Error('선택한 글자 범위가 변경됐습니다.');
      spans.push([a,b]);
    }
    const tableSpans=selectedTableSpans(bridge,first,last,counts);
    return {spans,tableSpans};
  }
  let command=null;
  function execute(bridge){
    if(command)return command.execute(bridge);
    const initial=plan(bridge);
    if(first.sectionIndex===last.sectionIndex&&!initial.tableSpans.length){
      command=new CharCommand(first,last,props);return command.execute(bridge);
    }
    command = new SnapshotCommand('applyCharFormatAcrossSections', first, first, active => {
    const {spans,tableSpans}=plan(active);spans.push(...tableSpans);
    const guarded=new Proxy(active,{get(target,key){
      const value=Reflect.get(target,key,target);
      if(typeof value!=='function')return value;
      if(key==='applyCharFormat'||key==='applyCharFormatInCellByPath')return (...args)=>{
        const result=value.apply(target,args),parsed=read(result);
        if(!parsed||parsed.ok!==true)throw Error('글자 서식을 적용하지 못했습니다.');
        return result;
      };
      return value.bind(target);
    }});
    let any=false;
    for(const [a,b] of spans){const inner=new CharCommand(a,b,props);inner.execute(guarded);if(!inner.isNoOp())any=true;}
    return any?{...first}:null;
    });
    return command.execute(bridge);
  }
  return {type:'applyCharFormat', timestamp:Date.now(), execute, undo:doc=>command.undo(doc),
    failureRecovery:()=>command?.failureRecovery?.()??'unknown', retainOnFailure:()=>command?.retainOnFailure?.()??false,
    isNoOp:()=>command?.isNoOp?.()??false, snapshotResourceCount:()=>command?.snapshotResourceCount?.()??0,
    discard:doc=>command?.discard?.(doc), mergeWith:()=>null};
}

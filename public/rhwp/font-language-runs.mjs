/** Build per-run font formatting without flattening other language fonts.
 * The caller captures shape runs and handles atomic rollback if applying a job fails.
 */
export function planFontLanguageRuns(wasm, start, end, entries, changes) {
  if (!start || !end || start.sectionIndex !== end.sectionIndex ||
      (start.parentParaIndex === undefined) !== (end.parentParaIndex === undefined)) {
    throw Error('서로 다른 구역 또는 편집 영역의 글꼴을 한 번에 바꿀 수 없습니다.');
  }
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  if (!integer(start.sectionIndex) || !integer(start.charOffset) || !integer(end.charOffset)) throw Error('선택한 글자 범위를 확인할 수 없습니다.');
  const inCell = start.parentParaIndex !== undefined;
  if (!inCell && (!integer(start.paragraphIndex) || !integer(end.paragraphIndex) || start.paragraphIndex > end.paragraphIndex || (start.paragraphIndex === end.paragraphIndex && start.charOffset > end.charOffset))) throw Error('선택한 본문 범위를 확인할 수 없습니다.');
  if (inCell) {
    if (start.parentParaIndex !== end.parentParaIndex) throw Error('서로 다른 표 셀을 한 번에 바꿀 수 없습니다.');
    const path = p => p.cellPath?.length ? p.cellPath : [{controlIndex:p.controlIndex,cellIndex:p.cellIndex,cellParaIndex:p.cellParaIndex}];
    const a=path(start), b=path(end);
    if (!a.length || a.length !== b.length || [...a,...b].some(part=>!part || !integer(part.controlIndex) || !integer(part.cellIndex) || !integer(part.cellParaIndex))) throw Error('표 셀 경로를 확인할 수 없습니다.');
    const firstPara = a[a.length - 1].cellParaIndex, lastPara = b[b.length - 1].cellParaIndex;
    if (!integer(start.parentParaIndex) || firstPara > lastPara || (firstPara === lastPara && start.charOffset > end.charOffset)) throw Error('선택한 표 셀 범위를 확인할 수 없습니다.');
    if (!a.length || a.length !== b.length || a.some((part,i)=>!part || !b[i] ||
      part.controlIndex !== b[i].controlIndex || part.cellIndex !== b[i].cellIndex ||
      (i < a.length - 1 && part.cellParaIndex !== b[i].cellParaIndex))) {
      throw Error('서로 다른 표 셀을 한 번에 바꿀 수 없습니다.');
    }
  }
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw Error('글꼴 변경 정보가 올바르지 않습니다.');
  const updates=Object.entries(changes);
  if (!updates.length || updates.some(([index,name])=>!/^[0-6]$/.test(index) || typeof name !== 'string' || !name)) {
    throw Error('언어별 글꼴 변경 정보가 올바르지 않습니다.');
  }
  const jobs=new Map();
  for (const entry of entries) {
    if (!Array.isArray(entry.beforeRuns) || !entry.beforeRuns.length) throw Error('기존 글자 모양을 확인할 수 없습니다.');
    const planned=[];
    for (const run of entry.beforeRuns) {
      const props=inCell ? wasm.getCellCharPropertiesAtByPath(start.sectionIndex,start.parentParaIndex,entry.cellPathJson,run.startOffset)
        : wasm.getCharPropertiesAt(start.sectionIndex,entry.paraIndex,run.startOffset);
      const names=props?.fontFamilies;
      if (!Array.isArray(names) || names.length !== 7 || names.some(name=>typeof name !== 'string' || !name)) {
        throw Error('기존 언어별 글꼴을 확인할 수 없어 변경하지 않았습니다.');
      }
      const requested=[...names];for(const [index,name] of updates)requested[Number(index)]=name;
      const ids=requested.map((name,index)=>wasm.findOrCreateFontIdForLang(index,name));
      if (ids.some(id=>!Number.isSafeInteger(id) || id<0)) throw Error('글꼴을 등록할 수 없어 변경하지 않았습니다.');
      planned.push({startOffset:run.startOffset,endOffset:run.endOffset,fontIds:ids});
    }
    jobs.set(entry,planned);
  }
  return jobs;
}

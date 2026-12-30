/** Inspect exactly the same top-level paragraph interval as mergeTableWithNext.
 * A whitespace-only paragraph still contains user data and must not be drained. */
export function checkTableAttach(service, sectionIndex, paragraphIndex) {
  try {
    if (!service || !Number.isSafeInteger(sectionIndex) || sectionIndex < 0 || !Number.isSafeInteger(paragraphIndex) || paragraphIndex < 0) throw Error('invalid position');
    const sectionCount=service.getParagraphCount(sectionIndex);
    if(!Number.isSafeInteger(sectionCount) || paragraphIndex >= sectionCount) throw Error('invalid section');
    let offset=0;
    for(let i=0;i<sectionIndex;i++) {const n=service.getParagraphCount(i);if(!Number.isSafeInteger(n)||n<0)throw Error('invalid section length');offset+=n;if(!Number.isSafeInteger(offset))throw Error('section overflow');}
    const raw=service.getControls();
    const all=typeof raw==='string'?JSON.parse(raw):raw;
    if(!Array.isArray(all))throw Error('invalid control list');
    const roots=all.filter(x=>x?.list===0 && Number.isSafeInteger(x.para) && x.para>=offset && x.para<offset+sectionCount);
    const next=roots.filter(x=>x.ctrlId==='tbl' && x.para>offset+paragraphIndex).reduce((m,x)=>Math.min(m,x.para),Infinity);
    if(!Number.isFinite(next))return {ok:false,message:'붙일 다음 표를 찾을 수 없습니다.'};
    for(let p=paragraphIndex+1;p<=next-offset;p++) {
      const n=service.getParagraphLength(sectionIndex,p);
      if(!Number.isSafeInteger(n)||n<0)throw Error('invalid paragraph length');
      if(n>0)return {ok:false,message:'두 표 사이에 글자나 공백이 있습니다. 내용을 확인한 뒤 표를 붙여 주세요.'};
      const controls=roots.filter(x=>x.para===offset+p);
      if(p<next-offset && controls.length || p===next-offset && (controls.length!==1 || controls[0].ctrlId!=='tbl'))return {ok:false,message:'두 표 사이에 다른 개체가 있습니다. 내용을 확인한 뒤 표를 붙여 주세요.'};
    }
    return {ok:true};
  } catch {return {ok:false,message:'표 사이의 내용을 확인할 수 없어 표를 붙이지 않았습니다.'};}
}

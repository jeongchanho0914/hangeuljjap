const current = c => ({mode:c.headerFooterMode,section:c.hfSectionIdx,applyTo:c.hfApplyTo,para:c.hfParaIdx,offset:c.hfCharOffset});
export function headerPendingAnchor(c){return {__rhwpHeaderPending:true,...current(c)}}
export function headerPendingMatches(h, anchor) {
  if (!anchor?.__rhwpHeaderPending || !h.cursor.isInHeaderFooter()) return false;
  const p=current(h.cursor);
  if(h.isComposing&&h.compositionAnchor)p.offset=h.compositionAnchor.charOffset;
  return ['mode','section','applyTo','para','offset'].every(k=>p[k]===anchor[k]);
}
export function advanceHeaderPending(h, offset){
  if(h.pendingCharShapeAnchor?.__rhwpHeaderPending && h.cursor.isInHeaderFooter())h.pendingCharShapeAnchor={...headerPendingAnchor(h.cursor),offset};
}
export function headerPendingPreview(base,pending){
  const out={...base,...pending};
  if(pending?.fontLanguageChanges&&Array.isArray(base.fontFamilies)){
    out.fontFamilies=base.fontFamilies.map((v,i)=>pending.fontLanguageChanges[i]??v);out.fontFamily=out.fontFamilies[0];
  }
  return out;
}
function requireResult(value){
  const result=typeof value==='string'?JSON.parse(value):value;
  if(!result || result.ok!==true)throw Error('머리말 글자 서식을 적용하지 못했습니다.');
  return result;
}
export function applyHeaderPending(w,target,para,offset,length,style){
  if(!style || length<=0)return;
  requireResult(w.applyCharFormatInHeaderFooter(target.sectionIdx,target.isHeader,target.applyTo,para,offset,para,offset+length,JSON.stringify(style)));
}
export function applyHeaderPendingRange(w,target,start,end,style){
  if(!style)return;
  requireResult(w.applyCharFormatInHeaderFooter(target.sectionIdx,target.isHeader,target.applyTo,start.paraIdx,start.charOffset,end.paraIdx,end.charOffset,JSON.stringify(style)));
}
export function restoreHeaderSnapshot(w,snapshot,error){
  try{w.restoreSnapshot(snapshot)}
  catch(restore){
    if(typeof globalThis.alert==='function')globalThis.alert('머리말 편집 실패 후 복구하지 못해 문서 일부가 바뀌었을 수 있습니다. 저장하기 전에 문서 내용을 확인해 주세요.');
    throw new AggregateError([error,restore],'머리말 입력 실패 후 문서 복구에 실패했습니다.');
  }finally{w.discardSnapshot(snapshot)}
}
export function insertHeaderWithPending(w,target,para,offset,text,style){
  if(!style){w.insertTextInHeaderFooter(target.sectionIdx,target.isHeader,target.applyTo,para,offset,text);return}
  const snapshot=w.saveSnapshot();
  try{
    w.insertTextInHeaderFooter(target.sectionIdx,target.isHeader,target.applyTo,para,offset,text);
    applyHeaderPending(w,target,para,offset,[...text].length,style);
  }catch(error){restoreHeaderSnapshot(w,snapshot,error);throw error}
  w.discardSnapshot(snapshot);
}

/** Track intentional edits after populating the first selected cell. */
export function trackCellDialogIntent(d) {
  d.__cellDialogDirty = {background:false,backgroundAll:false,fillColor:false,patternColor:false,patternType:false,diagonal:false,diagonalLine:false,diagonalWidth:false,diagonalColor:false,diagonalSlash:false,diagonalBackSlash:false,centerLine:false};
  const bind=(el,keys,events)=>{if(!el?.addEventListener)return;for(const type of events)el.addEventListener(type,()=>{for(const key of keys)d.__cellDialogDirty[key]=true})};
  bind(d.bgNoneRadio,['background'],['click','change']);
  bind(d.bgColorRadio,['background','fillColor'],['click','change']);
  for(const [el,key] of [[d.bgColorPicker,'fillColor'],[d.bgPatternColorPicker,'patternColor'],[d.bgPatternTypeSelect,'patternType']])bind(el,['background',key],['input','change']);
  for(const [el,key] of [[d.diagLineTypeSelect,'diagonalLine'],[d.diagWidthSelect,'diagonalWidth'],[d.diagColorInput,'diagonalColor']])bind(el,['diagonal',key],['input','change']);
  for(const el of d.diagButtons??[])el.addEventListener('click',()=>{
    const dirty=d.__cellDialogDirty,kind=el.dataset?.kind;dirty.diagonal=true;
    if(kind==='slash'){dirty.diagonalSlash=true;if(d.diagSlashBits)dirty.centerLine=true}
    else if(kind==='backSlash'){dirty.diagonalBackSlash=true;if(d.diagBackSlashBits)dirty.centerLine=true}
    else if(kind==='centerLine'){dirty.centerLine=true;if(d.diagCenterLine!=='NONE')dirty.diagonalSlash=dirty.diagonalBackSlash=true}
  });
}

/** Keep untouched categories out of individual-cell updates.  The first
 * selected cell's border fill cannot serve as the base for other cells. */
export function filterCellDialogPayload(dialog,props,target) {
  if(target.kind!=='cells' && target.kind!=='zone') return props;
  const next={...props};delete next.borderFillId;
  if(target.kind==='zone' && next.borderPaintSides?.some(Boolean)) { for(const [i,key] of ['borderLeft','borderRight','borderTop','borderBottom'].entries()) if(!next.borderPaintSides[i]) delete next[key]; delete next.borderPaintSides; }
  else if(!next.borderPaintSides?.some(Boolean)) for(const key of ['borderLeft','borderRight','borderTop','borderBottom','borderPaintSides'])delete next[key];
  if(!dialog.__cellDialogDirty?.background) for(const key of ['fillType','fillColor','patternColor','patternType'])delete next[key];
  else if(!dialog.__cellDialogDirty.backgroundAll && next.fillType==='solid') for(const key of ['fillColor','patternColor','patternType'])if(!dialog.__cellDialogDirty[key])delete next[key];
  for(const key of ['diagonalLine','diagonalSlash','diagonalBackSlash','diagonalWidth','diagonalColor','centerLine'])if(!dialog.__cellDialogDirty?.[key])delete next[key];
  return next;
}

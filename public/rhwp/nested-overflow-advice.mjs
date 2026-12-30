/** Read rendered cell widths conservatively. A missing or invalid observation
 * is unknown, not evidence of clipping. Measurements are document pixels. */
export function captureVisibleWidths(wasm, pos) {
  if (!wasm || !pos || !Array.isArray(pos.cellPath) || pos.cellPath.length < 2 ||
      typeof wasm.getTableCellBboxesByPath !== 'function') return null;
  try {
    const boxes=wasm.getTableCellBboxesByPath(pos.sectionIndex,pos.parentParaIndex,JSON.stringify(pos.cellPath));
    if(!Array.isArray(boxes))return null;
    const map=new Map();
    for(const b of boxes){
      if(!Number.isSafeInteger(b?.row)||b.row<0||!Number.isSafeInteger(b?.col)||b.col<0||
         b.rowSpan!==1||b.colSpan!==1||!Number.isFinite(b.w)||b.w<=0)continue;
      const key=`${b.row}:${b.col}`;
      // Cells may have several rendered page fragments. The widest observed
      // fragment is the best available view, rather than a split fragment.
      map.set(key,Math.max(map.get(key)??0,b.w));
    }
    return map.size?map:null;
  } catch {return null;}
}

/** Only report a newly narrower view of a previously rendered original cell.
 * The engine accepts only a rectangular, unmerged grid for these operations. */
export function hasNewHorizontalClipping(before,after,insertCol,count) {
  if(!(before instanceof Map)||!(after instanceof Map)||!Number.isSafeInteger(insertCol)||insertCol<0||!Number.isSafeInteger(count)||count<1)return false;
  for(const [key,width] of before){
    const match=/^(\d+):(\d+)$/.exec(key);if(!match||!Number.isFinite(width))continue;
    const row=Number(match[1]),col=Number(match[2]),newCol=col>=insertCol?col+count:col;
    const later=after.get(`${row}:${newCol}`);
    // Rounding of bounding boxes may differ by a fraction of a pixel.
    if(Number.isFinite(later)&&later>0&&width-later>1.5)return true;
  }
  return false;
}

/** Optional nonblocking notice: failure to create a visual notification never
 * turns a successful document operation into a false error. */
export function notifyNestedClipping() {
  try {
    const d=globalThis.document;if(!d?.body||typeof d.createElement!=='function')return false;
    const id='nested-table-clipping-notice';d.getElementById(id)?.remove();
    const el=d.createElement('div');el.id=id;el.setAttribute('role','status');el.setAttribute('aria-live','polite');
    el.textContent='열 추가 후 안쪽 표 일부가 가려질 수 있습니다. 바깥 셀 크기와 쪽 경계를 확인해 주세요.';
    Object.assign(el.style,{position:'fixed',right:'16px',top:'16px',zIndex:'21000',maxWidth:'360px',padding:'12px 14px',borderRadius:'10px',background:'#17365c',color:'#fff',font:'13px/1.5 sans-serif',boxShadow:'0 8px 24px rgba(20,40,70,.2)',pointerEvents:'none'});
    d.body.appendChild(el);if(typeof globalThis.setTimeout==='function')globalThis.setTimeout(()=>el.remove(),8000);return true;
  } catch {return false;}
}

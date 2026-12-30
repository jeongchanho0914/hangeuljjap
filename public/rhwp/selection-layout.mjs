// Refine body selection geometry from the engine's rendered text layout.
// A paragraph is touched only if all selected characters are accounted for by
// its own text runs. Embedded controls and ambiguous layout keep raw geometry.
const MAX_PARAS=128,MAX_PAGES=4,MAX_RUNS=2000,MAX_RECTS=256,MAX_PARA_CHARS=20000,TOL=2,MAX_MS=24;
const now=()=>globalThis.performance?.now?.()??Date.now();
const parse=x=>typeof x==='string'?JSON.parse(x):x;
const valid=r=>r&&Number.isSafeInteger(r.pageIndex)&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0;
function intersects(rect,run){const y=Math.min(rect.y+rect.height,run.y+run.h)-Math.max(rect.y,run.y);return rect.pageIndex===run.pageIndex&&y>=Math.min(rect.height,run.h)*.45&&rect.x<run.right+TOL&&run.left<rect.x+rect.width+TOL}
// A hyperlink Field is reported as an unnamed control. Only treat those
// controls as text-only when every unnamed control is accounted for by one
// unique hyperlink in the same paragraph. Any unrecognised or mixed control
// continues to use the engine geometry, which may include an inline object.
function onlyHyperlinkFields(doc,sec,para,items){
 if(!items.length||typeof doc.getHyperlinkContext!=='function'||items.some(c=>c.ctrlId!==''||c.ctrlCh!==0||c.userDesc!==''))return false;
 try{
  const result=parse(doc.getHyperlinkContext(JSON.stringify({section:sec,para,cellPath:[]})));if(typeof result?.text!=='string'||result.text.length>MAX_PARA_CHARS*2)return false;const links=result.links,chars=Array.from(result.text);
  if(!Array.isArray(links)||links.length!==items.length||!links.length||new Set(links.map(x=>x?.fieldId)).size!==links.length)return false;
  return links.every(link=>Number.isSafeInteger(link?.fieldId)&&Number.isSafeInteger(link.start)&&Number.isSafeInteger(link.end)&&link.start>=0&&link.end>link.start&&link.end<=chars.length&&typeof link.text==='string'&&chars.slice(link.start,link.end).join('')===link.text);
 }catch{return false}
}
export function refineBodySelectionLayout(doc,sec,startPara,startOffset,endPara,endOffset,raw,clock=now){
 if(!Array.isArray(raw)||!raw.length||raw.length>MAX_RECTS||![sec,startPara,startOffset,endPara,endOffset].every(Number.isSafeInteger)||sec<0||startPara<0||startOffset<0||endPara<startPara||endOffset<0||endPara-startPara+1>MAX_PARAS)return raw;
 try{
  const started=clock(),exhausted=()=>clock()-started>MAX_MS;
  const pages=[...new Set(raw.filter(valid).map(r=>r.pageIndex))];if(!pages.length||pages.length>MAX_PAGES)return raw;
  const starts=parse(doc.getSectionStarts()),controls=parse(doc.getControls());if(!Array.isArray(starts)||!Number.isSafeInteger(starts[sec])||starts[sec]<0||!Array.isArray(controls))return raw;
  const groupedControls=new Map();for(const c of controls)if(c?.list===0&&Number.isSafeInteger(c.para)&&!['secd','cold'].includes(c.ctrlId)){let list=groupedControls.get(c.para);if(!list)groupedControls.set(c.para,list=[]);list.push(c)}
  const blocked=new Set();for(const [globalPara,items] of groupedControls){if(exhausted())return raw;const para=globalPara-starts[sec];if(para<startPara||para>endPara||!onlyHyperlinkFields(doc,sec,para,items))blocked.add(globalPara)}
  const grouped=new Map();let total=0;for(const page of pages){if(exhausted())return raw;const layout=parse(doc.getPageTextLayout(page));if(!Array.isArray(layout?.runs)||(total+=layout.runs.length)>MAX_RUNS)return raw;for(const r of layout.runs){if(r.secIdx!==sec||!Number.isSafeInteger(r.paraIdx)||r.paraIdx<startPara||r.paraIdx>endPara)continue;const item={...r,pageIndex:page};let list=grouped.get(r.paraIdx);if(!list)grouped.set(r.paraIdx,list=[]);list.push(item)}}
  const proposals=new Map(),ambiguous=new Set(),blockedRects=new Set();for(const [para,runs] of grouped)if(blocked.has(starts[sec]+para))for(const r of runs)if([r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>0&&r.h>0)for(let i=0;i<raw.length;i++)if(valid(raw[i])&&intersects(raw[i],{...r,left:r.x,right:r.x+r.w}))blockedRects.add(i);let incomplete=false;outer:for(let para=startPara;para<=endPara;para++){if(exhausted()){incomplete=true;break}
   if(blocked.has(starts[sec]+para))continue;const len=doc.getParagraphLength(sec,para),from=para===startPara?startOffset:0,to=para===endPara?endOffset:len;if(!Number.isSafeInteger(len)||len<0||len>MAX_PARA_CHARS||from>len||to>len||from>=to)continue;
   const chars=Array.from(doc.getTextRange(sec,para,0,len));if(chars.length!==len)continue;const intervals=[],fragments=[];let invalid=false;
   for(const r of grouped.get(para)??[]){const text=Array.from(r.text??''),start=r.charStart,end=start+text.length;if(!text.length||end<=from||start>=to)continue;
    if(!Number.isSafeInteger(start)||start<0||end>len||!Array.isArray(r.charX)||r.charX.length!==text.length+1||![r.x,r.y,r.w,r.h,...r.charX].every(Number.isFinite)||r.h<=0||text.some((ch,i)=>chars[start+i]!==ch)||r.charX.some((v,i)=>i>0&&v<r.charX[i-1])){invalid=true;break}
    const a=Math.max(from,start),b=Math.min(to,end),left=r.x+r.charX[a-start],right=r.x+r.charX[b-start];if(right<left||right>r.x+r.w+TOL||left<r.x-TOL){invalid=true;break}intervals.push([a,b]);if(right-left>.001)fragments.push({...r,left,right,startOffset:a,endOffset:b});
   }
   if(invalid||!intervals.length)continue;intervals.sort((a,b)=>a[0]-b[0]);let covered=from;for(const [a,b] of intervals){if(a!==covered){invalid=true;break}covered=b}if(invalid||covered!==to)continue;
   const lineFragments=new Map();for(const run of fragments){const indices=[];for(let i=0;i<raw.length;i++)if(valid(raw[i])&&intersects(raw[i],run))indices.push(i);if(indices.length!==1){invalid=true;break}const i=indices[0],current=lineFragments.get(i);if(current){current.left=Math.min(current.left,run.left);current.right=Math.max(current.right,run.right);current.spans.push(run)}else lineFragments.set(i,{left:run.left,right:run.right,spans:[run]})}
   if(invalid)continue;for(const [i,r] of lineFragments){if(exhausted()){incomplete=true;break outer}const old=raw[i];if(blockedRects.has(i))continue;if(proposals.has(i)){ambiguous.add(i);continue}if(!(r.left>=old.x-TOL&&r.right<=old.x+old.width+TOL&&r.right>r.left))continue;
    const ordered=[...r.spans].sort((a,b)=>a.startOffset-b.startOffset);if(ordered.some((v,j)=>j>0&&v.left<ordered[j-1].right-TOL))continue;
    let left=r.left,right=r.right;const end=old.x+old.width;function edge(offset){const result=parse(doc.getSelectionRects(sec,para,offset,para,offset+1));return Array.isArray(result)&&result.length===1&&valid(result[0])&&intersects(old,{...result[0],left:result[0].x,right:result[0].x+result[0].width,h:result[0].height})?result[0]:null}
    if(left>old.x+.5){const first=edge(ordered[0].startOffset);if(!first)continue;left=Math.min(left,first.x)}else left=old.x;
    if(right<end-.5){const last=edge(ordered.at(-1).endOffset-1);if(!last)continue;right=Math.max(right,last.x+last.width)}else right=end;
    if(left>=old.x-TOL&&right<=end+TOL&&right>left)proposals.set(i,{...old,x:left,width:right-left});
   }
  }
  if(incomplete||exhausted())return raw;let out=null;for(const [i,r] of proposals){if(ambiguous.has(i))continue;const old=raw[i];if(Math.abs(r.x-old.x)<.05&&Math.abs(r.width-old.width)<.05)continue;out??=raw.slice();out[i]=r}return out??raw;
 }catch{return raw}
}

import {editLinkSegment} from './link-edit.mjs';
import {prepareTargets,verifyTargets} from './verified-replace.mjs';
import {metadata,verifyMetadata} from './verified-metadata.mjs';
import {prepareOwnLinks,verifyOwnLinks,linkedMetadata,verifyLinkedMetadata} from './verified-linked.mjs';
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
const fail=message=>{throw Error(message)};
const asArray=(doc,name)=>{try{const raw=doc[name]();const val=typeof raw==='string'?JSON.parse(raw):raw;if(!Array.isArray(val))throw Error();return val}catch{return fail('문서의 연결 정보가 불완전해 바꾸기를 중단했습니다.')}};
function hitTarget(hit){
 if(!hit||![hit.sec,hit.para,hit.charOffset,hit.length].every(integer)||!hit.length)fail('찾은 위치를 확인할 수 없습니다.');let path=[];
 if(hit.cellPath!==undefined){if(!Array.isArray(hit.cellPath)||!hit.cellPath.length)fail('표 셀 위치를 확인할 수 없습니다.');path=hit.cellPath.map(x=>[x.controlIndex,x.cellIndex,x.cellParaIndex]);}
 else if(hit.cellContext){const c=hit.cellContext;if(c.parentPara!==hit.para)fail('표 셀 위치를 확인할 수 없습니다.');path=[[c.ctrlIdx,c.cellIdx,c.cellPara]];}
 if(path.some(p=>p.length!==3||!p.every(integer)))fail('표 셀 위치를 확인할 수 없습니다.');return {section:hit.sec,para:hit.para,cellPath:path};
}
function metadataTarget(section,para,path){if(!integer(section)||!integer(para)||path!==undefined&&path!==null&&!Array.isArray(path))fail('문서의 연결 위치를 확인할 수 없습니다.');let cells=(path??[]).map(x=>{if(x?.type!=='cell'||![x.controlIndex,x.cellIndex,x.paraIndex].every(integer))fail('문서의 중첩 위치를 확인할 수 없습니다.');return [x.controlIndex,x.cellIndex,x.paraIndex]});return {section,para,cellPath:cells}}
const sameTarget=(a,b)=>a.section===b.section&&a.para===b.para&&JSON.stringify(a.cellPath)===JSON.stringify(b.cellPath);
function pathJson(target){return JSON.stringify(target.cellPath.map(([controlIndex,cellIndex,cellParaIndex])=>({controlIndex,cellIndex,cellParaIndex})))}
function readText(doc,target,start,len){const text=target.cellPath.length?doc.getTextInCellByPath(target.section,target.para,pathJson(target),start,len):doc.getTextRange(target.section,target.para,start,len);if(typeof text!=='string')fail('찾은 글자를 확인할 수 없습니다.');return text}
function fieldMeta(doc){const fields=asArray(doc,'getFieldList').map(f=>{const loc=f?.location;if(!loc)fail('문서의 필드 위치를 확인할 수 없습니다.');if(f.cellField===true&&(!Array.isArray(loc.path)||!loc.path.length))fail('표 셀 필드 위치를 확인할 수 없습니다.');const target=metadataTarget(loc.sectionIndex,loc.paraIndex,loc.path);if(!integer(f.fieldId)||!integer(f.startCharIdx)||!integer(f.endCharIdx)||f.startCharIdx>f.endCharIdx)fail('문서의 필드 범위를 확인할 수 없습니다.');return {target,start:f.startCharIdx,end:f.endCharIdx,id:f.fieldId,type:f.fieldType}});
 for(const m of asArray(doc,'getMemoList')){if(!m||!integer(m.id)||!integer(m.startCharIdx)||!integer(m.endCharIdx)||m.startCharIdx>m.endCharIdx)fail('문서의 메모 범위를 확인할 수 없습니다.');const target=metadataTarget(m.sectionIndex,m.paraIndex,m.path);if(m.place==='body'&&target.cellPath.length||m.place==='tableCell'&&!target.cellPath.length||!['body','tableCell'].includes(m.place))fail('문서의 메모 위치를 확인할 수 없습니다.');if(!fields.some(f=>f.type==='memo'&&f.id===m.id&&sameTarget(f.target,target)&&f.start===m.startCharIdx&&f.end===m.endCharIdx))fields.push({target,start:m.startCharIdx,end:m.endCharIdx,id:m.id,type:'memo'});}
 return fields}
function controlContext(doc,target,model,starts,controls){
 if(!Array.isArray(starts)||!integer(starts[target.section]))fail('구역 위치를 확인할 수 없습니다.');let list=0,para=target.para;
 for(const [controlIndex,cellIndex,cellParaIndex] of target.cellPath){const found=model.lists.filter(v=>v.isCell===true&&v.sectionIndex===target.section&&v.hostListId===list&&v.hostPara===para&&v.controlIndex===controlIndex&&v.cellIndex===cellIndex);if(found.length!==1||!integer(found[0].listId))fail('표 셀의 개체 위치를 확인할 수 없습니다.');list=found[0].listId;para=cellParaIndex}
 if(target.cellPath.length && model.lists.some(v=>v.isCell===true&&v.sectionIndex===target.section&&v.hostListId===list&&v.hostPara===para))fail('중첩 표가 들어 있는 문단은 안전 확인 후 바꿀 수 있습니다.');
 if(!target.cellPath.length)para=starts[target.section]+target.para;
 const result=[];for(const c of controls.filter(v=>v.list===list&&v.para===para)){
  if(!integer(c.pos)||typeof c.ctrlId!=='string')fail('문서의 개체 위치를 확인할 수 없습니다.');const index=JSON.parse(doc.getCharIndexAtStreamPos(list,para,c.pos));if(!integer(index?.charIndex))fail('문서의 개체 위치를 확인할 수 없습니다.');result.push({id:c.ctrlId,pos:index.charIndex})
 }return result;
}
export function planSafeReplace(doc,query,replacement,caseSensitive,onlyHit=null){
 if(!doc||typeof query!=='string'||!query||typeof replacement!=='string')fail('찾을 내용과 바꿀 내용을 확인해 주세요.');
 if(/[\r\n\0]/.test(replacement))fail('줄바꿈이 포함된 바꾸기는 아직 안전하게 처리할 수 없습니다.');
 const hits=JSON.parse(doc.searchAllText(query,!!caseSensitive,true));if(!Array.isArray(hits))fail('검색 결과를 확인할 수 없습니다.');
 const sameHit=(a,b)=>sameTarget(hitTarget(a),hitTarget(b))&&a.charOffset===b.charOffset&&a.length===b.length;
 const chosen=onlyHit?(hits.some(h=>sameHit(h,onlyHit))?[onlyHit]:[]):hits;
 if(onlyHit&&!chosen.length)fail('찾은 내용이 바뀌었습니다. 다시 찾은 뒤 바꿔 주세요.');
 if(!chosen.length)return {query,replacement,caseSensitive:!!caseSensitive,jobs:[],fast:false};
 const fields=fieldMeta(doc),bookmarks=asArray(doc,'getBookmarks'),controls=asArray(doc,'getControls'),starts=asArray(doc,'getSectionStarts');let model;try{model=JSON.parse(doc.getCursorModel())}catch{fail('문서의 개체 위치를 확인할 수 없습니다.')}if(!Array.isArray(model?.lists))fail('문서의 개체 위치를 확인할 수 없습니다.');
 const jobs=[];for(const hit of chosen){const target=hitTarget(hit),start=hit.charOffset,end=start+hit.length;if(!integer(end))fail('찾은 범위를 확인할 수 없습니다.');const text=readText(doc,target,start,hit.length);if(!text||Array.from(text).length!==hit.length)fail('찾은 글자를 확인할 수 없습니다.');
  const nearby=fields.filter(f=>sameTarget(f.target,target)&&f.start<=end&&start<=f.end),inside=nearby.filter(f=>f.type==='hyperlink'&&f.start<=start&&end<=f.end);
  if(inside.length>1)fail('겹친 링크는 안전하게 바꿀 수 없습니다.');const own=inside[0]??null,lo=own?.start??start,hi=own?.end??end;
  for(const f of fields)if(sameTarget(f.target,target)&&f!==own&&f.start<=hi&&lo<=f.end){if(own&&f.type==='hyperlink'&&f.start<f.end&&(f.end===lo||f.start===hi))continue;fail('메모·누름틀·다른 링크와 겹치거나 인접한 내용은 직접 확인한 뒤 바꿔 주세요.')}
  for(const b of bookmarks){if(!integer(b?.sec)||!integer(b?.para)||!integer(b?.charPos))fail('책갈피 위치를 확인할 수 없습니다.');if(b.sec!==target.section||b.para!==target.para)continue;if(target.cellPath.length)fail('책갈피가 있는 표 문단은 직접 확인한 뒤 바꿔 주세요.');if(lo<=b.charPos&&b.charPos<=hi)fail('찾은 내용에 책갈피가 있어 직접 확인한 뒤 바꿔 주세요.');}
  const cs=controlContext(doc,target,model,starts,controls);let skippedOwn=false;for(const c of cs){if(c.id==='secd'||c.id==='cold')continue;if(own&&!skippedOwn&&c.id===''&&c.pos===own.start){skippedOwn=true;continue}if(lo<=c.pos&&c.pos<hi)fail('찾은 내용에 각주·수식 등 개체가 있어 직접 확인한 뒤 바꿔 주세요.')}
  if(own&&!skippedOwn)fail('링크의 연결 위치를 확인할 수 없습니다.');jobs.push({target,start,length:hit.length,text,own});
 }
 const groups=new Map();for(const job of jobs){const key=JSON.stringify(job.target);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(job)}const ordered=[];for(const group of groups.values()){group.sort((a,b)=>a.start-b.start);for(let i=1;i<group.length;i++)if(group[i].start<group[i-1].start+group[i-1].length)fail('겹친 검색 결과는 안전하게 바꿀 수 없습니다.');ordered.push(...group)}
 const plain=fields.length===0&&bookmarks.length===0&&controls.every(c=>['secd','cold','tbl'].includes(c.ctrlId));return {query,replacement,caseSensitive:!!caseSensitive,jobs:ordered,fast:!onlyHit&&plain&&ordered.every(j=>!j.own)};
}
export function applySafeReplace(doc,plan){
 if(!plan.fast&&plan.jobs.length>300)fail('이 문서의 안전 확인이 필요한 항목은 한 번에 300개까지 바꿀 수 있습니다. 검색어를 더 구체적으로 입력해 주세요.');
 const captured=prepareTargets(doc,plan),hasLinks=plan.jobs.some(j=>j.own);let beforeMetadata=null,ownLinks=null;
 if(hasLinks){ownLinks=prepareOwnLinks(doc,plan);beforeMetadata=linkedMetadata(doc,plan,ownLinks,true)}else beforeMetadata=metadata(doc,plan,true);
 if(plan.fast){const result=JSON.parse(doc.replaceAll(plan.query,plan.replacement,plan.caseSensitive));if(result?.ok!==true||result.count!==plan.jobs.length)fail('바꾼 개수를 확인할 수 없어 작업을 취소했습니다.');}
 else for(let i=plan.jobs.length-1;i>=0;i--){const j=plan.jobs[i],old=readText(doc,j.target,j.start,j.length);if(old!==j.text)fail('찾은 위치가 바뀌어 전체 변경을 취소했습니다.');
  if(j.own){editLinkSegment(doc,j.target,j.start,j.length,plan.replacement);continue}
  if(j.target.cellPath.length){const path=pathJson(j.target);const removed=JSON.parse(doc.deleteTextInCellByPath(j.target.section,j.target.para,path,j.start,j.length));if(!removed?.ok)fail('표 셀 글자를 바꿀 수 없어 전체 변경을 취소했습니다.');if(plan.replacement){const r=JSON.parse(doc.insertTextInCellByPath(j.target.section,j.target.para,path,j.start,plan.replacement));if(!r?.ok)fail('표 셀 글자를 바꿀 수 없어 전체 변경을 취소했습니다.')}}else{const r=JSON.parse(doc.replaceText(j.target.section,j.target.para,j.start,j.length,plan.replacement));if(!r?.ok)fail('글자를 바꿀 수 없어 전체 변경을 취소했습니다.');}
 }
 verifyTargets(doc,captured);if(hasLinks){verifyOwnLinks(doc,ownLinks);verifyLinkedMetadata(beforeMetadata,linkedMetadata(doc,plan,ownLinks,false))}else verifyMetadata(beforeMetadata,metadata(doc,plan,false));return {ok:true,count:plan.jobs.length};
}

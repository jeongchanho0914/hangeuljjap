/** Verify the complete edited paragraph/cell text and formatting. All methods
 * run inside the caller's snapshot transaction. */
const parse=JSON.parse;const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);const isInt=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
const asPath=t=>JSON.stringify(t.cellPath.map(([controlIndex,cellIndex,cellParaIndex])=>({controlIndex,cellIndex,cellParaIndex})));
const MAX_CAPTURE=1_000_000;
export function textAndStyles(doc,target){
 const path=asPath(target),n=target.cellPath.length?doc.getCellParagraphLengthByPath(target.section,target.para,path):doc.getParagraphLength(target.section,target.para);if(!isInt(n)||n>MAX_CAPTURE)throw Error('문단이 너무 커서 안전하게 확인할 수 없습니다.');
 const raw=target.cellPath.length?doc.getTextInCellByPath(target.section,target.para,path,0,n):doc.getTextRange(target.section,target.para,0,n);if(typeof raw!=='string')throw Error('문단 내용을 확인할 수 없습니다.');const chars=Array.from(raw);if(chars.length!==n)throw Error('문단의 숨은 내용 때문에 안전하게 바꿀 수 없습니다.');
 if(!n)return {chars,styles:[]};const rawRuns=target.cellPath.length?doc.getCharShapeRunsInCellByPath(target.section,target.para,path,0,n):doc.getCharShapeRuns(target.section,target.para,0,n),runs=parse(rawRuns);if(!Array.isArray(runs))throw Error('글자 서식을 확인할 수 없습니다.');const styles=Array(n);for(const r of runs){if(!isInt(r?.startOffset)||!isInt(r?.endOffset)||!isInt(r?.charShapeId)||r.startOffset>=r.endOffset||r.endOffset>n)throw Error('글자 서식을 확인할 수 없습니다.');for(let i=r.startOffset;i<r.endOffset;i++){if(styles[i]!==undefined)throw Error('겹친 글자 서식을 확인할 수 없습니다.');styles[i]=r.charShapeId}}if(styles.includes(undefined))throw Error('누락된 글자 서식을 확인할 수 없습니다.');return {chars,styles};
}
export function prepareTargets(doc,plan){
 const grouped=new Map();for(const j of plan.jobs){const key=JSON.stringify(j.target);let g=grouped.get(key);if(!g){g={target:j.target,jobs:[]};grouped.set(key,g)}g.jobs.push(j)}
 const result=[];let captured=0,output=0;for(const g of grouped.values()){
  const original=textAndStyles(doc,g.target);captured+=original.chars.length;if(captured>MAX_CAPTURE)throw Error('문서 범위가 너무 커서 안전하게 확인할 수 없습니다.');const jobs=[...g.jobs].sort((a,b)=>a.start-b.start),rep=Array.from(plan.replacement),chars=[],styles=[];let cursor=0;
  for(const j of jobs){if(!isInt(j.start)||!isInt(j.length)||!j.length||j.start<cursor||j.start+j.length>original.chars.length||original.chars.slice(j.start,j.start+j.length).join('')!==j.text)throw Error('겹치거나 바뀐 검색 결과가 있어 작업을 중단했습니다.');for(let i=cursor;i<j.start;i++){chars.push(original.chars[i]);styles.push(original.styles[i])}if(output+chars.length+rep.length>MAX_CAPTURE)throw Error('바꾼 글자가 너무 많아 안전하게 확인할 수 없습니다.');for(const ch of rep){chars.push(ch);styles.push(original.styles[j.start])}cursor=j.start+j.length;if(chars.length>MAX_CAPTURE)throw Error('바꾼 글자가 너무 많아 안전하게 확인할 수 없습니다.')}
  for(let i=cursor;i<original.chars.length;i++){chars.push(original.chars[i]);styles.push(original.styles[i])}output+=chars.length;if(output>MAX_CAPTURE)throw Error('바꾼 글자가 너무 많아 안전하게 확인할 수 없습니다.');result.push({target:g.target,expected:{chars,styles}});
 }return result;
}
export function verifyTargets(doc,captures){for(const item of captures){let actual=textAndStyles(doc,item.target);if(!same(actual.chars,item.expected.chars))throw Error('바뀐 문단의 글자를 확인할 수 없어 작업을 취소했습니다.');if(!same(actual.styles,item.expected.styles)){
 const runs=[];for(let i=0;i<item.expected.styles.length;i++){const last=runs.at(-1);if(last&&last.charShapeId===item.expected.styles[i])last.endOffset++;else runs.push({startOffset:i,endOffset:i+1,charShapeId:item.expected.styles[i]})}
 if(runs.length){const t=item.target,p=asPath(t),raw=t.cellPath.length?doc.setCharShapeRunsInCellByPath(t.section,t.para,p,0,item.expected.styles.length,JSON.stringify(runs)):doc.setCharShapeRuns(t.section,t.para,0,item.expected.styles.length,JSON.stringify(runs));if(parse(raw)?.ok!==true)throw Error('글자 서식을 복원할 수 없어 작업을 취소했습니다.');}
 actual=textAndStyles(doc,item.target);
 }if(!same(actual,item.expected))throw Error('문단 글자나 서식을 확인할 수 없어 작업을 취소했습니다.');}}

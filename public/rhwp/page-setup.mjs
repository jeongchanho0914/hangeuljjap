/** Page setup planning and transaction body. Execute the returned operation in
 * the editor's snapshot history, which restores all sections if any step fails.
 * Caller's modal must also reject document/edit/selection changes after opening. */
const FIELDS=['width','height','marginLeft','marginRight','marginTop','marginBottom','marginHeader','marginFooter','marginGutter'];
const mmToUnits=n=>Math.round(n*7200/25.4);
const display=n=>Math.round(n*25.4/7200*10)/10;
const uint=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff;
export function buildPageDefinition(original, values){
 if(!original||!values||!FIELDS.every(k=>uint(original[k]))||typeof values.landscape!=='boolean'||![0,1,2].includes(values.binding))throw Error('현재 용지 설정을 확인할 수 없습니다.');
 const inputs={...values};if(values.landscape)[inputs.width,inputs.height]=[values.height,values.width];
 const result={...original,landscape:values.landscape,binding:values.binding};
 for(const k of FIELDS){const raw=inputs[k],n=typeof raw==='number'?raw:typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;if(!Number.isFinite(n)||n<0)throw Error('용지 크기와 여백에 올바른 값을 입력해 주세요.');result[k]=n===display(original[k])?original[k]:mmToUnits(n);if(!uint(result[k]))throw Error('용지 값을 확인해 주세요.');}
 validateDefinition(result);
 return result;
}
function validateDefinition(result){
 const physical=result.landscape?{width:result.height,height:result.width}:result,min=10*7200/25.4;
 const horizontalGutter=result.binding===2?0:result.marginGutter,verticalGutter=result.binding===2?result.marginGutter:0;
 if(!physical.width||!physical.height||physical.width-result.marginLeft-result.marginRight-horizontalGutter<min||physical.height-result.marginTop-result.marginBottom-result.marginHeader-result.marginFooter-verticalGutter<min)throw Error('여백이 용지 크기를 넘습니다.');
}
/** Fail closed where the engine cannot preserve in-paragraph field or bookmark anchors on a section split. */
export function assertSafeSplit(doc,section,para,offset){
 const bad=()=>{throw Error('이 위치에 연결된 메모·링크·누름틀 또는 책갈피를 안전하게 보존할 수 없습니다. 범위 밖에 커서를 놓고 다시 시도해 주세요.');};
 const list=name=>{try{if(typeof doc?.[name]!=='function')return bad();const raw=doc[name]();const value=typeof raw==='string'?JSON.parse(raw):raw;if(!Array.isArray(value))return bad();return value}catch{return bad()}};
 for(const field of list('getFieldList')){
  const loc=field?.location;if(!loc||!uint(loc.sectionIndex)||!uint(loc.paraIndex))return bad();
  if(loc.sectionIndex!==section||loc.paraIndex!==para)continue;
  if(loc.path!==undefined&&!Array.isArray(loc.path))return bad();
  if(Array.isArray(loc.path)&&loc.path.length)continue;
  if(field.cellField===true)return bad();
  if(!uint(field.startCharIdx)||!uint(field.endCharIdx)||field.startCharIdx>field.endCharIdx)return bad();
  if(field.startCharIdx<offset&&offset<field.endCharIdx)return bad();
 }
 for(const memo of list('getMemoList')){
  if(!memo||!uint(memo.sectionIndex)||!uint(memo.paraIndex))return bad();
  if(memo.sectionIndex!==section||memo.paraIndex!==para)continue;
  if(memo.place==='tableCell')continue;
  if(memo.place!=='body'||!uint(memo.startCharIdx)||!uint(memo.endCharIdx)||memo.startCharIdx>memo.endCharIdx)return bad();
  if(memo.startCharIdx<offset&&offset<memo.endCharIdx)return bad();
 }
 for(const mark of list('getBookmarks')){
  if(!mark||!uint(mark.sec)||!uint(mark.para)||!uint(mark.charPos))return bad();
  if(mark.sec===section&&mark.para===para&&mark.charPos>=offset)return bad();
 }
}
function ensureApplied(wasm,section,expected){
 const actual=wasm.getPageDef(section);for(const key of [...FIELDS,'landscape','binding'])if(actual?.[key]!==expected[key])throw Error('용지 설정이 정확히 적용되지 않아 변경을 취소했습니다.');
}
export function createPageSetupOperation({scope,section,cursor,initial,values,assertUnchanged}){
 if(!['all','current-section','new-section'].includes(scope)||!uint(section)||!cursor||cursor.sectionIndex!==section||typeof assertUnchanged!=='function')throw Error('용지 설정을 적용할 위치를 확인해 주세요.');
 const definition=buildPageDefinition(initial,values);const before={...cursor};const changed=[...FIELDS,'landscape','binding'].filter(k=>definition[k]!==initial[k]);
 if(scope==='new-section'&&(!uint(cursor.paragraphIndex)||!uint(cursor.charOffset)||cursor.parentParaIndex!==undefined||cursor.cellPath?.length||cursor.isTextBox))throw Error('본문에 커서를 놓고 다시 시도해 주세요.');
 return wasm=>{
  assertUnchanged();const doc=wasm?.doc;const count=wasm?.getSectionCount?.();if(!doc||!uint(count)||section>=count||JSON.stringify(wasm.getPageDef(section))!==JSON.stringify(initial))throw Error('문서의 용지 설정이 변경되어 작업을 취소했습니다.');
  if(scope==='all'||scope==='current-section'){
   if(!changed.length)return null;
   const sections=scope==='all'?Array.from({length:count},(_,i)=>i):[section],updates=[];for(const sec of sections){const page={...wasm.getPageDef(sec)};for(const key of changed)if(key!=='width'&&key!=='height')page[key]=definition[key];for(const key of ['width','height'])if(changed.includes(key)){const targetKey=page.landscape===definition.landscape?key:(key==='width'?'height':'width');page[targetKey]=definition[key]}validateDefinition(page);updates.push(page)}
   for(let i=0;i<sections.length;i++){const r=wasm.setPageDef(sections[i],updates[i]);if(!r?.ok)throw Error('용지 설정을 완료하지 못했습니다.');ensureApplied(wasm,sections[i],updates[i]);}
   return before;
  }
  if(before.paragraphIndex>=doc.getParagraphCount(section)||before.charOffset>doc.getParagraphLength(section,before.paragraphIndex))throw Error('구역을 나눌 위치가 변경되었습니다.');
  assertSafeSplit(doc,section,before.paragraphIndex,before.charOffset);
  const result=JSON.parse(doc.splitSection(section,before.paragraphIndex,before.charOffset));if(result.ok!==true||result.section!==section+1||wasm.getSectionCount()!==count+1)throw Error('새 구역을 만들지 못했습니다.');
  const applied=wasm.setPageDef(result.section,definition);if(!applied?.ok)throw Error('새 구역 용지 설정을 완료하지 못했습니다.');ensureApplied(wasm,result.section,definition);
  return {sectionIndex:result.section,paragraphIndex:result.para,charOffset:result.charOffset};
 };
}

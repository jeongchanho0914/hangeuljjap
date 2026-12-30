import {getStyleRisk,copyName} from './style-risk-state.mjs';
/** Return null when ordinary saving may proceed. Otherwise save only after the
 * user explicitly acknowledges loss. File path identity is unprovable without
 * a source handle or a working isSameEntry, and is disclosed in that case. */
export async function guardedStyleSave(wasm,blob,name,format,types,extension,win=globalThis.window){
 const snapshot=getStyleRisk(wasm);if(snapshot.risk==='none')return null;
 const expected=wasm.documentGeneration,stillCurrent=()=>{if(wasm.documentGeneration!==expected)throw Error('저장 중 문서가 바뀌었습니다.')};
 const reasons=snapshot.reasons??[];const known=[];if(reasons.includes('characterStyle'))known.push('원본의 글자 스타일 연결 정보가 저장 과정에서 사라집니다.');if(reasons.includes('hiddenComment'))known.push('원본의 숨은 설명이 사라지거나 위치가 바뀔 수 있습니다.');if(reasons.includes('unknown'))known.push('원본 문서의 다른 내용이나 서식이 보존되는지 확인할 수 없습니다.');const reason=snapshot.risk==='present'&&known.length?known.join('\n'):'원본 문서의 일부 내용이나 서식이 보존되는지 확인할 수 없습니다.';
 if(!win.confirm(`${reason}\n원본을 보관하고 다른 이름의 사본으로 저장할까요?`))return 'cancelled';stillCurrent();const suggested=copyName(name,extension,reasons);
 if(typeof win.showSaveFilePicker==='function'){
  let target;try{target=await win.showSaveFilePicker({excludeAcceptAllOption:true,suggestedName:suggested,types})}catch(error){if(error?.name==='AbortError')return 'cancelled';return await fallback()}
  stillCurrent();if(!target?.name?.toLowerCase().endsWith(extension.toLowerCase()))throw Error(`${extension} 확장자의 파일을 선택해 주세요.`);
  let same=null;if(snapshot.originalHandle){if(target===snapshot.originalHandle)same=true;else if(typeof target.isSameEntry==='function')try{same=await target.isSameEntry(snapshot.originalHandle)}catch{same=null}}
  stillCurrent();if(same===true){win.alert('원본 파일은 저장 대상으로 선택할 수 없습니다. 다른 파일을 선택해 주세요.');return 'cancelled'}
  if(same!==false&&!win.confirm('선택한 파일이 원본과 같은지 브라우저에서 확인할 수 없습니다. 원본을 선택했다면 덮어쓸 수 있습니다. 다른 파일을 선택했을 때만 계속하세요.'))return 'cancelled';
  stillCurrent();let writer;try{writer=await target.createWritable();stillCurrent();await writer.write(blob);stillCurrent();await writer.close();return {method:'save-picker',handle:target,fileName:target.name,protectedName:true}}catch(error){try{await writer?.abort?.()}catch{}throw error}
 }
 return await fallback();
 async function fallback(){stillCurrent();if(!win.confirm(`브라우저 다운로드 창에서는 실제 저장 위치를 확인할 수 없습니다. 원본 이름이나 위치를 직접 선택하면 덮어쓸 수 있습니다. 사본 이름으로 내려받을까요?`))return 'cancelled';stillCurrent();return {method:'fallback',handle:null,fileName:suggested,protectedName:true}}
}

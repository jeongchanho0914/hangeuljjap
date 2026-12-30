/** Reject a failed or malformed result so snapshot history can roll back the
 * full cell-block formatting operation. The actual engine returns JSON. */
export function requireCellFormatSuccess(value){
 let result;
 try{result=typeof value==='string'?JSON.parse(value):value}catch{throw Error('셀 글자 서식 적용 결과를 확인할 수 없습니다.')}
 if(!result||typeof result!=='object'||Array.isArray(result)||result.ok!==true)throw Error('셀 글자 서식을 적용하지 못했습니다. 선택한 셀과 문서 상태를 확인해 주세요.');
 return result;
}

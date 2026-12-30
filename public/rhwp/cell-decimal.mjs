// Change only the fractional suffix; all other original characters keep their formatting.
export function planDecimal(text, action) {
  if (action !== 'add' && action !== 'remove') throw Error('Unknown decimal action');
  const trimmed = text.trim();
  // Keep the existing command's accepted number grammar and formatting.
  if (!/^[+-]?\d[\d,]*(?:\.\d*)?$/.test(trimmed)) return null;
  const ungrouped = trimmed.replaceAll(',', '');
  const match = ungrouped.match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
  if (!match) return null;
  const end = [...text.trimEnd()].length;
  if (action === 'add') return [{at:end, insert:match[3] === undefined ? '.0' : '0'}];
  if (!match[3]) return [];
  // One digit remains: remove its decimal point with it.
  return [{at:end-(match[3].length === 1 ? 2 : 1), remove:match[3].length === 1 ? 2 : 1}];
}

// All changes occur inside the editor's snapshot transaction for one-step undo.
export function executeCellDecimal(context, action) {
  const input = context.getInputHandler();
  if (!input) return;
  const cursor = input.getCursorPosition();
  const {sectionIndex, parentParaIndex, controlIndex, cellIndex} = cursor;
  const paragraph = cursor.cellParaIndex ?? 0;
  if (parentParaIndex === undefined) return;
  const path = cursor.cellPath?.length ? cursor.cellPath : [{controlIndex,cellIndex,cellParaIndex:paragraph}];
  if (!path.every(p=>Number.isInteger(p.controlIndex) && Number.isInteger(p.cellIndex) && Number.isInteger(p.cellParaIndex))) return;
  try {
    const w = context.wasm;
    const doc = w.borrowDocumentHandle();
    const model = JSON.parse(doc.getCursorModel());
    const controls = JSON.parse(doc.getControls());
    let hostListId = 0;
    let hostPara = parentParaIndex;
    for (const item of path) {
      const lists = model.lists.filter(x=>x.isCell && x.hostListId===hostListId && x.sectionIndex===sectionIndex && x.hostPara===hostPara && x.controlIndex===item.controlIndex && x.cellIndex===item.cellIndex);
      if (lists.length!==1) return;
      hostListId=lists[0].listId;
      hostPara=item.cellParaIndex;
    }
    if (controls.some(x=>x.list===hostListId && x.para===hostPara)) return;
    const generation = w.documentGeneration;
    const pathJson=JSON.stringify(path);
    const length = w.getCellParagraphLengthByPath(sectionIndex,parentParaIndex,pathJson);
    if (!length) return;
    const text = w.getTextInCellByPath(sectionIndex,parentParaIndex,pathJson,0,length);
    const edits = planDecimal(text, action);
    if (!edits?.length) return;
    input.executeOperation({kind:'snapshot', operationType:'cellNumberFormat', operation:engine=>{
      if (engine.borrowDocumentHandle()!==doc || engine.documentGeneration!==generation) throw Error('문서가 변경되어 작업을 취소했습니다.');
      const checkpoint=doc.saveSnapshot();
      let offset = cursor.charOffset;
      try {
      for (const edit of edits) {
        if (edit.insert) {
          const result=JSON.parse(engine.insertTextInCellByPath(sectionIndex,parentParaIndex,pathJson,edit.at,edit.insert));
          if(result.ok!==true) throw Error('소수점 자릿수를 추가하지 못했습니다.');
          if (offset >= edit.at) offset += [...edit.insert].length;
        } else {
          const result=JSON.parse(engine.deleteTextInCellByPath(sectionIndex,parentParaIndex,pathJson,edit.at,edit.remove));
          if(result.ok!==true) throw Error('소수점 자릿수를 지우지 못했습니다.');
          if (offset > edit.at) offset -= Math.min(edit.remove, offset-edit.at);
        }
      }
      const expected=[...text];
      for(const edit of edits) edit.insert ? expected.splice(edit.at,0,...edit.insert) : expected.splice(edit.at,edit.remove);
      const finalLength=engine.getCellParagraphLengthByPath(sectionIndex,parentParaIndex,pathJson);
      if(engine.getTextInCellByPath(sectionIndex,parentParaIndex,pathJson,0,finalLength)!==expected.join('')) throw Error('변경 결과를 확인하지 못했습니다.');
      } catch(error) {
        try { doc.restoreSnapshot(checkpoint); } catch(restoreError) { throw new AggregateError([error,restoreError],'소수점 자릿수 변경 실패 후 복구하지 못했습니다.'); }
        throw error;
      } finally {doc.discardSnapshot(checkpoint);}
      return {...cursor, charOffset:offset};
    }});
  } catch (error) { console.warn('[table:decimal] 소수점 자릿수 변경 실패:',error); }
}

// Pure edit plan. Every original character other than grouping commas survives.
export function planGrouping(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replaceAll(',', '');
  const match = normalized.match(/^([+-]?)(\d+)(\.\d*)?$/);
  if (!match) return null;
  const prefix = text.slice(0, text.length - text.trimStart().length);
  const start = [...prefix, ...match[1]].length;
  const integer = match[2];
  const edits = [];
  if (trimmed.includes(',')) {
    const chars = [...text];
    for (let i = 0; i < chars.length; i++) if (chars[i] === ',') edits.push({at:i, remove:1});
  } else {
    for (let i = integer.length - 3; i > 0; i -= 3) edits.push({at:start+i, insert:','});
  }
  return edits.sort((a,b)=>b.at-a.at);
}

// All changes occur inside the editor's snapshot transaction for one-step undo.
export function executeCellGrouping(context) {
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
    const edits = planGrouping(text);
    if (!edits?.length) return;
    input.executeOperation({kind:'snapshot', operationType:'cellNumberFormat', operation:engine=>{
      if (engine.borrowDocumentHandle()!==doc || engine.documentGeneration!==generation) throw Error('문서가 변경되어 작업을 취소했습니다.');
      const checkpoint=doc.saveSnapshot();
      let offset = cursor.charOffset;
      try {
      for (const edit of edits) {
        if (edit.insert) {
          const result=JSON.parse(engine.insertTextInCellByPath(sectionIndex,parentParaIndex,pathJson,edit.at,edit.insert));
          if(result.ok!==true) throw Error('쉼표를 삽입하지 못했습니다.');
          if (offset >= edit.at) offset++;
        } else {
          const result=JSON.parse(engine.deleteTextInCellByPath(sectionIndex,parentParaIndex,pathJson,edit.at,1));
          if(result.ok!==true) throw Error('쉼표를 지우지 못했습니다.');
          if (offset > edit.at) offset--;
        }
      }
      const expected=[...text];
      for(const edit of edits) edit.insert ? expected.splice(edit.at,0,edit.insert) : expected.splice(edit.at,1);
      const finalLength=engine.getCellParagraphLengthByPath(sectionIndex,parentParaIndex,pathJson);
      if(engine.getTextInCellByPath(sectionIndex,parentParaIndex,pathJson,0,finalLength)!==expected.join('')) throw Error('변경 결과를 확인하지 못했습니다.');
      } catch(error) {
        try { doc.restoreSnapshot(checkpoint); } catch(restoreError) { throw new AggregateError([error,restoreError],'쉼표 적용 실패 후 복구하지 못했습니다.'); }
        throw error;
      } finally {doc.discardSnapshot(checkpoint);}
      return {...cursor, charOffset:offset};
    }});
  } catch (error) { console.warn('[table:thousand-sep] 구분 쉼표 변환 실패:',error); }
}

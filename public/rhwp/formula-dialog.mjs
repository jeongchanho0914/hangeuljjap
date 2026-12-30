function checked(result, operation) {
  const parsed = typeof result === 'string' ? JSON.parse(result) : result;
  if (!parsed || parsed.ok !== true) throw Error(`${operation}: ${parsed?.error || '실패'}`);
  return parsed;
}

// Formula results are anchored to a cell's logical row/column, not its flat
// index. Flattened indices are not a grid after merges, splits, or deletion.
export function confirmTableFormula(dialog, labels) {
  const expression = dialog.formulaInput.value;
  dialog.clearError();
  if (!expression || expression === '=' || expression === '@') {
    dialog.showError(labels.empty); return false;
  }
  try {
    const {sec, ppi, ci, cellIndex} = dialog.ctx;
    const doc = dialog.wasm.borrowDocumentHandle?.();
    if (!doc || typeof doc.getCursorModel !== 'function' || typeof doc.getControls !== 'function' || typeof doc.getFieldInfoAtInCell !== 'function') throw Error('셀 안의 개체를 확인할 수 없습니다.');
    const generation = dialog.wasm.documentGeneration;
    const model = JSON.parse(doc.getCursorModel()), controls = JSON.parse(doc.getControls());
    if (!Array.isArray(model?.lists) || !Array.isArray(controls)) throw Error('셀 안의 개체를 확인할 수 없습니다.');
    const lists = model.lists.filter(x => x.isCell && x.hostListId === 0 && x.sectionIndex === sec && x.hostPara === ppi && x.controlIndex === ci && x.cellIndex === cellIndex);
    if (lists.length !== 1 || controls.some(x => x.list === lists[0].listId && x.para === 0)) throw Error('그림이나 필드가 있는 셀은 계산 결과로 바꿀 수 없습니다.');
    const originalLength = dialog.wasm.getCellParagraphLength(sec, ppi, ci, cellIndex, 0);
    if (!Number.isInteger(originalLength) || originalLength < 0 || originalLength > 100000) throw Error('셀 내용을 안전하게 확인할 수 없습니다.');
    for (let offset = 0; offset <= originalLength; offset++) {
      const field = JSON.parse(doc.getFieldInfoAtInCell(sec, ppi, ci, cellIndex, 0, offset, false));
      if (!field || field.inField !== false) throw Error('필드가 있는 셀은 계산 결과로 바꿀 수 없습니다.');
    }
    const pos = dialog.wasm.getCellInfo(sec, ppi, ci, cellIndex);
    if (!pos || !Number.isInteger(pos.row) || pos.row < 0 || !Number.isInteger(pos.col) || pos.col < 0) throw Error('대상 셀 위치를 확인할 수 없습니다.');
    const result = checked(dialog.wasm.evaluateTableFormula(sec, ppi, ci, pos.row, pos.col, expression, false), '수식 계산');
    if (typeof result.result !== 'number' || !Number.isFinite(result.result)) throw Error('유효한 계산 결과가 아닙니다.');
    let text;
    switch (dialog.formatSelect.value) {
      case 'integer': text = String(Math.round(result.result)); break;
      case 'decimal1': text = result.result.toFixed(1); break;
      case 'decimal2': text = result.result.toFixed(2); break;
      default: text = String(result.result);
    }
    if (dialog.commaCheck.checked) {
      const [whole, fraction] = text.split('.');
      if (/^[+-]?\d+$/.test(whole)) text = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === undefined ? '' : '.' + fraction);
    }
    const handler = dialog.services?.getInputHandler?.();
    if (!handler?.executeOperation) throw Error('편집을 준비하지 못했습니다.');
    let completed = false, failure = null;
    handler.executeOperation({kind:'snapshot', operationType:'tableFormula', operation: wasm => {
      try {
        if (wasm.borrowDocumentHandle?.() !== doc || wasm.documentGeneration !== generation) throw Error('문서가 바뀌었습니다.');
        const current = wasm.getCellInfo(sec, ppi, ci, cellIndex);
        if (!current || current.row !== pos.row || current.col !== pos.col) throw Error('대상 셀이 바뀌었습니다.');
        checked(wasm.evaluateTableFormula(sec, ppi, ci, pos.row, pos.col, expression, true), '수식 결과 쓰기');
        const len = wasm.getCellParagraphLength(sec, ppi, ci, cellIndex, 0);
        if (!Number.isInteger(len) || len < 0) throw Error('셀 내용을 확인할 수 없습니다.');
        const existing = wasm.getTextInCell(sec, ppi, ci, cellIndex, 0, 0, len);
        if (existing !== text) {
          if (len) checked(wasm.deleteTextInCell(sec, ppi, ci, cellIndex, 0, 0, len), '셀 결과 바꾸기');
          if (text) checked(wasm.insertTextInCell(sec, ppi, ci, cellIndex, 0, 0, text), '셀 결과 입력');
        }
        const finalLength = wasm.getCellParagraphLength(sec, ppi, ci, cellIndex, 0);
        if (!Number.isInteger(finalLength) || finalLength < 0 || wasm.getTextInCell(sec, ppi, ci, cellIndex, 0, 0, finalLength) !== text) throw Error('계산 결과를 확인하지 못했습니다.');
        completed = true;
        return handler.getCursorPosition();
      } catch (error) { failure = error; throw error; }
    }});
    if (!completed) throw failure || Error('계산 결과를 적용하지 못했습니다.');
    return true;
  } catch (error) {
    dialog.showError(labels.error + (error?.message || error));
    return false;
  }
}

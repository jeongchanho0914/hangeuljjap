/** Paragraph formatting command, implemented with the editor's snapshot
 * transaction so that failures cannot leave untracked partial edits. */
export function makeParagraphFormatCommand(SnapshotCommand, targets, props, cursorBefore) {
  if (!Array.isArray(targets) || !targets.length) throw Error('문단 범위를 확인할 수 없습니다.');
  const cursor = {...cursorBefore};
  const input = JSON.stringify(props);
  const command = new SnapshotCommand('applyParaFormat', cursor, cursor, doc => {
    doc.runInBatch(() => {
      for (const target of targets) {
        let result;
        if (target.kind === 'body') result = doc.applyParaFormat(target.sec, target.para, input);
        else if (target.kind === 'cellPath') result = doc.applyParaFormatInCellByPath(target.sec, target.parentPara, JSON.stringify(target.path), input);
        else if (target.kind === 'cell') result = doc.applyParaFormatInCell(target.sec, target.parentPara, target.controlIdx, target.cellIdx, target.cellParaIdx, input);
        else throw Error('문단 범위를 확인할 수 없습니다.');
        const response = typeof result === 'string' ? JSON.parse(result) : result;
        if (!response || response.ok !== true) throw Error('문단 서식을 적용하지 못했습니다.');
      }
    });
    return {...cursor};
  });
  // Preserve the existing command type so that the input handler retains the
  // current selection and uses the normal paragraph-format refresh path.
  return {type:'applyParaFormat', timestamp:Date.now(),
    execute: doc => command.execute(doc), undo: doc => command.undo(doc),
    failureRecovery: () => command.failureRecovery(), isNoOp: () => command.isNoOp(),
    snapshotResourceCount: () => command.snapshotResourceCount(),
    discard: doc => command.discard(doc), mergeWith: () => null};
}

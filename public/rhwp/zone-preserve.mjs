let restorationFailed = false;
export function markZoneRestoreFailure() { restorationFailed = true; }
export function consumeZoneRestoreFailure() { const result=restorationFailed; restorationFailed=false; return result; }

/**
 * Apply a zone change without inheriting the first cell's unrelated background.
 *
 * `props` must contain only user-requested fields and painted border sides.
 * `onFirstApplied` must immediately install rollback bookkeeping; it receives
 * the original zone id and style-table length before any follow-up call.
 */
export function applyZoneWithExistingBase(wasm, sec, para, control, range, props, onFirstApplied) {
  const wanted={...props};
  delete wanted.borderFillId;
  const snapshot=wasm.saveSnapshot();
  let first;
  try {
    first=wasm.setCellZoneProperties(sec,para,control,range,wanted);
    if(!first || first.ok !== true) throw Error('셀 영역 서식을 적용하지 못했습니다.');
  } catch (error) {
    try { wasm.restoreSnapshot(snapshot); }
    catch (restoreError) { markZoneRestoreFailure(); throw new AggregateError([error,restoreError], '셀 영역 적용 실패 후 복구하지 못했습니다.'); }
    throw error;
  } finally {
    wasm.discardSnapshot(snapshot);
  }
  onFirstApplied(first);
  if(first.zoneBeforeId == null) return first;
  const second=wasm.setCellZoneProperties(sec,para,control,range,{...wanted,borderFillId:first.zoneBeforeId});
  if(!second || second.ok !== true) throw Error('셀 영역 서식을 적용하지 못했습니다.');
  return {...second,zoneBeforeId:first.zoneBeforeId,borderFillLenBefore:first.borderFillLenBefore,docInfoDirtyBefore:first.docInfoDirtyBefore};
}

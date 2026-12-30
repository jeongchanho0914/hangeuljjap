import {performNestedStructure,nestedStructureTarget} from "./nested-structure-ui.mjs";
import {deleteNestedTableSelection} from "./nested-table-delete.mjs";
// Top-level table operations must not act on the outer table while the cursor
// or active block belongs to a nested table. Path-based structural APIs are
// not available for these commands yet.
const guarded = new Set([
  'table:cell-props', 'table:border-each', 'table:border-one',
  'table:insert-row-col', 'table:delete-row-col',
  'table:insert-row-above', 'table:insert-row-below',
  'table:insert-col-left', 'table:insert-col-right',
  'table:delete-row', 'table:delete-col', 'table:cell-split',
  'table:delete', 'table:attach', 'table:split', 'table:transpose-copy', 'table:transpose-paste', 'table:caption-toggle', 'table:formula', 'table:block-formula',
]);
const message = '중첩 표에서는 이 작업을 아직 지원하지 않습니다. 바깥 표가 변경되지 않도록 작업을 중단했습니다.';
export function rejectNestedTable(position, context, selectedTable) {
  if ((position?.cellPath?.length ?? 0) <= 1 && (context?.cellPath?.length ?? 0) <= 1 && (selectedTable?.cellPath?.length ?? 0) <= 1) return false;
  if (typeof globalThis.alert === 'function') globalThis.alert(message);
  else globalThis.console?.warn(message);
  return true;
}
export function guardNestedTableCommands(commands) {
  return commands.map(command => {
    if (!guarded.has(command.id)) return command;
    return {...command, execute(...args) {
      const handler = args[0]?.getInputHandler?.();
      const position = handler?.getCursorPosition?.();
      const context = handler?.isInCellSelectionMode?.() ? handler.getCellTableContext?.() : undefined;
      const selected=handler?.getSelectedTableRef?.();
      const nested=(position?.cellPath?.length??0)>1||(context?.cellPath?.length??0)>1||(selected?.cellPath?.length??0)>1;
      const structureModes={'table:insert-row-above':'row-above','table:insert-row-below':'row-below','table:insert-col-left':'col-left','table:insert-col-right':'col-right','table:delete-row':'row','table:delete-col':'col'};
      if(nested && Object.hasOwn(structureModes,command.id)){performNestedStructure(args[0],structureModes[command.id]);return;}
      if(nested && (command.id==='table:insert-row-col'||command.id==='table:delete-row-col')){
        if(!nestedStructureTarget(handler).ok){rejectNestedTable(position,context,selected);return;}
        return command.execute.apply(this,args);
      }
      if(command.id==='table:delete' && nested && (!selected||(selected.cellPath?.length??0)>1)) {
        const result=deleteNestedTableSelection(handler);
        if(result.status==='applied') return;
        if(result.status==='failed_after_change') globalThis.alert('중첩 표 삭제 중 오류가 발생해 문서 일부가 바뀌었을 수 있습니다. 저장하기 전에 문서를 확인해 주세요.');
        else globalThis.alert('중첩 표를 삭제하지 못했습니다. 표를 다시 선택해 주세요.');
        return;
      }
      if (rejectNestedTable(position, context, selected)) return;
      return command.execute.apply(this, args);
    }};
  });
}

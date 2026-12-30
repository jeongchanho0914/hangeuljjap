/** Caption position commands for top-level tables and pictures.
 * Run the returned operation inside the editor's snapshot history; removal of
 * a caption intentionally removes its text, but is recoverable through undo.
 */
const POSITIONS=Object.freeze({
  top:    {direction:'Top',   tableDirection:2, align:'Top',    tableAlign:0},
  lt:     {direction:'Left',  tableDirection:0, align:'Top',    tableAlign:0},
  lm:     {direction:'Left',  tableDirection:0, align:'Center', tableAlign:1},
  lb:     {direction:'Left',  tableDirection:0, align:'Bottom', tableAlign:2},
  rt:     {direction:'Right', tableDirection:1, align:'Top',    tableAlign:0},
  rm:     {direction:'Right', tableDirection:1, align:'Center', tableAlign:1},
  rb:     {direction:'Right', tableDirection:1, align:'Bottom', tableAlign:2},
  bottom: {direction:'Bottom',tableDirection:3, align:'Top',    tableAlign:0},
});
export function createCaptionPositionOperation({position,target,cursor}) {
  if(position!=='none' && !Object.hasOwn(POSITIONS,position))throw TypeError('Invalid caption position.');
  if(!target || !cursor || !['table','image'].includes(target.type))return null;
  if(target.headerFooter || (target.cellPath?.length??0)>(target.type==='table'?1:0))return null;
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  if(![target.sec,target.ppi,target.ci].every(valid))return null;
  const {sec,ppi,ci,type}=target, before={...cursor};
  const state={created:false,removed:false,captionCharOffset:null};
  const operation=function captionOperation(wasm){
    const getter=type==='table'?'getTableProperties':'getPictureProperties';
    const setter=type==='table'?'setTableProperties':'setPictureProperties';
    if(typeof wasm?.[getter]!=='function'||typeof wasm?.[setter]!=='function')throw Error('캡션 설정을 사용할 수 없습니다.');
    const original=wasm[getter](sec,ppi,ci);
    if(!original || typeof original.hasCaption!=='boolean')throw Error('개체의 캡션 상태를 확인할 수 없습니다.');
    if(position==='none' && !original.hasCaption)return null;
    const current=POSITIONS[position];
    if(current && original.hasCaption && original.captionDirection===(type==='table'?current.tableDirection:current.direction) && original.captionVertAlign===(type==='table'?current.tableAlign:current.align))return null;
    const update=position==='none'?{hasCaption:false}:type==='table'
      ? {hasCaption:true,captionDirection:current.tableDirection,captionVertAlign:current.tableAlign}
      : {hasCaption:true,captionDirection:current.direction,captionVertAlign:current.align,
         ...(!original.hasCaption?{captionWidth:8504,captionSpacing:850,captionIncludeMargin:false}:{})};
    const result=wasm[setter](sec,ppi,ci,update);
    if(!result || result.ok!==true)throw Error('캡션 설정을 변경할 수 없습니다.');
    const actual=wasm[getter](sec,ppi,ci);
    if(!actual || actual.hasCaption!==(position!=='none') || (position!=='none' &&
      (actual.captionDirection!==(type==='table'?current.tableDirection:current.direction) ||
       actual.captionVertAlign!==(type==='table'?current.tableAlign:current.align))))
      throw Error('캡션 위치를 확인할 수 없어 변경을 취소했습니다.');
    state.created=position!=='none'&&!original.hasCaption;
    state.removed=position==='none';
    state.captionCharOffset=Number.isSafeInteger(result.captionCharOffset)?result.captionCharOffset:null;
    return {...before};
  };
  operation.state=state;
  return operation;
}

/** Apply a position through the editor's existing undoable history. */
export function executeCaptionPositionSelection(input, position) {
  if(!input)return {status:'unsupported'};
  const picture=input.isInPictureObjectSelection?.()?input.getSelectedPictureRef?.():null;
  if(picture && (picture.type!=='image' || input.isMultiPictureSelection?.()))return {status:'unsupported'};
  const selectedTable=!picture&&input.isInTableObjectSelection?.()?input.getSelectedTableRef?.():null;
  const cellTable=!picture&&!selectedTable?input.getCellTableContext?.():null;
  const target=picture?{...picture,type:'image'}:(selectedTable||cellTable)?{...(selectedTable||cellTable),type:'table'}:null;
  const cursor=(picture?input.getPositionOutsideSelectedPicture?.():null)??input.getCursorPosition?.();
  if(position!=='none' && target && (picture?typeof input.enterInlineEditing!=='function'||typeof input.exitPictureObjectSelectionAndAfterEdit!=='function':typeof input.enterTableCaptionEditing!=='function'||!!selectedTable&&typeof input.exitTableObjectSelection!=='function'))return {status:'unsupported'};
  const operation=createCaptionPositionOperation({position,target,cursor});
  if(!operation)return {status:'unsupported'};
  let called=false,applied=false;
  try{
    input.executeOperation({kind:'snapshot',operationType:'captionPosition',operation(wasm){
      called=true;const next=operation(wasm);if(next!==null)applied=true;return next;
    }});
  }catch(error){return {status:applied?'failed_after_change':'failed',error};}
  if(!called)return {status:'rejected'};
  if(!applied)return {status:'unchanged'};
  if(operation.state.created){
    try{
      const offset=operation.state.captionCharOffset??(picture?4:3);
      if(picture){input.exitPictureObjectSelectionAndAfterEdit?.();input.enterInlineEditing?.(target.sec,target.ppi,target.ci,offset);}
      else {if(selectedTable)input.exitTableObjectSelection?.();input.enterTableCaptionEditing?.(target.sec,target.ppi,target.ci,offset);}
    }catch(error){return {status:'failed_after_change',error};}
  }
  return {status:'applied',created:operation.state.created,removed:operation.state.removed};
}

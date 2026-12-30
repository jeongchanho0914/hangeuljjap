/** Protect saved/dirty status while a file write is in flight. */
const active=new WeakMap();
const notifyDefault=message=>{if(typeof globalThis.alert==='function')globalThis.alert(message)};

export function beginSave(service,notify=notifyDefault){
 const state=service?.documentState,bus=service?.eventBus,wasm=service?.wasm;
 if(!state||typeof state.markClean!=='function'||typeof state.markDirty!=='function'||typeof bus?.on!=='function'||typeof bus?.emit!=='function'||!wasm)throw Error('저장 중 문서 변경을 확인할 수 없습니다.');
 if(active.has(state)){notify('이미 저장하고 있습니다. 저장이 끝난 뒤 다시 시도해 주세요.');return null}
 let revision=0,captured=null,generation=null,closed=false;const offs=[];
 try{for(const event of ['document-mutated','document-changed','document-swapped']){const off=bus.on(event,()=>{revision++});if(typeof off!=='function')throw Error('저장 중 문서 변경을 확인할 수 없습니다.');offs.push(off)}}catch(error){for(const off of offs)off();throw error}
 const ticket={clean:false,
  capture(){if(closed)throw Error('저장 상태를 확인할 수 없습니다.');generation=wasm.documentGeneration;if(!Number.isSafeInteger(generation)||generation<0)throw Error('문서 상태를 확인할 수 없습니다.');captured=revision},
  markDownloadRequested(){
   if(closed||captured===null||wasm.documentGeneration!==generation)throw Error('DOCUMENT_CHANGED_DURING_SAVE');
   const newer=revision!==captured, cleanOriginal=!newer&&!wasm.isNewDocument&&typeof state.isDirty==='function'&&!state.isDirty();
   if(!cleanOriginal){
    state.markDirty('download-unconfirmed');
    try{bus.emit('document-mutated','download-unconfirmed')}catch(error){console.error('자동 복구 재예약 알림 실패:',error)}
   }
   notify(newer?'다운로드를 요청했지만 저장 중 추가 변경이 있어 파일에 반영되지 않았어요. 다시 저장하고 브라우저에서 파일을 확인해 주세요.':cleanOriginal?'다운로드를 요청했어요. 브라우저에서 파일이 저장됐는지 확인해 주세요. 현재 문서의 저장 상태는 바뀌지 않았습니다.':'다운로드를 요청했어요. 브라우저에서 파일이 저장됐는지 확인해 주세요. 확인 전까지 문서는 저장되지 않은 상태로 유지됩니다.');
   ticket.clean=false;return false;
  },
  markClean(reason){
   if(closed||captured===null||wasm.documentGeneration!==generation)throw Error('DOCUMENT_CHANGED_DURING_SAVE');
   const newer=()=>{
    state.markDirty('save-has-newer-edits');
    // Changing the recovery cipher can cancel an already-dirty document's
    // recovery timer. A mutation event schedules protected recovery again.
    try{bus.emit('document-mutated','save-has-newer-edits')}catch(error){console.error('자동 복구 재예약 알림 실패:',error)}
    notify('파일을 저장하는 동안 문서가 추가로 변경됐어요. 추가 변경은 저장되지 않았으니 다시 저장해 주세요.');ticket.clean=false;return false;
   };
   if(revision!==captured)return newer();
   state.markClean(reason);
   // Dirty-state observers may synchronously edit or swap the document.
   if(wasm.documentGeneration!==generation)throw Error('DOCUMENT_CHANGED_DURING_SAVE');
   if(revision!==captured)return newer();
   ticket.clean=true;return true;
  },
  close(){if(closed)return;closed=true;for(const off of offs)off();if(active.get(state)===ticket)active.delete(state)},
 };
 active.set(state,ticket);return ticket;
}

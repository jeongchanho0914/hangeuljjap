import {listMemos,memoRange,insertMemo,editMemo,deleteMemo} from './memo-service.mjs';

/** The host supplies real editor access and its existing snapshot history.
 * getDocument() must return the current raw HwpDocument or null; getSelection()
 * returns ordered editor positions; runSnapshot(label, mutation) executes the
 * mutation synchronously inside InputHandler.executeOperation's snapshot path.
 */
export function installMemoUI({document:dom=globalThis.document,eventBus,getDocument,getSelection,runSnapshot,getGeneration,canMutate=()=>true,confirmDelete=()=>globalThis.confirm('이 메모를 삭제할까요?')}={}){
 if(!dom?.body||typeof getDocument!=='function'||typeof getSelection!=='function'||typeof runSnapshot!=='function'||typeof getGeneration!=='function'||typeof eventBus?.on!=='function')throw Error('메모 UI 연결 정보를 확인해 주세요.');
 let version=0,mode='list',draft=null,disposed=false,offs=[];
 const make=(tag,cls,text)=>{const el=dom.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 const button=(text,action,cls='memo-button')=>{const el=make('button',cls,text);el.type='button';el.addEventListener('click',action);return el};
 const launcher=button('메모 0',()=>showList(),'memo-launcher');launcher.hidden=true;launcher.setAttribute('aria-label','문서의 메모 보기');
 const panel=make('aside','memo-panel');panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-label','문서 메모');panel.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();panel.hidden=true;mode='list';draft=null;launcher.focus()}});
 const header=make('div','memo-header'),title=make('strong','memo-title','메모'),close=button('닫기',()=>{panel.hidden=true;mode='list';draft=null},'memo-close');header.append(title,close);
 const status=make('p','memo-status');status.setAttribute('role','status');const body=make('div','memo-body');panel.append(header,status,body);dom.body.append(launcher,panel);
 function notes(){return listMemos(getDocument())}
 function refresh({render=true}={}){if(disposed)return;let all;try{all=notes()}catch(e){status.textContent=e instanceof Error?e.message:String(e);return}launcher.hidden=all.length===0;launcher.textContent=`메모 ${all.length}`;if(render&&!panel.hidden&&mode==='list')renderList(all)}
 function run(label,action,expectedDoc,expectedGeneration,expectedVersion){
  if(!canMutate())throw Error('현재 편집 상태에서는 메모를 변경할 수 없습니다.');
  if(getDocument()!==expectedDoc||getGeneration()!==expectedGeneration||version!==expectedVersion)throw Error('문서가 변경됐어요. 범위를 다시 선택한 뒤 시도해 주세요.');
  let completed=false;runSnapshot(label,()=>{if(getDocument()!==expectedDoc||getGeneration()!==expectedGeneration||version!==expectedVersion)throw Error('문서가 변경됐어요. 다시 시도해 주세요.');action(expectedDoc);completed=true});
  if(!completed)throw Error('메모 작업을 완료하지 못했어요.');version++;
 }
 function showList(){mode='list';draft=null;panel.hidden=false;status.textContent='';refresh()}
 function renderList(all){
  body.replaceChildren();const tools=make('div','memo-tools');if(canMutate())tools.append(button('새 메모',()=>openNew()));body.append(tools);
  if(!all.length){body.append(make('p','memo-empty','이 문서에 메모가 없습니다.'));return}
  for(const memo of all){
   const card=make('article','memo-card');const where=memo.place==='tableCell'?'표 셀':'본문';
   card.append(make('div','memo-meta',`${memo.author||'작성자 미상'} · ${where}${Number.isInteger(memo.page)?` · ${memo.page}쪽`:''}`));
   card.append(make('p','memo-content',String(memo.text??'')));
   if(memo.editable&&canMutate()){const actions=make('div','memo-actions');actions.append(button('수정',()=>openEdit(memo.id)),button('삭제',()=>remove(memo.id)));card.append(actions)}
   else if(!memo.editable)card.append(make('p','memo-readonly',memo.readOnlyReason||'이 메모는 읽기 전용입니다.'));
   body.append(card);
  }
 }
 function capture(){return {doc:getDocument(),generation:getGeneration(),version}}
 function openNew(selection){
  try{const now=capture();if(!now.doc)throw Error('먼저 문서를 열어 주세요.');if(!canMutate())throw Error('현재 편집 상태에서는 메모를 변경할 수 없습니다.');const selected=selection??getSelection();memoRange(now.doc,selected?.start,selected?.end??selected?.start);
   draft={...now,selection:JSON.parse(JSON.stringify(selected))};mode='new';panel.hidden=false;status.textContent='';renderForm();return true
  }catch(e){panel.hidden=false;mode='list';refresh();status.textContent=e instanceof Error?e.message:String(e);return false}
 }
 function openEdit(id){try{if(!canMutate())throw Error('현재 편집 상태에서는 메모를 변경할 수 없습니다.');const now=capture(),memo=notes().find(x=>x.id===id&&x.editable);if(!memo)throw Error('수정할 메모를 찾을 수 없습니다.');draft={...now,id,text:String(memo.text??'')};mode='edit';panel.hidden=false;status.textContent='';renderForm();return true}catch(e){status.textContent=e instanceof Error?e.message:String(e);return false}}
 function renderForm(){
  body.replaceChildren();const form=make('div','memo-form');const label=make('label','memo-label',mode==='new'?'새 메모':'메모 수정');
  const area=make('textarea','memo-input');area.rows=5;area.maxLength=10000;area.value=draft.text??'';area.setAttribute('aria-label','메모 내용');label.append(area);form.append(label);
  let author;if(mode==='new'){const authorLabel=make('label','memo-label','작성자');author=make('input','memo-author');author.type='text';author.maxLength=200;author.placeholder='작성자 (선택)';authorLabel.append(author);form.append(authorLabel)}
  const actions=make('div','memo-actions');actions.append(button('취소',showList),button('저장',()=>{try{const current=draft;if(!current)throw Error('작업이 취소됐습니다.');run(mode==='new'?'insertMemo':'editMemo',doc=>mode==='new'?insertMemo(doc,current.selection,{author:author.value,text:area.value}):editMemo(doc,current.id,area.value),current.doc,current.generation,current.version);showList()}catch(e){status.textContent=e instanceof Error?e.message:String(e)}},'memo-button memo-primary'));form.append(actions);body.append(form);area.focus();
 }
 function remove(id){try{if(!canMutate())throw Error('현재 편집 상태에서는 메모를 변경할 수 없습니다.');const now=capture();if(!now.doc)throw Error('먼저 문서를 열어 주세요.');if(!confirmDelete())return;run('deleteMemo',doc=>deleteMemo(doc,id),now.doc,now.generation,now.version);showList()}catch(e){status.textContent=e instanceof Error?e.message:String(e)}}
 if(eventBus?.on){offs.push(eventBus.on('document-swapped',()=>{version++;mode='list';draft=null;panel.hidden=true;refresh({render:false});if(!launcher.hidden)showList()}));for(const event of ['document-mutated','document-changed','edit-mode-changed'])offs.push(eventBus.on(event,()=>{version++;refresh({render:mode==='list'})}))}
 refresh({render:false});if(!launcher.hidden)showList();
 return {openNew,showList,refresh,dispose(){if(disposed)return;disposed=true;for(const off of offs)if(typeof off==='function')off();launcher.remove();panel.remove()},get panel(){return panel},get launcher(){return launcher}};
}

/** Bridge for rhwp Studio's command context and existing snapshot history. */
export function connectMemoEditor({document,eventBus,wasm,getInputHandler,getContext,confirmDelete}={}){
 if(!wasm||typeof wasm.borrowDocumentHandle!=='function'||typeof getInputHandler!=='function'||typeof getContext!=='function')throw Error('메모 편집기 연결 정보를 확인해 주세요.');
 const editable=()=>{const context=getContext();return !!context?.hasDocument&&!context.isFormMode};
 return installMemoUI({document,eventBus,getDocument:()=>wasm.borrowDocumentHandle(),getGeneration:()=>wasm.documentGeneration,canMutate:editable,confirmDelete,
  getSelection:()=>{const handler=getInputHandler();if(!handler||!handler.canEditHyperlink())throw Error('현재 선택 영역에서는 메모를 넣을 수 없습니다.');
   const selected=handler.getSelection();if(selected)return selected;const caret=handler.getCursorPosition();return {start:caret,end:caret}},
  runSnapshot:(label,operation)=>{const handler=getInputHandler();if(!handler||!editable())throw Error('현재 편집 상태에서는 메모를 변경할 수 없습니다.');let completed=false;
   handler.executeOperation({kind:'snapshot',operationType:label,operation:target=>{if(target.borrowDocumentHandle()!==wasm.borrowDocumentHandle())throw Error('문서가 변경되어 작업을 중단했습니다.');operation();completed=true;return handler.getCursorPosition()}});
   if(!completed)throw Error('현재 편집 상태에서 메모 작업이 거절됐습니다.');
  }
 });
}

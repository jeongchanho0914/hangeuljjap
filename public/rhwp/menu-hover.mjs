/** Interaction mode is local to one menu bar: hover closes on leave; a click
 * or keyboard activation pins until an outside click, command, or Escape. */
function sync(host,item,pinned){
 if(host.openMenu!==item){
  const old=host.openMenu;old?.classList.remove('open');old?.querySelector('.menu-title')?.setAttribute('aria-expanded','false');
  item.classList.add('open');host.openMenu=item;host.updateMenuStates(item);host.onMenuOpen?.(item.dataset.menu??'',item);
 }
 host.__menuPinned=pinned;item.querySelector('.menu-title')?.setAttribute('aria-expanded','true');
}
function isMouse(event){return event.pointerType==='mouse'||event.pointerType==='pen'}
export function bindTitleClicks(host){
 for(const [index,item] of host.menuItems.entries()){
  const title=item.querySelector('.menu-title');if(!title)continue;
  if(!title.hasAttribute('tabindex'))title.setAttribute('tabindex','0');
  title.setAttribute('role','button');title.setAttribute('aria-haspopup','menu');title.setAttribute('aria-expanded','false');
  title.addEventListener('mousedown',event=>{if(event.button!==0)return;event.preventDefault();sync(host,item,true)});
  title.addEventListener('keydown',event=>{
   if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
   if(event.key==='Enter'||event.key===' '||event.key==='ArrowDown'){
    event.preventDefault();event.stopPropagation();sync(host,item,true);return;
   }
   if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();event.stopPropagation();const step=event.key==='ArrowRight'?1:-1,next=host.menuItems[(index+step+host.menuItems.length)%host.menuItems.length];
    next?.querySelector('.menu-title')?.focus();if(host.openMenu&&next)sync(host,next,true);
   }
  });
 }
}
export function bindTitleHover(host){
 for(const item of host.menuItems){
  const title=item.querySelector('.menu-title');if(!title)continue;
  title.addEventListener('pointerenter',event=>{if(!isMouse(event)||event.buttons>0)return;sync(host,item,host.__menuPinned===true)});
  item.addEventListener('pointerleave',event=>{
   if(!isMouse(event)||host.__menuPinned||host.openMenu!==item)return;
   // Submenus and the dropdown remain descendants, including overflow panels.
   if(event.relatedTarget&&item.contains(event.relatedTarget))return;
   host.closeAll();
  });
 }
}
export function resetMenu(host){host.__menuPinned=false;host.openMenu?.querySelector('.menu-title')?.setAttribute('aria-expanded','false')}

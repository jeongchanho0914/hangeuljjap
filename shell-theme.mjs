// The editor iframe normally shares the shell's origin. Reflect its *actual*
// effective theme when accessible; use saved settings during load/fallback.
// Nothing in this module writes to the user's settings.
export function startShellTheme(win=window, root=document.documentElement) {
  let media,childRoot=null,observer=null,frame=null,onLoad=null;
  try { media=win.matchMedia?.('(prefers-color-scheme: dark)'); } catch { media=null; }
  const update = () => {
    const actual=childRoot?.dataset?.themeEffective;
    if(actual==='light'||actual==='dark'){root.dataset.shellTheme=actual;return}
    let mode='light';
    try {
      const value=JSON.parse(win.localStorage.getItem('rhwp-settings')||'{}')?.theme?.mode;
      if(value==='light'||value==='dark'||value==='system')mode=value;
    } catch {}
    root.dataset.shellTheme=mode==='dark'||(mode==='system'&&media?.matches)?'dark':'light';
  };
  const onStorage=event=>{if(event.key==='rhwp-settings'||event.key===null)update()};
  const clearChild=()=>{observer?.disconnect();observer=null;childRoot=null};
  const attachEditor=iframe=>{
    if(frame&&onLoad)frame.removeEventListener('load',onLoad);
    clearChild();frame=null;onLoad=null;
    if(!iframe||typeof iframe.addEventListener!=='function'||typeof iframe.removeEventListener!=='function'){update();return}
    frame=iframe;onLoad=()=>{
      clearChild();
      try {
        const candidate=frame?.contentDocument?.documentElement;
        if(candidate&&typeof win.MutationObserver==='function'){
          const next=new win.MutationObserver(update);
          next.observe(candidate,{attributes:true,attributeFilter:['data-theme-effective']});
          childRoot=candidate;observer=next;
        }
      } catch {clearChild()}
      update();
    };
    frame?.addEventListener('load',onLoad);onLoad();
  };
  win.addEventListener('storage',onStorage);
  if(media?.addEventListener)media.addEventListener('change',update);
  else media?.addListener?.(update);
  update();
  const dispose=()=>{
    if(frame&&onLoad)frame.removeEventListener('load',onLoad);
    clearChild();frame=null;onLoad=null;win.removeEventListener('storage',onStorage);
    if(media?.removeEventListener)media.removeEventListener('change',update);
    else media?.removeListener?.(update);
  };
  dispose.attachEditor=attachEditor;
  return dispose;
}

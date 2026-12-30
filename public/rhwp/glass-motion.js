// Pointer-reactive highlights are purely decorative; keyboard and reduced-motion users see a still surface.
(() => {
  const motion = matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)');
  const bind = () => {
    for (const bar of document.querySelectorAll('#icon-toolbar, #style-bar, #menu-bar')) {
      bar.addEventListener('pointermove', event => {
        if (!motion.matches) return;
        const rect = bar.getBoundingClientRect();
        bar.style.setProperty('--glass-x', `${event.clientX - rect.left}px`);
        bar.style.setProperty('--glass-y', `${event.clientY - rect.top}px`);
      }, { passive:true });
      bar.addEventListener('pointerleave', () => { bar.style.removeProperty('--glass-x'); bar.style.removeProperty('--glass-y'); });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, {once:true}); else bind();
})();
// A restrained magnetic response on toolbar controls. Only the hovered button
// moves; the logical document selection and all keyboard targets stay intact.
(() => {
  const motion = matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)');
  const bind = () => {
    for (const bar of document.querySelectorAll('#icon-toolbar,#style-bar')) {
      bar.addEventListener('pointermove', event => {
        if (!motion.matches || !(event.target instanceof Element)) return;
        const button = event.target.closest('button');
        if (!button || !bar.contains(button) || button.disabled) return;
        const rect=button.getBoundingClientRect();
        button.style.setProperty('--pull-x', `${Math.max(-1.5,Math.min(1.5,((event.clientX-rect.left)/rect.width-.5)*3))}px`);
        button.style.setProperty('--pull-y', `${Math.max(-1.5,Math.min(1.5,((event.clientY-rect.top)/rect.height-.5)*3))}px`);
      }, {passive:true});
      bar.addEventListener('pointerout', event => {
        if (!(event.target instanceof Element)) return;
        const button=event.target.closest('button');
        if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
        button.style.removeProperty('--pull-x');button.style.removeProperty('--pull-y');
      });
    }
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();

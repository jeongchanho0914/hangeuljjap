// Synchronize the optional light-glass layer with the editor's actual theme.
// The link starts at `not all` so it cannot flash over the native dark skin.
(() => {
  const root = document.documentElement;
  const glass = document.getElementById('glass-theme');
  if (!glass) return;
  const update = () => { glass.media = root.dataset.themeEffective === 'dark' ? 'not all' : 'all'; };
  update();
  if (typeof MutationObserver === 'function') {
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme-effective'] });
  }
})();

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('vite'));
const { parse } = viteRequire('postcss');
const root = resolve(import.meta.dirname, '..');
const marker = '/* Reviewed visible-glass enhancement */';
function patch(file) {
  const css = readFileSync(resolve(root, 'public/rhwp', file), 'utf8');
  assert.equal(css.split(marker).length, 2, `${file}: patch must occur exactly once`);
  return parse(css.slice(css.indexOf(marker)), { from: file });
}
function within(node, type, part) {
  for (let n = node.parent; n; n = n.parent) if (n.type === type && n.params.includes(part)) return true;
  return false;
}
for (const file of ['glass-theme.css', 'glass-dark.css']) test(`${file}: parsed glass surfaces preserve interactions and stacking`, () => {
  const tree = patch(file);
  let reduced = false, unsupported = false, surface = false;
  tree.walkAtRules('media', rule => { if (rule.params.includes('prefers-reduced-transparency:reduce')) reduced = true; });
  tree.walkAtRules('supports', rule => { if (rule.params.startsWith('not ') && rule.params.includes('backdrop-filter')) unsupported = true; });
  tree.walkRules(rule => {
    if (rule.selector.includes('#studio-header')) surface = true;
    if (file === 'glass-dark.css') assert.match(rule.selector, /^html\[data-theme-effective="dark"\]/);
    rule.walkDecls(decl => {
      assert.ok(!['pointer-events', 'z-index', 'position', 'overflow'].includes(decl.prop), `${rule.selector}: ${decl.prop} changes interaction/stacking`);
      if (decl.prop.includes('backdrop-filter') && decl.value !== 'none') assert.ok(!rule.selector.includes('.tb-group') && !rule.selector.includes('#style-bar'), 'do not create stacking contexts in toolbar groups');
      if (decl.prop === 'transform') {
        assert.ok(within(decl, 'atrule', 'pointer:fine') && within(decl, 'atrule', 'prefers-reduced-motion:no-preference'));
      }
    });
  });
  assert.ok(reduced && unsupported && surface, 'requires glass surface and both transparency fallbacks');
});
function luminance(hex) {
  const x = hex.match(/\w\w/g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * x[0] + .7152 * x[1] + .0722 * x[2];
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
function blend(foreground, alpha, background) {
  const a=foreground.match(/\w\w/g), b=background.match(/\w\w/g);
  return a.map((v,i)=>Math.round(parseInt(v,16)*alpha+parseInt(b[i],16)*(1-alpha)).toString(16).padStart(2,'0')).join('');
}
test('representative text and glass colors meet normal-text contrast', () => {
  const light = patch('glass-theme.css').toString(), dark = patch('glass-dark.css').toString();
  for (const token of ['rgba(241,238,255,.96)', 'rgba(239,237,255,.96)', '#4b6280']) assert.ok(light.includes(token));
  for (const token of ['#294f7a', '#413d78', '#245672', '#293c59', '#22334e']) assert.ok(dark.includes(token));
  for (const bg of ['efedff','f1eeff','eef6ff']) for (const under of ['000000','ffffff']) for (const fg of ['526782','4b6280','253c5c']) {
    assert.ok(contrast(fg, blend(bg, .96, under)) >= 4.5, `${fg} on ${bg} over ${under}`);
  }
  for (const bg of ['294f7a','413d78','245672','293c59','22334e']) for (const fg of ['eef5ff','c2d3e9','b8cce6']) {
    assert.ok(contrast(fg,bg) >= 4.5, `${fg} on ${bg}`);
  }
});

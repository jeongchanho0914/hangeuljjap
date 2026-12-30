import assert from 'node:assert/strict';
import { clampLeadingSelection as clamp } from '../public/rhwp/selection-rect-fix.mjs';

// Regression: a centered paragraph returned a rectangle beginning at the page
// margin instead of the first character; only its leading edge should change.
const raw = [{pageIndex:0,x:37.8,y:80.5,width:232.4,height:26.7}];
const caret = {pageIndex:0,x:243.5,y:81.8,height:26.7};
const fixed = clamp(raw,caret,2,0,2,1);
assert.equal(fixed[0].x,243.5);
assert.ok(Math.abs(fixed[0].width-26.7)<1e-8);
assert.equal(raw[0].x,37.8); // No modification to the caller's array.
assert.equal(raw[0].width,232.4);

// Other selections and ambiguous caret geometry retain engine behavior.
assert.strictEqual(clamp(raw,caret,2,1,2,2),raw);
assert.strictEqual(clamp(raw,caret,2,0,3,1),raw);
assert.strictEqual(clamp(raw,caret,2,0,2,0),raw);
assert.strictEqual(clamp(raw,{...caret,pageIndex:1},2,0,2,1),raw);
assert.strictEqual(clamp(raw,{...caret,x:400},2,0,2,1),raw);
assert.strictEqual(clamp(raw,{...caret,y:200},2,0,2,1),raw);
assert.strictEqual(clamp(raw,{...caret,x:NaN},2,0,2,1),raw);
console.log('selection-rect regression tests passed');

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import {beginSave} from '../public/rhwp/save-fence.mjs';

const bundle = await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js', import.meta.url), 'utf8');
function between(start, end) {
  const from = bundle.indexOf(start), to = bundle.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `bundle functions ${start} and ${end} exist`);
  return bundle.slice(from, to);
}

const saveHelpers = between('function nw(e){', 'function rw(e,t){')
  + between('async function dw(e,t,n,r,i,a){', 'function fw(e,t,n,r){');

test('saving falls back to download if the browser rejects the save picker', async () => {
  let warningCount = 0;
  const context = vm.createContext({
    DOMException, window: {}, __styleSave:async()=>null, __styleRisk:()=>({risk:'none'}), CC:()=>[], OC:()=>'.hwp',
    MC: async () => { throw new DOMException('A user gesture is required', 'NotAllowedError'); },
    console: { warn: () => { warningCount++; } },
  });
  vm.runInContext(saveHelpers, context);
  const result = await context.dw({}, 'hwp', new Blob(), '내 문서.hwp', true, null);
  assert.equal(result.method, 'fallback');
  assert.equal(result.fileName, '내 문서.hwp');
  assert.equal(warningCount, 1);
});

test('explicitly cancelling the save picker does not download', async () => {
  const context = vm.createContext({
    DOMException, window: {}, __styleSave:async()=>null, __styleRisk:()=>({risk:'none'}), CC:()=>[], OC:()=>'.hwp',
    MC: async () => { throw new DOMException('Cancelled', 'AbortError'); },
    console: { warn: () => assert.fail('cancellation is not a failure') },
  });
  vm.runInContext(saveHelpers, context);
  assert.equal(await context.dw({}, 'hwp', new Blob(), 'x.hwp', true, null), 'cancelled');
});

test('save as downloads with the chosen file name without asking twice', async () => {
  let namesAsked = 0, downloaded = null, clean = false;
  const context = vm.createContext({
    __rhwpBeginSave: beginSave,
    _w: async () => { namesAsked++; return { fileName: '과제.hwpx', password: null }; },
    gw: async () => assert.fail('the file name was already chosen'),
    iw: () => {}, ow: () => ({ blob: 'test-blob', contentLoss: null }),
    dw: async () => ({ method: 'fallback', handle: null, fileName: '과제.hwpx' }),
    rl: async (_loss, save) => save(),
    il: (_loss, save, markClean) => { save(); markClean(); },
    hw: (blob, name) => { downloaded = { blob, name }; },
    fw: () => {}, YC: async () => {}, sw: () => {},
    yw: (_op, error) => { throw error; },
  });
  vm.runInContext(between('async function vw(e,t){', 'function yw(e,t){'), context);
  const editor = { wasm: { documentGeneration: 1, getSourceFormat: () => 'hwp' },
    eventBus: { on: () => () => {}, emit() {} }, refreshDocumentStatus() {}, documentState: { markDirty() {}, markClean: () => { clean = true; } } };
  await context.vw(editor, 'hwpx');
  assert.equal(namesAsked, 1);
  assert.deepEqual(downloaded, { blob: 'test-blob', name: '과제.hwpx' });
  assert.equal(editor.wasm.fileName, undefined);
  assert.equal(clean, false);
});

const openHelper = between('async function NC(e){', 'var PC=class');

test('open picker starts in the initiating click and the editor still checks unsaved changes', async () => {
  let open, pickerStarted = false;
  const selected = { name: '선택.hwp' };
  const context = vm.createContext({
    EC: () => true,
    AC: async () => { pickerStarted = true; return selected; },
    jC: async () => ({ name: selected.name, bytes: new Uint8Array([1, 2]) }),
    xC: () => '.hwp', console,
  });
  vm.runInContext(openHelper, context);
  const promise = context.NC({
    windowLike: {}, canReplace: () => assert.fail('the prompt must follow file selection'),
    emitOpenDocument: data => { open = data; },
    findFileInput: () => assert.fail('native picker should be used'),
    warn: () => {}, alert: () => {},
  });
  assert.equal(pickerStarted, true, 'picker must start before the function yields');
  await promise;
  assert.equal(open.fileName, '선택.hwp');
  assert.equal(open.fileHandle, selected);
  assert.equal(open.skipUnsavedGuard, false);
  assert.match(bundle, /if\(!await SR\(t\.skipUnsavedGuard\)\)/, 'the document-opening handler enforces the guard');
});

test('fallback open input does not skip the unsaved-changes prompt', async () => {
  let clicked = false;
  const input = { dataset: { skipUnsavedGuard: 'true' }, click() { clicked = true; } };
  const context = vm.createContext({ EC: () => false, xC: () => '.hwp', console });
  vm.runInContext(openHelper, context);
  await context.NC({ windowLike: {}, findFileInput: () => input });
  assert.equal(clicked, true);
  assert.equal(input.dataset.skipUnsavedGuard, undefined);
  assert.match(bundle, /await dR\(i,\{skipUnsavedGuard:r\}\)/, 'input handler applies the guard');
});

test('cancelling the open picker leaves the current document unchanged', async () => {
  const context = vm.createContext({ EC: () => true, AC: async () => null, console });
  vm.runInContext(openHelper, context);
  await context.NC({ windowLike: {}, emitOpenDocument: () => assert.fail('no document chosen'),
    findFileInput: () => assert.fail('cancellation must not reopen the picker') });
});

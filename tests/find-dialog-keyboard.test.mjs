import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const bundle = await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js', import.meta.url), 'utf8');
const from = bundle.indexOf('Lw=class e{'), to = bundle.indexOf(',Rw=class extends A', from);
assert.ok(from >= 0 && to > from, 'find dialog implementation exists');

function setup() {
  let handler;
  const context = vm.createContext({
    HTMLButtonElement: class {},
    document: {addEventListener(type, callback) {assert.equal(type, 'keydown');handler=callback;}, removeEventListener() {}},
  });
  vm.runInContext('var ' + bundle.slice(from, to) + ';', context);
  const dialog = new context.Lw({}, 'replace');
  const query = {}, replacement = {}, other = {};
  dialog._open=true;
  dialog.queryInput=query; dialog.replaceInput=replacement;
  dialog.wrap={contains: target => target===query || target===replacement};
  let searches=[], replacements=0, focused=0;
  dialog.doSearch=direction=>searches.push(direction);
  dialog.doReplace=()=>replacements++;
  dialog.focusInput=()=>focused++;
  dialog.installKeyCaptureHandler();
  function press(target, options={}) {
    let prevented=false, stopped=false;
    handler({target,key:'Enter',shiftKey:false,altKey:false,ctrlKey:false,metaKey:false,isComposing:false,
      preventDefault(){prevented=true},stopPropagation(){stopped=true},...options});
    return {prevented,stopped};
  }
  return {query,replacement,other,press,get searches(){return searches},get replacements(){return replacements},get focused(){return focused}};
}

test('Enter in the document is not intercepted while find is open', () => {
  const s=setup();assert.deepEqual(s.press(s.other),{prevented:false,stopped:false});
  assert.equal(s.searches.length,0);assert.equal(s.replacements,0);
});
test('Enter in search finds next and Shift+Enter finds previous', () => {
  const s=setup();assert.equal(s.press(s.query).prevented,true);s.press(s.query,{shiftKey:true});
  assert.deepEqual(s.searches,[true,false]);assert.equal(s.focused,2);
});
test('Enter in replacement replaces without moving focus to the search box', () => {
  const s=setup();assert.equal(s.press(s.replacement).prevented,true);s.press(s.replacement);
  assert.equal(s.replacements,2);assert.equal(s.focused,0);assert.equal(s.searches.length,0);
});
test('Enter during IME composition does not trigger a search or replacement', () => {
  const s=setup();assert.equal(s.press(s.replacement,{isComposing:true}).prevented,false);
  assert.equal(s.replacements,0);assert.equal(s.searches.length,0);
});

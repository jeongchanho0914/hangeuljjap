import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const bundle=await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8');
const start=bundle.indexOf('setupColorPicker(){'),end=bundle.indexOf('setupAlignButtons(){',start);
assert.ok(start>=0&&end>start);
class Element {
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.handlers={};this.children=[];this.style={};this.attrs={};this.className='';const open=new Set();this.classList={add:x=>open.add(x),remove:x=>open.delete(x),contains:x=>open.has(x),toggle:(x,v)=>v===undefined?(open.has(x)?open.delete(x):open.add(x)):v?open.add(x):open.delete(x)}}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn)}
 setAttribute(name,value){this.attrs[name]=value}
 appendChild(child){this.children.push(child)}
 contains(target){return target===this||this.children.some(child=>child.contains(target))}
 focus(){}
 dispatch(name,event={}){const e={target:this,preventDefault(){this.defaultPrevented=true},stopPropagation(){},...event};for(const f of this.handlers[name]??[])f(e);return e}
 click(){this.valueAtOpen=this.value;this.dispatch('click',{detail:0})}
}
function setup(){
 const document=new Element('document');document.createElement=tag=>new Element(tag);
 const ctx=vm.createContext({document,k:x=>x}),C=vm.runInContext('class C{'+bundle.slice(start,end)+'};C',ctx);
 const c=new C,events=[];Object.assign(c,{btnTextColor:new Element('button'),colorPicker:new Element('input'),colorBar:new Element(),btnHighlight:new Element('button'),highlightDropdown:new Element(),highlightBar:new Element(),highlightColor:'#ffff00',palette:new Element()});
 c.highlightDropdown.appendChild(c.palette);c.container={querySelector:q=>q==='#highlight-palette'?c.palette:null};c.eventBus={emit:(...args)=>events.push(args),on(){}};c.setupColorPicker();c.setupHighlightPicker();
 return {c,events,other:c.palette.children[0].children[1],picker:c.palette.children[0].children[2]};
}
test('custom palette opens on the latest color selected via a palette swatch',()=>{
 const {c,other,picker,events}=setup(),swatch=c.palette.children[1].children[0];swatch.dispatch('mousedown');swatch.click();assert.equal(c.highlightColor,'#ff0000');events.length=0;other.click();assert.equal(picker.valueAtOpen,'#ff0000');assert.equal(events.length,0);
});
test('custom palette follows the toolbar color updated by cursor movement',()=>{
 const {c,other,picker,events}=setup();c.highlightColor='#29aabb';other.click();assert.equal(picker.valueAtOpen,'#29aabb');assert.equal(events.length,0);
});
test('opening custom palette does not apply a color, and committing still applies it once',()=>{
 const {c,other,picker,events}=setup();c.highlightColor='#aabbcc';other.click();assert.equal(events.length,0);picker.value='#113355';picker.dispatch('change');assert.deepEqual(events,[['highlight-pick','#113355']]);assert.equal(c.highlightBar.style.background,'#113355');
});

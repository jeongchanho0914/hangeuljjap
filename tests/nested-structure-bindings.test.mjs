import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';import {bindingMethods} from './nested-binding-test-helper.mjs';
const root=new URL('../public/rhwp/',import.meta.url).pathname;const js=await readFile(root+'rhwp.js');const engine=await import('data:text/javascript;base64,'+js.toString('base64'));const z=await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(x=>readFile(root+'assets/'+x))))});
assert.ok((await readFile(new URL('../public/rhwp/assets/index-DgYYBpxg.js',import.meta.url),'utf8')).includes(bindingMethods()),'experimental bindings must be present in the exact editor bundle');
const context=vm.createContext({z,R:0});const enc=new TextEncoder(),dec=new TextDecoder();
context.I=(s,malloc)=>{const data=enc.encode(s),ptr=malloc(data.length,1)>>>0;new Uint8Array(z.memory.buffer).set(data,ptr);context.R=data.length;return ptr};
context.M=(ptr,len)=>dec.decode(new Uint8Array(z.memory.buffer,ptr>>>0,len));
context.L=index=>{const value=z.__wbindgen_externrefs.get(index);z.__externref_table_dealloc(index);return value};
vm.runInContext('class Binding{'+bindingMethods()+'};this.Binding=Binding;',context);
for(const [method,args,r,c] of [['insertTableRowByPath',[0,false],3,2],['insertTableColumnByPath',[0,true],2,3],['deleteTableRowByPath',[0],1,2],['deleteTableColumnByPath',[0],2,1]])test('bundled binding '+method+' invokes actual engine',()=>{
 const d=engine.HwpDocument.createEmpty();d.createBlankDocument();try{const outer=JSON.parse(d.createTable(0,0,0,1,1)),parent=[{controlIndex:outer.controlIdx,cellIndex:0,cellParaIndex:0}],path=JSON.parse(d.createTableInCellByPath(0,outer.paraIdx,JSON.stringify(parent),0,JSON.stringify({rowCount:2,colCount:2}))).cellPath;
 const binding=new context.Binding();binding.__wbg_ptr=d.__wbg_ptr;assert.equal(JSON.parse(binding[method](0,outer.paraIdx,JSON.stringify(path),...args)).ok,true);const result=JSON.parse(d.getTableDimensionsByPath(0,outer.paraIdx,JSON.stringify(path)));assert.equal(result.rowCount,r);assert.equal(result.colCount,c);
 assert.throws(()=>binding[method](0,outer.paraIdx,'not json',...args));
 }finally{d.free()}
});

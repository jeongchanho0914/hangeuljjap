import test from 'node:test';
import assert from 'node:assert/strict';
import {performNestedStructure,nestedStructureTarget} from '../public/rhwp/nested-structure-ui.mjs';
const path=[{controlIndex:2,cellIndex:3,cellParaIndex:0},{controlIndex:1,cellIndex:4,cellParaIndex:1}];
function create(options={}){
 let grid=Array.from({length:3},(_,r)=>Array.from({length:3},(_,c)=>`R${r}C${c}`)),cursor={sectionIndex:0,parentParaIndex:5,paragraphIndex:1,controlIndex:2,cellIndex:4,cellParaIndex:1,charOffset:2,cellPath:structuredClone(path)},focus=0,operations=0;
 const getIndex=p=>p.at(-1).cellIndex;
 const wasm={
  getTableDimensionsByPath(s,p,j){assert.equal(s,0);assert.equal(p,5);assert.deepEqual(JSON.parse(j).slice(0,-1),path.slice(0,-1));return {rowCount:grid.length,colCount:grid[0].length,cellCount:grid.length*grid[0].length}},
  getCellInfoByPath(s,p,j){const idx=getIndex(JSON.parse(j));return {row:Math.floor(idx/grid[0].length),col:idx%grid[0].length,rowSpan:1,colSpan:1}},
  insertTableRowByPath(s,p,parts,i,side){assert.ok(Array.isArray(parts));operations++;if(options.failAt===operations)return {ok:false};grid.splice(i+(side?1:0),0,Array(grid[0].length).fill('new'));return {ok:true}},
  insertTableColumnByPath(s,p,parts,i,side){assert.ok(Array.isArray(parts));operations++;if(options.failAt===operations)throw Error('failed');for(const row of grid)row.splice(i+(side?1:0),0,'new');return {ok:true}},
  deleteTableRowByPath(s,p,parts,i){operations++;if(grid.length===1)return {ok:false};grid.splice(i,1);return {ok:true}},
  deleteTableColumnByPath(s,p,parts,i){operations++;if(grid[0].length===1)return {ok:false};for(const row of grid)row.splice(i,1);return {ok:true}}
 };
 const input={history:{lastFailureRecovery:'unknown'},textarea:{focus(){focus++}},getCursorPosition:()=>cursor,getSelectedTableRef:()=>options.selected??null,isInCellSelectionMode:()=>!!options.block,getCellTableContext:()=>options.block,
 executeOperation({kind,operation}){assert.equal(kind,'snapshot');const snapshot=structuredClone(grid),old=structuredClone(cursor);this.history.lastFailureRecovery='unknown';try{cursor=operation(wasm)}catch(e){if(!options.failRestore){grid=snapshot;cursor=old;this.history.lastFailureRecovery='restored'}else this.history.lastFailureRecovery='unknown';if(options.swallow)return;throw e}}};
 const svc={getInputHandler:()=>input};return {svc,input,wasm,get grid(){return grid},get cursor(){return cursor},get focus(){return focus}};
}
test('each insert keeps the logical nested cell and valid path',()=>{for(const mode of ['row-above','row-below','col-left','col-right']){const t=create();const result=performNestedStructure(t.svc,mode,2);assert.equal(result.status,'applied');const i=t.cursor.cellPath.at(-1).cellIndex,w=t.grid[0].length;assert.equal(t.grid[Math.floor(i/w)][i%w],'R1C1');assert.equal(t.cursor.charOffset,2);assert.equal(t.focus,1);assert.deepEqual(t.cursor.cellPath.slice(0,-1),path.slice(0,-1))}});
test('row and column deletion choose adjacent valid cell and reset offset',()=>{for(const mode of ['row','col']){const t=create();assert.equal(performNestedStructure(t.svc,mode).status,'applied');assert.equal(t.cursor.charOffset,0);assert.equal(t.cursor.cellPath.at(-1).cellParaIndex,0);const i=t.cursor.cellPath.at(-1).cellIndex;assert.ok(i<t.grid.length*t.grid[0].length)}});
test('unsupported nested object/block selections cannot mutate stale cursor target',()=>{for(const options of [{selected:{cellPath:path}},{block:{cellPath:path}}]){const t=create(options),before=structuredClone(t.grid);assert.equal(performNestedStructure(t.svc,'row-above').status,'unsupported');assert.deepEqual(t.grid,before)}});
test('top-level remains delegated and unavailable API is rejected',()=>{const t=create();t.input.getCursorPosition=()=>({cellPath:path.slice(0,1)});assert.deepEqual(nestedStructureTarget(t.input),{nested:false});assert.deepEqual(performNestedStructure(t.svc,'row'),{handled:false});const u=create();delete u.wasm.insertTableRowByPath;assert.equal(performNestedStructure(u.svc,'row-above').status,'failed')});
test('second edit failure rolls back even when handler swallows errors',()=>{const t=create({failAt:2,swallow:true}),before=structuredClone(t.grid);const result=performNestedStructure(t.svc,'row-above',3);assert.equal(result.status,'failed');assert.deepEqual(t.grid,before);assert.equal(t.focus,0)});
test('failed recovery never reports success',()=>{const t=create({failAt:2,swallow:true,failRestore:true});assert.equal(performNestedStructure(t.svc,'row-above',3).status,'failed_after_change');});
test('reject bad counts without touching document',()=>{const t=create(),before=structuredClone(t.grid);for(const n of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1])assert.equal(performNestedStructure(t.svc,'row-above',n).status,'unsupported');assert.deepEqual(t.grid,before)});
test('stale render geometry is checked against fresh cell metadata',()=>{const t=create();t.wasm.getTableCellBboxesByPath=()=>[{cellIdx:0,row:2,col:1,rowSpan:1,colSpan:1}];assert.equal(performNestedStructure(t.svc,'row-above').status,'applied');const i=t.cursor.cellPath.at(-1).cellIndex;assert.equal(t.grid[Math.floor(i/3)][i%3],'R1C1')});

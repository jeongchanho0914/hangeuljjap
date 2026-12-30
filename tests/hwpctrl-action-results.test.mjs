import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root=new URL('../public/rhwp/',import.meta.url);
const src=await readFile(new URL('rhwp.js',root));
const engine=await import('data:text/javascript;base64,'+src.toString('base64'));
await engine.default({module_or_path:Buffer.concat(await Promise.all(['rhwp_bg-CIK5ISoF.part1','rhwp_bg-CIK5ISoF.part2'].map(f=>readFile(new URL('assets/'+f,root))))) });
const bytes=await readFile(new URL('assets/studio-plugin-DTxgAKj_.js',root));
const plugin=await import('data:text/javascript;base64,'+bytes.toString('base64'));
function create(){const doc=engine.HwpDocument.createEmpty();doc.createBlankDocument();doc.insertText(0,0,0,'가나다');const host={borrowDocument:()=>({handle:doc}),onDocumentSwap(){},read:fn=>fn(doc),transaction:(_n,fn)=>fn({deferPagination(){}}),automation:{execute(){}}};return{doc,api:plugin.default.activate(host)}}
const shape=doc=>JSON.parse(doc.getCharShapeSet(0,0,0));

test('unimplemented CharShape reports false and never claims to apply ShadeColor',()=>{
 const {doc,api}=create();try{
  doc.applyCharFormat(0,0,0,2,JSON.stringify({shadeColor:'#ff0000',bold:true}));const before=doc.exportHwp(),action=api.invoke('CreateAction',['CharShape']),set=api.invoke('CreateSet',['CharShape']);set.SetItem('ShadeColor',4294967295);
  let called=0,cbArgs;const user={id:1};assert.equal(action.Execute(set,(...args)=>{called++;cbArgs=args},user),false);assert.equal(called,1);assert.strictEqual(cbArgs[0],action);assert.strictEqual(cbArgs[1],set);assert.equal(cbArgs[2],false);assert.strictEqual(cbArgs[3],user);assert.deepEqual(doc.exportHwp(),before);assert.equal(shape(doc).ShadeColor,255);
 }finally{doc.free()}
});
test('unimplemented parameter-set action reports false without changing the document',()=>{
 const {doc,api}=create();try{const action=api.invoke('CreateAction',['InsertText']),set=api.invoke('CreateSet',['InsertText']),before=doc.exportHwp();set.SetItem('Text','예상 외 텍스트');assert.equal(action.Execute(set),false);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});
test('supported formatting reports true and actually formats selected text',()=>{
 const {doc,api}=create();try{api.invoke('Run',['SelectAll']);const action=api.invoke('CreateAction',['CharShapeBold']),set=api.invoke('CreateSet',['CharShape']);assert.equal(action.Execute(set),true);assert.equal(shape(doc).Bold,1);for(const format of ['Hwp','Hwpx']){const reopened=new engine.HwpDocument(doc['export'+format]());try{assert.equal(shape(reopened).Bold,1)}finally{reopened.free()}}}finally{doc.free()}
});
test('supported action without necessary selection reports failure',()=>{
 const {doc,api}=create();try{const action=api.invoke('CreateAction',['CharShapeBold']),set=api.invoke('CreateSet',['CharShape']),before=doc.exportHwp();assert.equal(action.Execute(set),false);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});
test('locked supported action reports false without changes',()=>{
 const {doc,api}=create();try{api.invoke('Run',['SelectAll']);api.invoke('LockCommand',['CharShapeBold',true]);const action=api.invoke('CreateAction',['CharShapeBold']),set=api.invoke('CreateSet',['CharShape']),before=doc.exportHwp();assert.equal(action.Execute(set),false);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});
test('a valid parameterless movement continues to report success',()=>{
 const {doc,api}=create();try{const action=api.invoke('CreateAction',['MoveDocBegin']),set=api.invoke('CreateSet',['CharShape']);assert.ok(action);assert.equal(action.Execute(set),true)}finally{doc.free()}
});
test('missing parameter set keeps existing TypeError contract',()=>{
 const {doc,api}=create();try{const action=api.invoke('CreateAction',['CharShapeBold']);assert.throws(()=>action.Execute(null),TypeError)}finally{doc.free()}
});
test('GetDefault and Run do not report success for an unimplemented parameter-set action',()=>{
 const {doc,api}=create();try{const before=doc.exportHwp(),action=api.invoke('CreateAction',['CharShape']),set=api.invoke('CreateSet',['CharShape']);assert.equal(action.GetDefault(set),0);assert.equal(action.Run(),0);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});
test('GetDefault and Run keep success behavior for a supported movement action',()=>{
 const {doc,api}=create();try{const action=api.invoke('CreateAction',['MoveDocBegin']),set=api.invoke('CreateSet',['CharShape']);assert.equal(action.GetDefault(set),1);assert.equal(action.Run(),1)}finally{doc.free()}
});
test('Action callback receives the real successful result and the supplied context once',()=>{
 const {doc,api}=create();try{api.invoke('Run',['SelectAll']);const action=api.invoke('CreateAction',['CharShapeBold']),set=api.invoke('CreateSet',['CharShape']),user={marker:1};let calls=0;assert.equal(action.Execute(set,(a,s,result,data)=>{calls++;assert.strictEqual(a,action);assert.strictEqual(s,set);assert.equal(result,true);assert.strictEqual(data,user)},user),true);assert.equal(calls,1);assert.equal(shape(doc).Bold,1)}finally{doc.free()}
});
test('a non-empty parameter set is never silently ignored or applied',()=>{
 const {doc,api}=create();try{api.invoke('Run',['SelectAll']);const action=api.invoke('CreateAction',['CharShapeBold']),set=api.invoke('CreateSet',['CharShape']),before=doc.exportHwp(),user={marker:2};set.SetItem('Bold',0);let calls=0;assert.equal(action.GetDefault(set),0);assert.equal(action.Execute(set,(a,s,result,data)=>{calls++;assert.strictEqual(a,action);assert.strictEqual(s,set);assert.equal(result,false);assert.strictEqual(data,user)},user),false);assert.equal(calls,1);assert.deepEqual(doc.exportHwp(),before);assert.equal(shape(doc).Bold,0)}finally{doc.free()}
});
test('unsupported or malformed parameter sets fail closed before action executes',()=>{
 const {doc,api}=create();try{api.invoke('Run',['SelectAll']);const action=api.invoke('CreateAction',['CharShapeBold']),before=doc.exportHwp();assert.equal(action.GetDefault(),0);assert.equal(action.Execute({}),false);assert.equal(action.Execute({ignored:'value'}),false);assert.equal(action.Execute({ignored:'value',toObject(){return {}}}),false);assert.equal(action.Execute(23),false);assert.equal(action.Execute({toObject(){throw Error('invalid')}}),false);assert.equal(action.Execute(new Map([['Bold',0]])),false);assert.equal(action.Execute(new Set(['Bold'])),false);assert.equal(action.Execute(new Date()),false);const genuine=api.invoke('CreateSet',['CharShape']);genuine.SetItem('Bold',0);assert.equal(action.Execute(structuredClone(genuine)),false);assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});
test('inherited object prototype names are not actions or direct Run commands',()=>{
 const {doc,api}=create();try{const before=doc.exportHwp();for(const name of ['toString','constructor','valueOf','hasOwnProperty','__proto__']){assert.equal(api.invoke('CreateAction',[name]),null);let called=0,success;api.invoke('Run',[name,(_action,result)=>{called++;success=result}]);assert.equal(called,1);assert.equal(success,false)}assert.deepEqual(doc.exportHwp(),before)}finally{doc.free()}
});

// Conservative structural gate: only notes whose HWPX representation contains
// ordinary text and automatic note numbering may use expanded paste.
import {Inflate} from './pako-inflate.mjs';
const NS='http://www.hancom.co.kr/hwpml/2011/paragraph';
const MAX_SECTION=16_000_000,MAX_TOTAL=32_000_000,MAX_MARKUP_TAGS=30_000;
const tooComplex=()=>Object.assign(Error('문서 구조가 너무 복잡해 각주 붙여넣기를 안전하게 확인할 수 없습니다.'),{code:'NOTE_PROOF_TOO_COMPLEX'});
function boundedInflate(raw,size){
 const stream=new Inflate({raw:true,chunkSize:65536}),chunks=[];let total=0;
 stream.onData=chunk=>{total+=chunk.length;if(total>size||total>MAX_SECTION)throw Error('Archive expanded beyond declared size');chunks.push(chunk)};
 if(!raw.length)throw Error('Empty deflate stream');
 for(let offset=0;offset<raw.length;offset+=65536){const end=Math.min(offset+65536,raw.length);if(!stream.push(raw.subarray(offset,end),end===raw.length)||stream.err)throw Error('Damaged compressed section');}
 if(!stream.ended||total!==size)throw Error('Truncated compressed section');const out=new Uint8Array(total);let pos=0;for(const chunk of chunks){out.set(chunk,pos);pos+=chunk.length}return out;
}
function crc32(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let j=0;j<8;j++)n=n&1?(n>>>1)^0xedb88320:n>>>1}return (n^0xffffffff)>>>0}
const allowed=new Set(['footNote','endNote','subList','p','run','t','ctrl','autoNum','autoNumFormat','linesegarray','lineseg']);
function sections(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true),decode=new TextDecoder('utf-8',{fatal:true});
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){end=i;break}if(end<0)throw Error('Invalid archive');
 const count=u16(end+10);if(count===65535||u16(end+4)||u16(end+6))throw Error('Unsupported archive');let p=u32(end+16),out=[],total=0;const seen=new Set();
 for(let i=0;i<count;i++){
  if(p+46>b.length||u32(p)!==0x02014b50)throw Error('Invalid archive');const flags=u16(p+8),method=u16(p+10),compressed=u32(p+20),size=u32(p+24),nl=u16(p+28),el=u16(p+30),cl=u16(p+32),local=u32(p+42),name=decode.decode(b.subarray(p+46,p+46+nl));
  if(name==='Contents/header.xml'||/^Contents\/section\d+\.xml$/.test(name)){
   if(flags&1||![0,8].includes(method)||size>MAX_SECTION||compressed>MAX_SECTION||seen.has(name)||local+30>b.length||u32(local)!==0x04034b50)throw Error('Unsupported note archive');seen.add(name);total+=size;if(total>MAX_TOTAL)throw Error('Archive is too large');
   const start=local+30+u16(local+26)+u16(local+28);if(start+compressed>b.length)throw Error('Truncated archive');const raw=b.subarray(start,start+compressed),plain=method===0?raw:boundedInflate(raw,size);if(plain.length!==size||crc32(plain)!==u32(p+16))throw Error('Damaged section');out.push({name,text:decode.decode(plain)});
  }p+=46+nl+el+cl;
 }
 if(!out.length)throw Error('No sections');return out;
}
function elChildren(n){return Array.from(n.children??[])}
const elem=(n,name)=>n?.namespaceURI===NS&&n.localName===name;
function attrs(n){return Array.from(n.attributes??[]).map(a=>[a.name,a.value]).sort((a,b)=>a[0].localeCompare(b[0]))}
function signature(n,depth=0){if(depth>128)throw Error('Note structure is too deeply nested');if(n.nodeType!==1||elem(n,'linesegarray'))return null;return [n.namespaceURI,n.localName,attrs(n),Array.from(n.childNodes??[]).map(c=>c.nodeType===3?['text',c.nodeValue]:c.nodeType===1?signature(c,depth+1):null).filter(Boolean)]}
function noteProof(note,allowRuby,expectedTexts){
 const permitted=allowRuby?new Set([...allowed,'dutmal','mainText','subText']):allowed,nodes=[note,...Array.from(note.getElementsByTagName('*'))];if(nodes.some(n=>n.namespaceURI!==NS||!permitted.has(n.localName)))throw Error('Unsupported note content');
 const sub=elChildren(note).filter(n=>elem(n,'subList'));if(sub.length!==1)throw Error('Invalid note');const paras=elChildren(sub[0]);if(!paras.length||paras.some(n=>!elem(n,'p')))throw Error('Invalid note paragraphs');
 return paras.map((p,paraIndex)=>{
  let prefix=0,firstControl=false,anyControl=false,text='',tokens=[];
  for(const part of elChildren(p)){
   if(elem(part,'linesegarray'))continue;
   if(!elem(part,'run'))throw Error('Invalid paragraph');const style=attrs(part);
   for(const run of elChildren(part)){
    if(elem(run,'t')){if(elChildren(run).length)throw Error('Nested text control');const value=run.textContent;text+=value;if(!firstControl)prefix+=Array.from(value).length;for(const ch of value)tokens.push(['text',ch,style]);}
    else if(elem(run,'ctrl')){const c=elChildren(run);if(c.length!==1||!elem(c[0],'autoNum'))throw Error('Unsupported control');firstControl=anyControl=true;text+=' ';tokens.push(['auto',signature(run)]);}
    else if(allowRuby&&elem(run,'dutmal')){const children=elChildren(run);if(children.length!==2||!elem(children[0],'mainText')||!elem(children[1],'subText')||children.some(x=>elChildren(x).length))throw Error('Unsupported ruby');tokens.push(['ruby',signature(run)]);}
    else throw Error('Unsupported run content');
   }
  }if(allowRuby&&anyControl&&text!==expectedTexts?.[paraIndex]){const raw=Array.from(text),wanted=Array.from(expectedTexts?.[paraIndex]??'');if(raw.length!==wanted.length+1)throw Error('Ambiguous note padding');let at=0;while(at<wanted.length&&raw[at]===wanted[at])at++;if(raw[at]!==' '||raw.slice(at+1).join('')!==wanted.slice(at).join(''))throw Error('Ambiguous note padding');while(at>0&&raw[at-1]===' ')at--;let position=0,chosen;for(const token of tokens){if(token[0]==='text'||token[0]==='auto'){if(position>=at&&raw[position]!==' ')break;if(position>=at&&raw[position]===' '&&token[0]==='text'&&!chosen)chosen=token;position++}}if(!chosen)throw Error('Ambiguous note padding');chosen[0]='padding';text=wanted.join('')}return {prefix,anyControl,text,tokens,paragraph:attrs(p)};
 });
}
/** Find the note through its section, body paragraph, and same-kind control order. */
export function captureNoteStructure({doc,context,before,selection,allowRuby=false}){
 let exported;try{
  const starts=JSON.parse(doc.getSectionStarts()),controls=JSON.parse(doc.getControls()),target=starts[context.sectionIdx]+context.paraIdx;
  if(!Number.isSafeInteger(target)||!Array.isArray(controls))return null;
  const ordered=controls.filter(c=>c.list===0&&c.para===target&&['fn','en'].includes(c.ctrlId)).sort((a,b)=>a.controlIndex-b.controlIndex),ordinal=ordered.findIndex(c=>c.controlIndex===context.controlIdx);if(ordinal<0||ordered.some(c=>!Number.isSafeInteger(c.controlIndex)||c.controlIndex<0)||new Set(ordered.map(c=>c.controlIndex)).size!==ordered.length)return null;
  exported=doc.exportHwpxWithReport();const report=JSON.parse(exported.contentLoss());if(report?.count!==0||!Array.isArray(report.losses)||report.losses.length)return null;
  const xml=sections(exported.takeBytes());let tags=0;for(const entry of xml){let p=-1;while((p=entry.text.indexOf('<',p+1))!==-1)if(++tags>MAX_MARKUP_TAGS)throw tooComplex()}
  const file=xml.find(e=>e.name===`Contents/section${context.sectionIdx}.xml`),header=xml.find(e=>e.name==='Contents/header.xml');if(!file||!header)return null;
  const tree=new DOMParser().parseFromString(file.text,'application/xml');if(tree.getElementsByTagName('parsererror').length)return null;const root=tree.documentElement;if(!root)return null;
  const rootChildren=elChildren(root),pIndices=rootChildren.map((node,index)=>elem(node,'p')?index:-1).filter(index=>index>=0),paragraphIndex=pIndices[context.paraIdx],paragraph=rootChildren[paragraphIndex];if(!paragraph)return null;
  const notes=[];for(const [i,run] of elChildren(paragraph).entries()){if(!elem(run,'run'))continue;for(const [j,child] of elChildren(run).entries()){if(!elem(child,'ctrl'))continue;for(const [k,note] of elChildren(child).entries())if(elem(note,'footNote')||elem(note,'endNote'))notes.push({node:note,path:[paragraphIndex,i,j,k]})}}
  if(notes.length!==ordered.length||notes.some((n,i)=>(n.node.localName==='footNote'?'fn':'en')!==ordered[i].ctrlId))return null;
  const selected=notes[ordinal],parsed=noteProof(selected.node,allowRuby,before.texts);if(parsed.length!==before.paraCount||!parsed.every((p,i)=>p.text===before.texts[i]))return null;
  // Preserve all other notes, including notes inside tables or in other sections.
  const others=[];for(const entry of [...xml].sort((a,b)=>a.name.localeCompare(b.name))){const otherTree=entry===file?tree:new DOMParser().parseFromString(entry.text,'application/xml');if(otherTree.getElementsByTagName('parsererror').length||!otherTree.documentElement)return null;const stack=[{node:otherTree.documentElement,path:[]}];while(stack.length){const item=stack.pop(),node=item.node;if(item.path.length>256)throw Error('Document is too deeply nested');if(elem(node,'footNote')||elem(node,'endNote')){if(!(entry===file&&JSON.stringify(item.path)===JSON.stringify(selected.path)))others.push([entry.name,item.path,signature(node)]);continue}const children=elChildren(node);for(let i=children.length-1;i>=0;i--)stack.push({node:children[i],path:[...item.path,i]})}}

  const a=selection?.start??{fnParaIdx:context.innerParaIdx,charOffset:context.charOffset},b=selection?.end??a;
  for(let p=a.fnParaIdx;p<=b.fnParaIdx;p++){const instance=parsed[p];if(!instance)return null;if(!allowRuby&&p===a.fnParaIdx&&a.charOffset>instance.prefix)return null;if(!allowRuby&&p===b.fnParaIdx&&b.charOffset>instance.prefix)return null;if(!allowRuby&&p<b.fnParaIdx&&instance.anyControl)return null;}
  const outside=[];
  for(const entry of xml.filter(e=>/^Contents\/section\d+\.xml$/.test(e.name)).sort((a,b)=>a.name.localeCompare(b.name))){
   const t=entry===file?tree:new DOMParser().parseFromString(entry.text,'application/xml');if(t.getElementsByTagName('parsererror').length||!t.documentElement)return null;
   const strip=(node,path,depth=0)=>{if(depth>256)throw Error('Document too deeply nested');if(entry===file&&JSON.stringify(path)===JSON.stringify(selected.path))return ['selected-note'];if(elem(node,'linesegarray'))return null;let children=elChildren(node),index=-1;return [node.namespaceURI,node.localName,attrs(node),Array.from(node.childNodes??[]).map(c=>c.nodeType===3?['text',c.nodeValue]:c.nodeType===1?strip(c,[...path,++index],depth+1):null).filter(Boolean)]};
   outside.push([entry.name,strip(t.documentElement,[])]);
  }
  return {kind:ordered[ordinal].ctrlId,paragraphs:parsed,otherNotes:others,header:header.text,outside};
 }catch(error){if(error?.code==='NOTE_PROOF_TOO_COMPLEX')throw error;return null}finally{exported?.free()}
}
export function verifyNoteStructure(args){return !!captureNoteStructure(args)}
export function verifySingleNoteInsertion(before,after,para,offset,text){
 if(!before||!after||before.kind!==after.kind||before.header!==after.header||before.paragraphs.length!==after.paragraphs.length||JSON.stringify(before.otherNotes)!==JSON.stringify(after.otherNotes))return false;
 const chars=Array.from(text);if(!chars.length)return false;const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(let i=0;i<before.paragraphs.length;i++){
  const a=before.paragraphs[i],b=after.paragraphs[i];if(!same(a.paragraph,b.paragraph))return false;if(i!==para){if(!same(a.tokens,b.tokens))return false;continue}
  let position=0,indices=[];for(let j=0;j<a.tokens.length;j++){if(position===offset)indices.push(j);const token=a.tokens[j];if(token[0]==='text'||token[0]==='auto')position++}if(position===offset)indices.push(a.tokens.length);if(!indices.length||b.tokens.length!==a.tokens.length+chars.length)return false;
  const preserved=indices.some(index=>same(a.tokens.slice(0,index),b.tokens.slice(0,index))&&same(a.tokens.slice(index),b.tokens.slice(index+chars.length))&&chars.every((ch,j)=>b.tokens[index+j]?.[0]==='text'&&b.tokens[index+j][1]===ch));if(!preserved)return false;
 }
 return true;
}
/** Check non-target note structure and every original unselected glyph/style. */
export function verifyExtendedNoteChange(before,after,start,end,lines){
 if(!before||!after||before.kind!==after.kind||before.header!==after.header||JSON.stringify(before.otherNotes)!==JSON.stringify(after.otherNotes)||!Array.isArray(lines)||!lines.length)return false;
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),old=before.paragraphs,next=after.paragraphs,delta=lines.length-(end.fnParaIdx-start.fnParaIdx+1);
 if(next.length!==old.length+delta)return false;
 for(let i=0;i<start.fnParaIdx;i++)if(!same(old[i].tokens,next[i]?.tokens)||!same(old[i].paragraph,next[i]?.paragraph))return false;
 for(let i=end.fnParaIdx+1;i<old.length;i++)if(!same(old[i].tokens,next[i+delta]?.tokens)||!same(old[i].paragraph,next[i+delta]?.paragraph))return false;
 const first=old[start.fnParaIdx],last=old[end.fnParaIdx];if(!first||!last||!same(first.paragraph,next[start.fnParaIdx]?.paragraph))return false;
 const prefix=first.tokens.slice(0,start.charOffset),suffix=last.tokens.slice(end.charOffset);
 for(let i=0;i<lines.length;i++){
  const actual=next[start.fnParaIdx+i]?.tokens,inserted=Array.from(lines[i]),left=i===0?prefix:[],right=i===lines.length-1?suffix:[];
  if(!actual||actual.length!==left.length+inserted.length+right.length||!same(actual.slice(0,left.length),left)||!same(actual.slice(left.length+inserted.length),right))return false;
  for(let j=0;j<inserted.length;j++)if(actual[left.length+j]?.[0]!=='text'||actual[left.length+j][1]!==inserted[j])return false;
 }
 return true;
}

// Formatting can append character/font/border definitions; every existing
// definition must remain unchanged, and only selected glyph styles may differ.
export function verifyNoteFormatting(before,after,start,end){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!before||!after||before.kind!==after.kind||!same(before.otherNotes,after.otherNotes)||!same(before.outside,after.outside)||before.paragraphs.length!==after.paragraphs.length)return false;
 try{
  const parser=new DOMParser(),old=parser.parseFromString(before.header,'application/xml'),now=parser.parseFromString(after.header,'application/xml');
  if(old.getElementsByTagName('parsererror').length||now.getElementsByTagName('parsererror').length)return false;
  const expandable=new Set(['charProperties','fontface','borderFills']);
  function unchanged(a,b){
   if(!a||!b||a.nodeType!==b.nodeType)return false;
   if(a.nodeType===3)return a.nodeValue===b.nodeValue;
   if(a.nodeType!==1)return true;
   if(a.namespaceURI!==b.namespaceURI||a.localName!==b.localName)return false;
   const expand=expandable.has(a.localName),withoutCount=x=>attrs(x).filter(([k])=>!(expand&&k==='itemCnt'));
   if(!same(withoutCount(a),withoutCount(b)))return false;
   const ac=Array.from(a.childNodes??[]),bc=Array.from(b.childNodes??[]);
   if(expand){const ae=elChildren(a),be=elChildren(b);if(ae.length>be.length||!ae.every((v,i)=>same(signature(v),signature(be[i]))))return false;return true;}
   return ac.length===bc.length&&ac.every((v,i)=>unchanged(v,bc[i]));
  }
  if(!unchanged(old.documentElement,now.documentElement))return false;
  for(let p=0;p<before.paragraphs.length;p++){
   const a=before.paragraphs[p],b=after.paragraphs[p];if(!same(a.paragraph,b.paragraph)||a.tokens.length!==b.tokens.length)return false;
   let position=0;
   for(let i=0;i<a.tokens.length;i++){
    const x=a.tokens[i],y=b.tokens[i],selected=p>=start.fnParaIdx&&p<=end.fnParaIdx&&position>=(p===start.fnParaIdx?start.charOffset:0)&&position<(p===end.fnParaIdx?end.charOffset:Number.MAX_SAFE_INTEGER);
    if(x[0]==='text'){if(y[0]!=='text'||x[1]!==y[1]||!selected&&!same(x,y))return false;position++;}
    else{if(!same(x,y))return false;if(x[0]==='auto')position++;}
   }
  }
  return true;
 }catch{return false}
}

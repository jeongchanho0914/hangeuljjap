/** Conservative HWPX ZIP preflight. This is NOT a sandbox for the HWP parser. */
const MAX_ENTRIES = 512;
const MAX_ENTRY = 16 * 1024 * 1024;
const MAX_TOTAL = 32 * 1024 * 1024;
const MAX_ARCHIVE = 4 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true});
const fail = () => { throw new Error('unsafe_archive'); };
const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
const crcTable = Uint32Array.from({length:256},(_,n) => {let c=n;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function updateCrc(crc, bytes) {for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return crc>>>0}

/**
 * Validate central/local ZIP records and count real decompressed bytes. Reject
 * ZIP64, encrypted/multipart archives, data descriptors and other formats the
 * preflight cannot bound confidently. CPU and parser limits are still needed.
 */
export async function validateHwpxZip(bytes) {
 if (!(bytes instanceof Uint8Array) || bytes.length > MAX_ARCHIVE || bytes.length < 22) fail();
 const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u16 = p => {if(p<0||p+2>bytes.length)fail();return v.getUint16(p,true)};
 const u32 = p => {if(p<0||p+4>bytes.length)fail();return v.getUint32(p,true)};
 let eocd=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-22-65535);p--) {
  if(u32(p)===0x06054b50 && p+22+u16(p+20)===bytes.length){eocd=p;break}
 }
 if(eocd<0||u16(eocd+4)!==0||u16(eocd+6)!==0||u16(eocd+8)!==u16(eocd+10))fail();
 const count=u16(eocd+10), size=u32(eocd+12), start=u32(eocd+16);
 if(!count||count>MAX_ENTRIES||start+size!==eocd)fail();
 let pos=start,total=0;const entries=[], names=new Set();
 for(let i=0;i<count;i++) {
  if(pos+46>eocd||u32(pos)!==0x02014b50)fail();
  const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),unpacked=u32(pos+24),n=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),disk=u16(pos+34),offset=u32(pos+42);
  const end=pos+46+n+extra+comment;
  if(end>eocd||!n||disk||flags&~0x800||![0,8].includes(method)||packed===0xffffffff||unpacked===0xffffffff||offset===0xffffffff||unpacked>MAX_ENTRY||(total+=unpacked)>MAX_TOTAL)fail();
  const nameBytes=bytes.subarray(pos+46,pos+46+n);let name;try{name=decoder.decode(nameBytes)}catch{fail()}
  if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').some(x=>x==='..'||x==='.')||/[\x00-\x1f\x7f]/.test(name)||names.has(name))fail();names.add(name);
  if(offset+30>start||u32(offset)!==0x04034b50||u16(offset+6)!==flags||u16(offset+8)!==method||u32(offset+14)!==crc||u32(offset+18)!==packed||u32(offset+22)!==unpacked)fail();
  const localN=u16(offset+26),localExtra=u16(offset+28),data=offset+30+localN+localExtra;
  if(data>start||data+packed>start||!same(nameBytes,bytes.subarray(offset+30,offset+30+localN)))fail();
  entries.push({offset,end:data+packed,data,packed,unpacked,method,crc});pos=end;
 }
 if(pos!==eocd)fail();
 entries.sort((a,b)=>a.offset-b.offset);
 for(let i=1;i<entries.length;i++)if(entries[i].offset<entries[i-1].end)fail();
 for(const entry of entries) {
  const input=bytes.subarray(entry.data,entry.end);let stream;
  try {stream=entry.method===8?new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')):new Blob([input]).stream()}
  catch {fail()}
  const reader=stream.getReader();let actual=0,crc=0xffffffff;
  try {while(true){const {done,value}=await reader.read();if(done)break;actual+=value.length;if(actual>entry.unpacked||actual>MAX_ENTRY){await reader.cancel();fail()}crc=updateCrc(crc,value)}}catch{try{await reader.cancel()}catch{}fail()}
  if(actual!==entry.unpacked||((crc^0xffffffff)>>>0)!==entry.crc)fail();
 }
}

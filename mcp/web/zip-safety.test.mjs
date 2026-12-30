import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {validateHwpxZip} from './zip-safety.mjs';

function zip(payload, opts={}) {
 const name=Buffer.from(opts.name??'Contents/section0.xml'), data=Buffer.from(payload), packed=deflateRawSync(data);
 let crc=0xffffffff;for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1}crc=(crc^0xffffffff)>>>0;
 const size=opts.declared??data.length;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(size,22);local.writeUInt16LE(name.length,26);
 const center=Buffer.alloc(46);center.writeUInt32LE(0x02014b50,0);center.writeUInt16LE(20,4);center.writeUInt16LE(20,6);center.writeUInt16LE(8,10);center.writeUInt32LE(crc,16);center.writeUInt32LE(packed.length,20);center.writeUInt32LE(size,24);center.writeUInt16LE(name.length,28);
 const offset=local.length+name.length+packed.length, length=center.length+name.length;
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([local,name,packed,center,name,end]);
}
test('accepts a well-formed compressed HWPX archive',async()=>{await validateHwpxZip(zip('<xml>안녕</xml>'))});
test('rejects oversized claimed expansion before decompressing',async()=>{await assert.rejects(validateHwpxZip(zip('a',{declared:17*1024*1024})),/unsafe_archive/)});
test('rejects forged sizes when actual expansion exceeds metadata',async()=>{await assert.rejects(validateHwpxZip(zip(Buffer.alloc(1024*1024,65),{declared:1})),/unsafe_archive/)});
test('rejects corrupted data and path traversal',async()=>{let bytes=zip('hello');bytes[30+Buffer.byteLength('Contents/section0.xml')]^=255;await assert.rejects(validateHwpxZip(bytes),/unsafe_archive/);await assert.rejects(validateHwpxZip(zip('a',{name:'../section.xml'})),/unsafe_archive/)});
test('rejects unknown flag bits including streaming descriptors',async()=>{let bytes=zip('hello');bytes.writeUInt16LE(8,6);await assert.rejects(validateHwpxZip(bytes),/unsafe_archive/)});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createD1Approver} from './approval.mjs';

test('D1 approvals require exact bound user ID and integer approved=1',async()=>{
 const users=new Map([['alice',1],['bob',0],['charlie','1']]);let sql,bind;
 const db={prepare(s){sql=s;return {bind(x){bind=x;return {first:async()=>users.has(x)?{approved:users.get(x)}:null}}}}};
 const authorize=createD1Approver(db);
 assert.equal(await authorize('alice'),true);assert.equal(bind,'alice');assert.match(sql,/WHERE user_id = \?/);
 assert.equal(await authorize('bob'),false);assert.equal(await authorize('charlie'),false);
 assert.equal(await authorize("alice' OR 1=1 --"),false);assert.equal(bind,"alice' OR 1=1 --");
 assert.equal(await authorize(''),false);assert.equal(await authorize('a'.repeat(513)),false);
 users.set('alice',0);assert.equal(await authorize('alice'),false);
});
test('missing or failing database does not authorize',async()=>{
 assert.throws(()=>createD1Approver(null));const fn=createD1Approver({prepare(){throw Error('offline')}});
 await assert.rejects(fn('alice'));
});

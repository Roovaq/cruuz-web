const {test}=require('node:test'),assert=require('node:assert/strict');
const {recoveryKey,readPending,rememberPending,confirmPending}=require('../lib/business/request-recovery.ts');
function storage(){const map=new Map();return{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
test('request recovery survives a UI reload; confirmed requests can start anew',()=>{
 const s=storage(),key=recoveryKey('company','user','booking'),body={pickup:'A',destination:'B'};
 let n=0;const uuid=()=>String(++n);
 const first=rememberPending(s,key,body,uuid);
 assert.deepEqual(readPending(s,key),[first]);
 assert.deepEqual(rememberPending(s,key,{...body},uuid),first);assert.equal(n,1);
 const next=rememberPending(s,key,{...body,destination:'C'},uuid);assert.notEqual(next.requestId,first.requestId);
 confirmPending(s,key,first.requestId);assert.deepEqual(readPending(s,key),[next]);
 assert.notEqual(rememberPending(s,key,body,uuid).requestId,first.requestId);
});
test('repayment and booking recovery are isolated by company, user and operation',()=>{
 const s=storage(),key=recoveryKey('company','user','repay');
 rememberPending(s,key,{amount:20},()=> 'first');
 for(const k of [recoveryKey('other','user','repay'),recoveryKey('company','other','repay'),recoveryKey('company','user','booking')])assert.deepEqual(readPending(s,k),[]);
 assert.deepEqual(rememberPending(s,key,{amount:20},()=> 'second'),{body:{amount:20},requestId:'first'});
});
test('unavailable or corrupted storage never silently creates a new request ID',()=>{
 const s=storage(),key=recoveryKey('company','user','repay');s.setItem(key,'broken');
 assert.throws(()=>rememberPending(s,key,{amount:20},()=>{throw Error('must not generate ID')}));
 s.removeItem(key);s.setItem=()=>{throw Error('storage unavailable')};
 assert.throws(()=>rememberPending(s,key,{amount:20},()=> 'first'),/storage unavailable/);
});

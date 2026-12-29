/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS built-in test runner. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readPendingRepayment:read,prepareRepayment:prepare,confirmedRepayment:confirm,clearConfirmedRepayment:clear,repaymentStorageKey:key,withRepaymentLock:locked}=require('../lib/business/billing-safety.ts');
const id='11111111-2222-4333-8444-555555555555',second='22222222-2222-4333-8444-555555555555';
const scope=key('https://staging-api.example.test','company-a','member-a');
function memory(map=new Map()){return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
function receipt(pending,company='company-a'){return {id:'ledger-id',business_account_id:company,kind:'INVOICE_PAYMENT',amount:pending.amount.toFixed(2),reference:'invoice_payment_v1_'+createHash('sha256').update(JSON.stringify([company,pending.requestId])).digest('hex')};}
test('lost response survives browser recreation and retries the same request only',async()=>{
 const store=new Map(),initial=memory(store),original=prepare(initial,scope,25,null,()=>id);
 const restarted=memory(store),restored=read(restarted,scope);
 assert.deepEqual(restored,original);
 assert.deepEqual(prepare(restarted,scope,25,id,()=>{throw Error('must not generate a second ID')}),original);
 await confirm(receipt(original),'company-a',original);clear(restarted,scope,original);
 assert.equal(read(restarted,scope),null);
 assert.equal(prepare(restarted,scope,25,null,()=>second).requestId,second);
});
test('stale tab cannot initiate another payment or silently reuse an unconfirmed key',()=>{
 const s=memory(),pending=prepare(s,scope,25,null,()=>id);
 assert.throws(()=>prepare(s,scope,25,null,()=>second),/reconciled/);
 assert.throws(()=>prepare(s,scope,26,id,()=>second),/reconciled/);
 clear(s,scope,pending);
 assert.throws(()=>prepare(s,scope,25,id,()=>second),/state has changed/);
});
test('storage is scoped by environment, company and membership',()=>{
 const s=memory();prepare(s,scope,25,null,()=>id);
 for(const other of [key('https://api.example.test','company-a','member-a'),key('https://staging-api.example.test','company-b','member-a'),key('https://staging-api.example.test','company-a','member-b')])assert.equal(read(s,other),null);
});
test('invalid storage, failed writes and malformed request data fail closed',()=>{
 const s=memory();s.setItem(scope,'{"amount":25,"requestId":"bad"}');
 assert.throws(()=>prepare(s,scope,25,null,()=>id),/cannot be read/);
 assert.equal(s.getItem(scope),'{"amount":25,"requestId":"bad"}');
 const unwritable={...memory(),setItem(){throw Error('quota')}};
 assert.throws(()=>prepare(unwritable,scope,25,null,()=>id),/quota/);
 assert.throws(()=>prepare({...memory(),setItem(){}},scope,25,null,()=>id),/could not be saved/);
 for(const amount of [NaN,Infinity,-1,0,1.123])assert.throws(()=>prepare(memory(),scope,amount,null,()=>id),/Invalid/);
});
test('only the exact company-scoped ledger confirmation permits clearing',async()=>{
 const s=memory(),pending=prepare(s,scope,25,null,()=>id),row=receipt(pending);
 for(const invalid of [null,{}, {success:true}, {...row,id:''},{...row,business_account_id:'company-b'},{...row,kind:'TOP_UP'},{...row,amount:'24.99'},{...row,reference:receipt({...pending,requestId:second}).reference},receipt(pending,'company-b')]){
  await assert.rejects(confirm(invalid,'company-a',pending),/not been reconciled/);assert.deepEqual(read(s,scope),pending);
 }
 await confirm(row,'company-a',pending);
 assert.throws(()=>clear(s,scope,{...pending,requestId:second}),/state changed/);
 clear(s,scope,pending);assert.equal(read(s,scope),null);
});


test('real Node Web Locks API rejects overlapping operation instead of queueing a new debit',async()=>{
 let release,entered;
 const started=new Promise(resolve=>{entered=resolve;});
 const hold=new Promise(resolve=>{release=resolve;});
 let calls=0;
 const first=locked(navigator.locks,scope,async()=>{calls++;entered();await hold;return 'completed';});
 await started;
 try { await assert.rejects(locked(navigator.locks,scope,async()=>{calls++;}),/Another tab/);assert.equal(calls,1); }
 finally { release(); }
 assert.equal(await first,'completed');
 assert.equal(await locked(navigator.locks,scope,async()=>++calls),2);
});

test('real on-disk Web Storage survives separate Node processes',()=>{
 const {mkdtempSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');const {join,resolve}=require('node:path');const {execFileSync}=require('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'cruuz-recovery-test-'));
 try {
  const storageFile=join(dir,'storage');const helper=resolve('lib/business/billing-safety.ts');
  const run=source=>execFileSync(process.execPath,['--experimental-webstorage','--localstorage-file='+storageFile,'-e',`const h=require(${JSON.stringify(helper)}); const k=${JSON.stringify(scope)}; ${source}`],{encoding:'utf8'}).trim();
  assert.equal(run(`console.log(h.prepareRepayment(localStorage,k,25,null,()=>${JSON.stringify(id)}).requestId)`),id);
  assert.equal(run(`const previous=h.readPendingRepayment(localStorage,k); console.log(h.prepareRepayment(localStorage,k,25,previous.requestId,()=>{throw Error('new ID forbidden')}).requestId)`),id);
 } finally { rmSync(dir,{recursive:true,force:true}); }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {handleContact,handleDeletionStatus} from '../lib/contact/server.ts';
const config={deletionOnly:true,intakeUrl:'https://api.example.invalid/internal/privacy-intake',intakeSecret:randomUUID()+randomUUID()};
const id=randomUUID();
const body={name:'Synthetic Customer',email:'test@example.invalid',phone:'',subject:'Account and Data Deletion',message:'Permanent account and associated data deletion requested. Account type: Rider',website:''};
let ip=0;
function request(overrides={},origin='https://cruuz.org'){
 return new Request('https://cruuz.org/api/data-deletion',{method:'POST',headers:{origin,'content-type':'application/json','idempotency-key':id,'x-forwarded-for':'192.0.2.'+(++ip)},body:JSON.stringify({...body,...overrides})});
}
test('website sends only validated claims and requires matching storage receipt',async()=>{
 const response=await handleContact(request(),config,async(url,options)=>{
 assert.equal(url.href,config.intakeUrl);
 assert.equal(options.redirect,'error');
 assert.equal(options.headers.Authorization,'Bearer '+config.intakeSecret);
 assert.deepEqual(JSON.parse(options.body),{id,role:'Rider',name:body.name,email:body.email,phone:''});
 return Response.json({ok:true,reference:id},{status:201});
 });
 assert.equal(response.status,200);assert.equal((await response.json()).ok,true);
});
test('website fails closed on invalid claims, configuration or gateway response',async()=>{
 const never=async()=>{assert.fail('Unexpected outbound call');};
 assert.equal((await handleContact(request({},'https://other.invalid'),config,never)).status,403);
 assert.equal((await handleContact(request({message:'invalid'}),config,never)).status,400);
 assert.equal((await handleContact(request(),{...config,intakeUrl:'http://api.example.invalid/internal/privacy-intake'},never)).status,503);
 for(const send of [async()=>Response.json({ok:true,reference:randomUUID()}),async()=>Response.json({ok:false},{status:503}),async()=>{throw new Error('offline');}]){
 const r=await handleContact(request(),config,send);assert.ok(r.status>=500);assert.equal((await r.json()).ok,false);
 }
});
test('the configured public origin is checked when Next.js runs behind a proxy',async()=>{
 const proxied=new Request('http://localhost:3000/api/data-deletion',{
  method:'POST',headers:{origin:'https://cruuz.org','content-type':'application/json','idempotency-key':id},body:JSON.stringify(body),
 });
 const accepted=await handleContact(proxied,{...config,siteOrigin:'https://cruuz.org'},
  async()=>Response.json({ok:true,reference:id}));
 assert.equal(accepted.status,200);
 const rejected=await handleContact(request({},'https://other.invalid'),{...config,siteOrigin:'https://cruuz.org'},
  async()=>assert.fail('Untrusted origin reached the gateway'));
 assert.equal(rejected.status,403);
});

test('private status lookup checks origin and forwards only the code, then filters the response',async()=>{
 const code=randomUUID().replaceAll('-','');
 const lookup=(payload,origin='https://cruuz.org')=>new Request('http://localhost:3000/api/data-deletion/status',{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload),
 });
 const cfg={...config,siteOrigin:'https://cruuz.org'};
 const send=async(url,options)=>{
  assert.equal(url.href,config.intakeUrl+'/status');
  assert.equal(options.cache,'no-store');
  assert.equal(options.redirect,'error');
  assert.deepEqual(JSON.parse(options.body),{code});
  return Response.json({ok:true,status:'PROCESSING',updatedAt:'2026-12-08T00:00:00.000Z',customerMessage:'private'});
 };
 const accepted=await handleDeletionStatus(lookup({code,unused:'ignored'}),cfg,send);
 assert.equal(accepted.headers.get('cache-control'),'no-store');
 assert.deepEqual(await accepted.json(),{ok:true,status:'PROCESSING',updatedAt:'2026-12-08T00:00:00.000Z'});
 const never=async()=>assert.fail('Rejected request reached the status gateway');
 assert.equal((await handleDeletionStatus(lookup({code},'https://other.invalid'),cfg,never)).status,403);
 assert.equal((await handleDeletionStatus(lookup({code:id}),cfg,never)).status,400);
 assert.equal((await handleDeletionStatus(lookup({code}),cfg,async()=>Response.json({}, {status:404}))).status,404);
 assert.equal((await handleDeletionStatus(lookup({code}),cfg,async()=>Response.json({ok:true,status:'COMPLETED'}))).status,502);
});


test('isolated hosted intake rejects non-synthetic claims before any gateway access',async()=>{
 const cfg={...config,syntheticOnly:true};
 const never=async()=>assert.fail('Non-synthetic request reached gateway');
 assert.equal((await handleContact(request(),cfg,never)).status,403);
 assert.equal((await handleContact(request({name:'Synthetic Gateway Acceptance',email:'privacy-smoke@example.invalid',phone:'+233000000000'}),cfg,never)).status,403);
 assert.equal((await handleContact(request({name:'Synthetic Gateway Acceptance',email:'privacy-smoke@example.invalid',phone:''}),cfg,async()=>Response.json({ok:true,reference:id},{status:201}))).status,200);
});

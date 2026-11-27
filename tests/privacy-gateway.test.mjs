import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {handleContact} from '../lib/contact/server.ts';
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

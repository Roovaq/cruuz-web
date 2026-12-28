const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const server=import(pathToFileURL(resolve(__dirname,'../lib/contact/server.ts')).href);
const origin='https://website.example.invalid';
const config={deletionOnly:true,siteOrigin:origin,intakeUrl:'https://privacy.example.invalid/internal/privacy-intake',intakeSecret:'synthetic-fixture-secret-only-1234567890'};
const body={name:'Fixture',email:'fixture@example.invalid',phone:'',subject:'Account and Data Deletion',message:'Permanent account and associated data deletion requested. Account type: Rider',website:''};
const request=(path,payload,overrides={})=>new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','idempotency-key':randomUUID(),'x-forwarded-for':randomUUID(),...overrides},body:JSON.stringify(payload)});
test('deletion gateway forwards only the minimal claim and verifies the exact reference',async()=>{
 const {handleContact}=await server;
 const req=request('/api/data-deletion',{...body,extra:'never forward'});
 const id=req.headers.get('idempotency-key');
 const result=await handleContact(req,config,async(url,opts)=>{
  assert.equal(String(url),config.intakeUrl);
  assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  assert.equal(opts.headers.Authorization,'Bearer '+config.intakeSecret);
  assert.deepEqual(JSON.parse(opts.body),{id,role:'Rider',name:body.name,email:body.email,phone:''});
  return Response.json({ok:true,reference:id});
 });
 assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');assert.equal((await result.json()).ok,true);
 const mismatch=await handleContact(request('/api/data-deletion',body),config,async()=>Response.json({ok:true,reference:randomUUID()}));
 assert.equal(mismatch.status,502);assert.equal((await mismatch.json()).ok,false);
});
test('deletion does not fall back to email, rejects invalid origin, payload and upstream config',async()=>{
 const {handleContact}=await server;let calls=0;
 const refused=async()=>{calls++;throw Error('must not send');};
 for(const [req,cfg,status] of [
  [request('/api/data-deletion',body,{origin:'https://foreign.example.invalid'}),config,403],
  [request('/api/data-deletion',{...body,message:'send secrets'}),config,400],
  [request('/api/data-deletion',body),{...config,intakeSecret:undefined,key:'fake',from:'fake',to:'x@example.invalid'},503],
  [request('/api/data-deletion',body),{...config,intakeUrl:'http://privacy.example.invalid/internal/privacy-intake'},503],
  [request('/api/data-deletion',body),{...config,intakeUrl:config.intakeUrl+'?override=1'},503],
 ])assert.equal((await handleContact(req,cfg,refused)).status,status);
 assert.equal(calls,0);
});
test('private status returns only allowed status plus update time, never private provider data',async()=>{
 const {handleDeletionStatus}=await server;const code='A'.repeat(32),updatedAt='2026-12-28T10:00:00.000Z';
 const result=await handleDeletionStatus(request('/api/data-deletion/status',{code,extra:'private'}),config,async(url,opts)=>{
  assert.equal(String(url),config.intakeUrl+'/status');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  assert.deepEqual(JSON.parse(opts.body),{code});return Response.json({ok:true,status:'PROCESSING',updatedAt,phone:'do not disclose',secret:'do not disclose'});
 });
 assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');
 assert.deepEqual(await result.json(),{ok:true,status:'PROCESSING',updatedAt});
 for(const bad of [{status:'COMPLETE',updatedAt},{status:'PROCESSING',updatedAt:'invalid'}]){
  assert.equal((await handleDeletionStatus(request('/api/data-deletion/status',{code}),config,async()=>Response.json({ok:true,...bad}))).status,502);
 }
 assert.equal((await handleDeletionStatus(request('/api/data-deletion/status',{code:'short'}),config,async()=>assert.fail('must not send'))).status,400);
});
test('current website retains normal contact and public deletion links and private route wiring',async()=>{
 const {handleContact}=await server;
 const normal=await handleContact(request('/api/contact',{...body,subject:'General Enquiry',message:'Synthetic enquiry'}),{key:'synthetic',from:'test@example.invalid',to:'support@example.invalid'},async(url,opts)=>{
  assert.equal(url,'https://api.resend.com/emails');assert.equal(JSON.parse(opts.body).subject,'CRUUZ website: General Enquiry');return Response.json({id:'synthetic'});
 });
 assert.equal(normal.status,200);
 const read=p=>readFileSync(resolve(__dirname,'..',p),'utf8');
 for(const p of ['components/layout/Footer.tsx','app/privacy/page.tsx'])assert.match(read(p),/href[=:]\s*["']\/data-deletion["']/);
 assert.match(read('app/api/data-deletion/route.ts'),/deletionOnly: true/);
 assert.match(read('app/api/data-deletion/status/route.ts'),/handleDeletionStatus/);
 assert.match(read('app/data-deletion/page.tsx'),/<DeletionForm \/>/);
 assert.match(read('app/data-deletion/page.tsx'),/<DeletionStatus \/>/);
 assert.match(read('app/data-deletion/DeletionForm.tsx'),/identity verification pending/);
});

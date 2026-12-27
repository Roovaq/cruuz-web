const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const file=path.join(__dirname,'../lib/business/invitation.ts');
// Compile the real module with its ordinary extensionless Next.js imports.
const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
new Function('require','exports','module',code)(key=>{
 if(key==='./login-security')return require('../lib/business/login-security.ts');
 if(key==='./origin')return require('../lib/business/origin.ts');
 throw Error('Unexpected import '+key);
},mod.exports,mod);
const {advanceInvitation,enrollInvitationAuthenticator,confirmInvitationAuthenticator}=mod.exports;
const base='https://staging-api.example.test', token='a'.repeat(64), challengeToken='challenge-token-0123456789';
const active={success:true,data:{membership:{id:'m1',status:'ACTIVE'}}};
const password={kind:'password',email:'EMPLOYEE@example.test',password:'test-password'};
const input=credential=>({apiUrl:base,token,credential});
const challenge={kind:'challenge',challengeToken,expiresAt:2000};
function fixture(...responses){
 const calls=[];
 return {calls,request:async(url,options)=>{
   calls.push({url,options,body:JSON.parse(options.body)});
   assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
   assert.ok(responses.length,'unexpected network call');
   const next=responses.shift();return new Response(JSON.stringify(next.body||next),{status:next.status||200});
 }};
}
test('password-only invitation requires a confirmed active membership',async()=>{
 const f=fixture({success:true,accessToken:'access'},active);
 assert.deepEqual(await advanceInvitation(input(password),f.request,()=>1000),{kind:'accepted',accessToken:'access'});
 assert.deepEqual(f.calls[0].body,{identifier:'employee@example.test',password:'test-password'});
 assert.equal(f.calls[1].options.headers.Authorization,'Bearer access');
 assert.deepEqual(f.calls[1].body,{token});
 const invalid=fixture({success:true,accessToken:'access'},{success:true,data:{membership:{id:'m',status:'SUSPENDED'}}});
 await assert.rejects(advanceInvitation(input(password),invalid.request),/active membership/);
});
test('MFA challenge never consumes invitation or exposes pre-MFA access token',async()=>{
 const f=fixture({success:true,mfaRequired:true,challengeToken,challengeExpiresInSeconds:1,accessToken:'not-authorized'});
 assert.deepEqual(await advanceInvitation(input(password),f.request,()=>1000),challenge);
 assert.equal(f.calls.length,1);
});
test('authenticator and recovery code acceptance uses only verified access',async()=>{
 for(const [code,recovery,proof] of [['123456',false,{token:'123456'}],['ABCDE-12345',true,{recoveryCode:'ABCDE-12345'}]]){
  const f=fixture({success:true,accessToken:'verified',session:{mfaVerified:true}},active);
  const result=await advanceInvitation(input({kind:'challenge',challenge,code,recovery}),f.request,()=>1000);
  assert.equal(result.kind,'accepted');assert.equal(f.calls[0].url,base+'/auth/mfa/verify-login');
  assert.deepEqual(f.calls[0].body,{challengeToken,...proof});
  assert.equal(f.calls[1].options.headers.Authorization,'Bearer verified');
 }
});
test('expired, unverified, forced-password and ambiguous credentials cannot consume invitation',async()=>{
 const expired=fixture();await assert.rejects(advanceInvitation(input({kind:'challenge',challenge,code:'123456',recovery:false}),expired.request,()=>2000),/expired/);assert.equal(expired.calls.length,0);
 for(const response of [{success:true,accessToken:'unverified'},{success:true,accessToken:'unverified',session:{mfaVerified:false}},{success:true,accessToken:'unverified',session:{mfaVerified:true},mfaRequired:true}]){
  const f=fixture(response);await assert.rejects(advanceInvitation(input({kind:'challenge',challenge,code:'123456',recovery:false}),f.request,()=>1000));assert.equal(f.calls.length,1);
 }
 for(const response of [{success:true,mustChangePassword:true,accessToken:'restricted'},{accessToken:'no-success'}]){
  const f=fixture(response);await assert.rejects(advanceInvitation(input(password),f.request));assert.equal(f.calls.length,1);
 }
});
test('enrollment never grants company membership and requires a fresh login after confirmation',async()=>{
 const f=fixture({success:true,mfaEnrollmentRequired:true,accessToken:'enroll-only'},{success:true,secret:'TESTSECRET'},{success:true,recoveryCodes:['ABCDE-12345']});
 assert.deepEqual(await advanceInvitation(input(password),f.request),{kind:'enrollment',accessToken:'enroll-only'});
 assert.equal(await enrollInvitationAuthenticator(base,'enroll-only',f.request),'TESTSECRET');
 assert.deepEqual(await confirmInvitationAuthenticator(base,'enroll-only','123456',f.request),['ABCDE-12345']);
 assert.deepEqual(f.calls.map(x=>x.url),[base+'/auth/login',base+'/auth/mfa/totp/enroll',base+'/auth/mfa/totp/confirm']);
 const wrong=fixture();await assert.rejects(advanceInvitation({...input(password),apiUrl:'https://user:pass@example.test'},wrong.request));assert.equal(wrong.calls.length,0);
});

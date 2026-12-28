const {test}=require("node:test");
const assert=require("node:assert/strict");const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const http=require("node:http");const {once}=require("node:events");
const {stripTypeScriptTypes}=require("node:module");
function load(origin){
 const source=stripTypeScriptTypes(fs.readFileSync(path.resolve(__dirname,"../lib/business/auth-transport.ts"),"utf8"),{mode:"transform"}).replace(/^import .*;$/gm,"").replace("export async function","async function");
 return vm.runInNewContext(source+"\n;businessAuthRequest",{BUSINESS_API_ORIGIN:origin,fetch,AbortController,setTimeout,clearTimeout,JSON,Error});
}
test("business MFA/password transport rejects redirects without replaying secret bodies",async t=>{
 let sent=0,redirected=0;
 const server=http.createServer((req,res)=>{
  sent++;
  if(req.url==="/auth/login"){res.writeHead(307,{Location:"/sink"});return res.end();}
  if(req.url==="/sink")redirected++;
  res.setHeader("Content-Type","application/json");res.end(JSON.stringify({success:true}));
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const request=load("http://127.0.0.1:"+server.address().port);
 await assert.rejects(request("/auth/login",{method:"POST",body:JSON.stringify({password:"synthetic"})}));
 assert.equal(sent,1);assert.equal(redirected,0);
 await assert.rejects(request("//other.example/",{method:"POST"}));assert.equal(sent,1);
 await assert.rejects(request("/auth/mfa/verify-login"));assert.equal(sent,1);
 const result=await request("/business-accounts/me",{headers:{Authorization:"Bearer synthetic"}});
 assert.equal(result.ok,true);assert.equal(result.data.success,true);
});
test("deadline covers response body and abort before request does not send anything",async t=>{
 let sent=0;
 const server=http.createServer((_req,res)=>{sent++;res.writeHead(200,{"Content-Type":"application/json"});res.write("{");});
 server.listen(0,"127.0.0.1");await once(server,"listening");
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const request=load("http://127.0.0.1:"+server.address().port);
 const controller=new AbortController();controller.abort();
 await assert.rejects(request("/business-accounts/me",{},controller.signal,100));assert.equal(sent,0);
 await assert.rejects(request("/auth/mfa/totp/confirm",{method:"POST",body:"{}"},undefined,500));
 assert.equal(sent,1);
});
test("login page routes all credentials through guarded transport and verifies active matching membership",()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,"../app/business/login/page.tsx"),"utf8");
 assert.doesNotMatch(ui,/await fetch\(/);
 assert.match(ui,/activeAttempt.current\?\.abort\(\)/);
 assert.match(ui,/getBusinessAccessToken\(\)!==flowToken.current/);
 assert.match(ui,/membership.businessAccountId!==data.data.account.id/);
 assert.match(ui,/membership.status!=="ACTIVE"/);
 assert.ok(ui.indexOf("assertCurrent();")<ui.indexOf("storage.setItem("));
});

const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
// Transpile the real client and origin with the repository's existing TypeScript.
function loadClient(origin){
 const env={NODE_ENV:'development',NEXT_PUBLIC_CRUUZ_API_URL:origin};
 const loaded=new Map();
 function load(file){
  if(loaded.has(file))return loaded.get(file);
  const exports={};loaded.set(file,exports);
  const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/business',file+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{exports,require:id=>load(id.replace(/^\.\//,'')),process:{env},URL,Headers,fetch,window,Error,JSON});
  return exports;
 }
 return load('api');
}
function storage(){const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
const key='cruuz_business_access_token';
test('actual business client rejects unconfirmed responses, redirects and stale sessions over HTTP',async t=>{
 let requests=0,redirected=0,release,entered;
 const delayed=new Promise(resolve=>{release=resolve;});
 const seen=new Promise(resolve=>{entered=resolve;});
 let release401,entered401;const delayed401=new Promise(resolve=>{release401=resolve;});const seen401=new Promise(resolve=>{entered401=resolve;});
 const server=http.createServer(async(req,res)=>{
  requests++;
  assert.equal(req.headers.authorization,'Bearer fixture-old');
  if(req.url==='/redirect'){res.writeHead(302,{Location:'/redirect-target'});return res.end();}
  if(req.url==='/redirect-target')redirected++;
  if(req.url==='/old-success'){entered();await delayed;}
  if(req.url==='/old-expired'){entered401();await delayed401;res.writeHead(401);return res.end('expired');}
  if(req.url==='/empty')return res.end();
  if(req.url==='/expired'){res.writeHead(401,{'Content-Type':'text/plain'});return res.end('expired');}
  res.setHeader('Content-Type','application/json');
  if(req.url==='/denied')return res.end(JSON.stringify({success:false,data:{id:'should-not-return'},error:{code:'DENIED',message:'Not authorized'}}));
  if(req.url==='/missing')return res.end('{}');
  res.end(JSON.stringify({success:true,data:{id:'company-a'}}));
 });
 t.after(async()=>{release();release401();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));delete global.window;});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 global.window={sessionStorage:storage(),localStorage:storage()};
 const client=loadClient('http://127.0.0.1:'+server.address().port);
 await assert.rejects(client.businessRequest('/ok'),e=>e.code==='BUSINESS_SESSION_REQUIRED');
 assert.equal(requests,0);
 window.sessionStorage.setItem(key,'fixture-old');
 assert.equal((await client.businessRequest('/ok')).id,'company-a');
 await assert.rejects(client.businessRequest('/denied'),e=>e.code==='DENIED');
 await assert.rejects(client.businessRequest('/missing'));
 await assert.rejects(client.businessRequest('/empty'));
 await assert.rejects(client.businessRequest('//example.test/'));
 await assert.rejects(client.businessRequest('/redirect'));
 assert.equal(redirected,0);
 const old=client.businessRequest('/old-success');await seen;
 window.sessionStorage.setItem(key,'fixture-new');release();
 await assert.rejects(old,e=>e.code==='BUSINESS_SESSION_CHANGED');
 assert.equal(window.sessionStorage.getItem(key),'fixture-new');
 window.sessionStorage.setItem(key,'fixture-old');
 const expiry=client.businessRequest('/old-expired');await seen401;window.sessionStorage.setItem(key,'fixture-new');release401();
 await assert.rejects(expiry,e=>e.code==='BUSINESS_SESSION_CHANGED');assert.equal(window.sessionStorage.getItem(key),'fixture-new');
 window.sessionStorage.setItem(key,'fixture-old');
 await assert.rejects(client.businessRequest('/expired'),e=>e.status===401);
 assert.equal(window.sessionStorage.getItem(key),null);
});

/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS built-in test runner. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { resolveBusinessApiOrigin } = require("../lib/business/origin.ts");
const { searchCompanyPlaces } = require("../lib/business/places.ts");
const source = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("same configured HTTPS origin is accepted and normalized", () => {
  assert.equal(resolveBusinessApiOrigin(" https://api.example.test/ ", "https://api.example.test"), "https://api.example.test");
  assert.equal(resolveBusinessApiOrigin(undefined, "https://api.example.test"), "https://api.example.test");
});
test("fails closed for missing, conflicting, malformed and credential-bearing origins", () => {
  for (const [a,b] of [[undefined,undefined],["https://a.example.test","https://b.example.test"],["https://user:pass@a.example.test",undefined],["https://a.example.test/path",undefined],["http://a.example.test",undefined],["https://a.example.test?q=1",undefined]]) {
    assert.equal(resolveBusinessApiOrigin(a,b), null);
  }
});
test("local HTTP requires explicit development mode", () => {
  assert.equal(resolveBusinessApiOrigin("http://localhost:3002"),null);
  assert.equal(resolveBusinessApiOrigin("http://127.0.0.1:3002",undefined,true),"http://127.0.0.1:3002");
});
test("company place search uses authenticated request callback, encodes query and filters invalid coordinates", async () => {
 const controller=new AbortController();let call;
 const valid={id:"p",title:"Airport",subtitle:"Accra",latitude:5.6,longitude:-0.17};
 const result=await searchCompanyPlaces(async (url,options)=>{call={url,options};return {success:true,places:[valid,{...valid,id:"bad",latitude:91},{...valid,id:"null",longitude:null}]};}," Airport & Mall ",controller.signal);
 assert.equal(call.url,"/maps/search-places?q=Airport+%26+Mall");
 assert.equal(call.options.signal,controller.signal);
 assert.deepEqual(result,[valid]);
});
test("abort prevents publishing stale results and bad envelopes fail", async () => {
 const controller=new AbortController();
 assert.deepEqual(await searchCompanyPlaces(async()=>{controller.abort();return {success:true,places:[]};},"Airport",controller.signal),[]);
 await assert.rejects(searchCompanyPlaces(async()=>({success:false,places:[]}),"Airport",new AbortController().signal),/unavailable/);
});
test("short, oversized and aborted searches never call provider",async()=>{
 const controller=new AbortController();const denied=async()=>{throw new Error("unexpected request")};
 assert.deepEqual(await searchCompanyPlaces(denied,"x",controller.signal),[]);
 assert.deepEqual(await searchCompanyPlaces(denied,"a".repeat(121),controller.signal),[]);
 controller.abort();assert.deepEqual(await searchCompanyPlaces(denied,"Airport",controller.signal),[]);
});
test("business UI connects protected place search through bearer-authenticated client",()=>{
 assert.match(source("components/business/CompanyTravelWorkspace.tsx"),/searchCompanyPlaces\(businessRequest,query,controller.signal\)/);
 assert.match(source("lib/business/api.ts"),/headers\.set\("Authorization", `Bearer \$\{token\}`\)/);
 assert.match(source("components/business/CompanyTravelWorkspace.tsx"),/current===generation\.current/);
});
test("business authentication paths use shared fail-closed origin and preserve security gates",()=>{
 for(const file of ["app/business/register/page.tsx","app/business/login/page.tsx","app/business/reset-password/page.tsx","lib/business/api.ts"]){
  const code=source(file); assert.match(code,/BUSINESS_API_ORIGIN/); assert.doesNotMatch(code,/http:\/\/localhost:3002/);
 }
 assert.match(source("app/business/login/page.tsx"),/classifyBusinessLogin\(data, Date.now\(\), afterMfa\)/);
 assert.match(source("lib/business/login-security.ts"),/if \(data.mustChangePassword\)/);
 assert.match(source("lib/business/login-security.ts"),/data.session\?\.mfaVerified !== true/);
});
test("public offering does not advertise unsupported scheduling or complete mobile apps",()=>{
 assert.match(source("app/business/page.tsx"),/Scheduled and recurring company rides are not yet available/);
 assert.doesNotMatch(source("components/home/Download.tsx"),/full mobile app.*complete|App is Ready/);
 assert.match(source("components/drive/DriverProcess.tsx"),/24-hour grace period/);
});

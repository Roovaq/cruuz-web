/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS built-in test runner. */
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {classifyBusinessLogin:classify,businessMfaProof:proof}=require("../lib/business/login-security.ts");
const {validCompanyAmount:amount,companyCheckoutUrl:checkout,companyFundingStatus:status,companyStatementCell:cell}=require("../lib/business/billing-safety.ts");
const token="a".repeat(40);
test("challenge never releases a credential and expires relative to server duration",()=>{
 assert.deepEqual(classify({success:true,mfaRequired:true,accessToken:token,challengeToken:token,challengeExpiresInSeconds:120},100),{kind:"challenge",challengeToken:token,expiresAt:120100});
 for(const duration of [0,-1,Infinity,NaN,undefined]) assert.equal(classify({success:true,mfaRequired:true,challengeToken:token,challengeExpiresInSeconds:duration},100).kind,"blocked");
 assert.equal(classify({success:true,mfaRequired:true,challengeExpiresInSeconds:10},0).kind,"blocked");
});
test("password changes and unverified MFA cannot establish company access",()=>{
 assert.equal(classify({success:true,mustChangePassword:true,accessToken:token},0).kind,"blocked");
 assert.equal(classify({success:true,accessToken:token},0,true).kind,"blocked");
 assert.equal(classify({success:true,accessToken:token,session:{mfaVerified:true}},0,true).kind,"ready");
 assert.equal(classify({success:true,mfaEnrollmentRequired:true,accessToken:token},0).kind,"enrollment");
 assert.equal(classify({success:false,accessToken:token},0).kind,"blocked");
 assert.equal(classify({success:true,accessToken:token},0).kind,"ready");
});
test("authenticator and recovery proofs are distinct",()=>{
 assert.deepEqual(proof(token,"012345",false),{challengeToken:token,token:"012345"});
 assert.deepEqual(proof(token,"ABCDE-12345",true),{challengeToken:token,recoveryCode:"ABCDE-12345"});
 for(const code of ["12345","abcdef","1234567"]) assert.throws(()=>proof(token,code,false));
 assert.throws(()=>proof(token,"012345",true));
});
test("company amounts reject negative, excessive, exponential and fractional-cent values",()=>{
 for(const value of ["","0","-1","1.001","1e3","1000000.01","Infinity"]) assert.equal(amount(value),null);
 assert.equal(amount("0.01"),.01);assert.equal(amount("1000000"),1000000);
});
test("checkout redirect restricted to HTTPS Paystack origin",()=>{
 assert.equal(checkout("https://checkout.paystack.com/abc"),"https://checkout.paystack.com/abc");
 for(const url of ["https://checkout.paystack.com.evil.test/abc","http://checkout.paystack.com/abc","https://user@checkout.paystack.com/abc","https://checkout.paystack.com/","javascript:alert(1)"]) assert.throws(()=>checkout(url));
});
test("funding success requires confirmed company reference and provider metadata",()=>{
 const tx={reference:"ref",purpose:"BUSINESS_TOPUP",provider:"PAYSTACK",currency:"GHS",status:"SUCCESS"};
 for(const state of ["SUCCESS","PENDING","FAILED"]) assert.equal(status({success:true,transaction:{...tx,status:state}},"ref"),state);
 for(const other of [{reference:"other"},{purpose:"TRIP_PAYMENT"},{provider:"STRIPE"},{currency:"USD"},{status:"UNKNOWN"}]) assert.throws(()=>status({success:true,transaction:{...tx,...other}},"ref"));
 assert.throws(()=>status({success:false,transaction:tx},"ref"));
});
test("CSV export quotes and neutralizes spreadsheet formulas",()=>{
 for(const value of ["=1+1","  +1","\t@SUM(A1)","-1"]) assert.equal(cell(value)[1],"'");
 assert.equal(cell('a"b'),'"a""b"');
});
test("website wires challenge, scoped verification, stable repayment retry and single-flight guards",()=>{
 const login=fs.readFileSync("app/business/login/page.tsx","utf8");
 const billing=fs.readFileSync("components/business/CompanyTravelWorkspace.tsx","utf8");
 assert.match(login,/\/auth\/mfa\/verify-login/);assert.match(login,/\/auth\/mfa\/totp\/confirm/);
 assert.match(billing,/\/business-accounts\/funding\/verify/);
 assert.match(billing,/prepareRepayment\(storage,recoveryKey,value,pending\?\.requestId\?\?null/);
 assert.match(billing,/paymentInFlight.current/);
});

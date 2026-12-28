// Explicit opt-in rendered acceptance; requires an already built loopback website and installed Playwright.
// API traffic is intercepted with synthetic fixtures; all other external browser requests are blocked.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CRUUZ_BROWSER_EXECUTABLE||undefined,headless:true});
 try{
 const context=await browser.newContext({viewport:{width:1280,height:840}});
 const base='http://127.0.0.1:39187',api='https://api.example.invalid';
 const account={id:'fixture-company',legalName:'Fixture Company',status:'ACTIVE',verificationStatus:'VERIFIED'};
 const membership={id:'fixture-member',businessAccountId:account.id,userId:'fixture-user',status:'ACTIVE',role:'OWNER',defaultCostCentreId:'fixture-centre',canViewBilling:true,canManageMembers:true,canManagePolicies:true,canBookForOthers:true};
 const token='fixture-access-token',challenge='fixture-challenge-token-long-enough';
 let mismatch=true,verifyCount=0,repay=[],booking=[],unexpected=[];
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin===base)return route.continue();
  if(u.origin!==api)return route.abort();
  const headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type,accept','content-type':'application/json'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const send=(data,status=200)=>route.fulfill({status,headers,body:JSON.stringify(data)});
  const success=data=>send({success:true,data});
  if(u.pathname==='/auth/login'){assert.equal(req.postDataJSON().identifier,'fixture@example.test');return send({success:true,mfaRequired:true,challengeToken:challenge,challengeExpiresInSeconds:120});}
  if(u.pathname==='/auth/mfa/verify-login'){verifyCount++;assert.deepEqual(req.postDataJSON(),{challengeToken:challenge,token:'123456'});return send({success:true,accessToken:token,session:{mfaVerified:true}});}
  if(u.pathname==='/pricing/hourly')return send({policy:{enabled:false}});
  if(req.headers().authorization!=='Bearer '+token)throw Error('Missing fixture auth token: '+u.pathname);
  if(u.pathname==='/business-accounts/me')return success({account,membership:{...membership,businessAccountId:mismatch?'other-company':account.id}});
  if(u.pathname==='/business-accounts/cost-centres')return success([{id:'fixture-centre',businessAccountId:account.id,name:'Fixture Centre',code:'F',status:'ACTIVE'}]);
  if(['/business-accounts/departments','/business-accounts/members','/business-accounts/member-invitations'].includes(u.pathname))return success([]);
  if(u.pathname==='/business-accounts/billing')return success({balance:{prepaid:100,prepaid_reserved:0,credit_used:25,credit_limit:200,credit_reserved:0},ledger:[],reconciliation:{balanced:true,top_ups:100,prepaid_fares:0,invoice_fares:25,invoice_payments:0,expected_prepaid:100,expected_credit_used:25,expected_prepaid_reserved:0,expected_credit_reserved:0,invalid_fare_entries:0,invalid_settled_bookings:0}});
  if(u.pathname==='/business-accounts/billing/repay'){repay.push(req.postDataJSON());return success({id:'fixture-repayment'});}
  if(u.pathname==='/business-accounts/travel'){if(req.method()==='POST'){booking.push(req.postDataJSON());return success({id:'fixture-booking'});}return success([]);}
  unexpected.push(u.pathname);return send({success:false,message:'Unexpected synthetic route'},404);
 });
 const page=await context.newPage();page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const key=kind=>'cruuz_business_pending_v1:'+JSON.stringify([account.id,membership.userId,kind]);
 const login=async()=>{await page.goto(base+'/business/login');await page.getByPlaceholder('you@company.com').fill('fixture@example.test');await page.getByPlaceholder('Enter your password').fill('fixture-test-password');await page.getByRole('button',{name:'Sign in to CRUUZ Business'}).click();await page.getByRole('heading',{name:'Verify your identity'}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('cruuz_business_access_token')),null);await page.getByLabel('Authenticator code').fill('123456');await page.getByRole('button',{name:'Verify and sign in'}).click();};
 await login();await page.getByText('No active Business membership was confirmed.',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('cruuz_business_access_token')),null);console.log('PASS rendered MFA rejects cross-company membership without storing credentials');
 mismatch=false;await login();await page.waitForURL('**/business/dashboard');await page.getByRole('heading',{name:'Fixture Company',level:1}).waitFor();assert.equal(verifyCount,2);assert.equal(await page.evaluate(()=>sessionStorage.getItem('cruuz_business_access_token')),token);console.log('PASS rendered successful MFA and authenticated company dashboard (synthetic API)');
 await page.evaluate(({key,body})=>sessionStorage.setItem(key,JSON.stringify([{requestId:'original-repayment',body}])),{key:key('repay'),body:{amount:25}});
 await page.getByRole('button',{name:'Billing',exact:true}).click();await page.getByText('An invoice repayment is unconfirmed.',{exact:false}).waitFor();
 await page.getByText('Balances match the company ledger and open reservations.').waitFor();
 await page.getByRole('button',{name:'Pay invoices from company wallet'}).click();await page.getByText('Invoice repayment recorded.',{exact:false}).waitFor();assert.deepEqual(repay,[{amount:25,requestId:'original-repayment'}]);assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key('repay')),null);console.log('PASS rendered billing restores exact repayment ID and confirms only once');
 await page.evaluate(key=>sessionStorage.setItem(key,JSON.stringify([{requestId:'original-booking',body:{pickupAddress:'Fixture pickup',dropoffAddress:'Fixture destination',rideTypeId:'GO'}}])),key('booking'));
 await page.getByRole('button',{name:'Company travel',exact:true}).click();await page.getByRole('button',{name:/Retry Fixture pickup/}).click();await page.waitForFunction(key=>sessionStorage.getItem(key)===null,key('booking'));assert.equal(booking.length,1);assert.equal(booking[0].requestId,'original-booking');console.log('PASS rendered booking restores exact pending ID and confirms only once');
 await page.getByRole('button',{name:'Overview',exact:true}).click();await page.evaluate(key=>sessionStorage.setItem(key,'corrupt'),key('repay'));await page.getByRole('button',{name:'Billing',exact:true}).click();await page.getByRole('button',{name:'Pay invoices from company wallet'}).waitFor();await delay(200);assert.equal(await page.getByRole('button',{name:'Pay invoices from company wallet'}).isDisabled(),true);assert.equal(await page.getByRole('button',{name:/Add company funds/}).isDisabled(),true);console.log('PASS corrupted repayment recovery blocks financial actions');
 await page.getByRole('button',{name:'Sign out'}).click();await page.waitForURL('**/business/login');assert.equal(await page.evaluate(()=>sessionStorage.getItem('cruuz_business_access_token')),null);console.log('PASS browser sign-out removes session credential');
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 await context.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});

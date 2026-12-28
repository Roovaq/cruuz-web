"use client";
import { useCallback,useEffect,useRef,useState } from 'react';
import { businessRequest, BusinessApiError } from '@/lib/business/api';
import type { BusinessContext,BusinessCostCentre,BusinessMember,BusinessDepartment } from '@/lib/business/types';
import { BUSINESS_API_ORIGIN as API } from '@/lib/business/origin';
import { searchCompanyPlaces, type CompanyPlace } from '@/lib/business/places';
import { recoveryKey, readPending, rememberPending, confirmPending, type PendingRequest } from '@/lib/business/request-recovery';
import { validCompanyAmount, companyCheckoutUrl, companyFundingStatus, companyStatementCell } from '@/lib/business/billing-safety';
const field='w-full rounded-xl border border-white/15 bg-slate-900 p-3 text-white',button='rounded-xl bg-sky-500 px-4 py-3 font-bold text-slate-950 disabled:opacity-40';
type Place=CompanyPlace;
type HourlyVehicle = {vehicle:string;terms?:string};
type HourlyPolicy = {enabled?:boolean;vehicles?:HourlyVehicle[]};
type TravelRow = {id:string;department_id?:string;fare:number|string;status:string;funding_mode:string;trip_status?:string;reject_reason?:string;trip_id?:string;rider_pin?:string;requested_by?:string;request:{pickupAddress:string;dropoffAddress?:string;rideTypeId:string;hourlyHours?:number}};
type Money=number|string;
type Reconciliation={balanced:boolean;top_ups:Money;prepaid_fares:Money;invoice_fares:Money;invoice_payments:Money;expected_prepaid:Money;expected_credit_used:Money;expected_prepaid_reserved:Money;expected_credit_reserved:Money;invalid_fare_entries:number|string;invalid_settled_bookings:number|string};
type BillingData = {reconciliation?:Reconciliation;balance:{prepaid:number;prepaid_reserved:number;credit_used:number;credit_limit:number;credit_reserved:number};ledger?:{id:string;kind:string;created_at:string;amount:number}[]};
type BillingStatement = {company:string;month:string;total:number;excludedInvalidEntries?:number;lines:{trip_id:string;cost_centre_id:string;funding_mode:string;fare:number;charged_at:string}[]};
type TravelPolicy = {id:string;name:string;status:string;maximum_fare_per_trip?:number;maximum_daily_spend?:number;maximum_monthly_spend?:number;allowed_ride_types:string[]};

function PlacePicker({label,onSelect}:{label:string;onSelect:(p:Place|null)=>void}){
 const[selected,setSelected]=useState(false);
 const[query,setQuery]=useState(''),[results,setResults]=useState<Place[]>([]),[error,setError]=useState('');
 const generation=useRef(0);
 useEffect(()=>{
   if(selected||query.trim().length<2)return;
   const controller=new AbortController(), current=generation.current;
   const timer=setTimeout(()=>{
     void searchCompanyPlaces(businessRequest,query,controller.signal).then(places=>{
       if(!controller.signal.aborted&&current===generation.current){
         setResults(places);setError(places.length?'':'No matching locations found.');
       }
     }).catch(error=>{
       if(!controller.signal.aborted&&current===generation.current){
         setResults([]);setError(error instanceof Error?error.message:'Location search unavailable.');
       }
     });
   },350);
   return()=>{clearTimeout(timer);controller.abort();};
 },[query,selected]);
 return <div className="block space-y-2"><label className="block space-y-2"><span>{label}</span><input value={query} maxLength={120} className={field} placeholder="Search a location" onChange={e=>{generation.current++;setSelected(false);setQuery(e.target.value);setResults([]);onSelect(null);setError('');}}/></label>{error&&<span role="status" className="text-amber-300">{error}</span>}{results.length>0&&<div className="max-h-48 overflow-y-auto rounded-xl bg-slate-900">{results.map(p=><button type="button" key={p.id} className="block w-full p-3 text-left hover:bg-slate-800" onClick={()=>{generation.current++;setSelected(true);setQuery(p.title);setResults([]);setError('');onSelect(p);}}>{p.title}<span className="ml-2 text-xs text-slate-400">{p.subtitle}</span></button>)}</div>}</div>;
}
export function CompanyTravelWorkspace({context,costCentres,members}:{context:BusinessContext;costCentres:BusinessCostCentre[];members:BusinessMember[]}){
 const[rows,setRows]=useState<TravelRow[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pickup,setPickup]=useState<Place|null>(null),[dropoff,setDropoff]=useState<Place|null>(null);
 const[service,setService]=useState('GO'),[hours,setHours]=useState('1'),[vehicle,setVehicle]=useState('GO'),[policy,setPolicy]=useState<HourlyPolicy|null>(null),[centre,setCentre]=useState(context.membership.defaultCostCentreId||''),[rider,setRider]=useState(context.membership.userId),[mode,setMode]=useState('PREPAID');
 const actionInFlight=useRef(false);
 const bookingKey=recoveryKey(context.account.id,context.membership.userId,'booking');
 const [pendingBookings,setPendingBookings]=useState<PendingRequest<Record<string,unknown>>[]>([]);
 const [bookingRecovery,setBookingRecovery]=useState<{key:string;error:string}|null>(null);
 const bookingReady=bookingRecovery?.key===bookingKey&&!bookingRecovery.error;
 useEffect(()=>{
   // Read browser storage after mount; no request may start until this scope is restored.
   const timer=window.setTimeout(()=>{
     try{setPendingBookings(readPending(window.sessionStorage,bookingKey));setBookingRecovery({key:bookingKey,error:''});}
     catch(e){setPendingBookings([]);setBookingRecovery({key:bookingKey,error:e instanceof Error?e.message:'Pending requests unavailable.'});}
   },0);
   return()=>window.clearTimeout(timer);
 },[bookingKey]);
 const reload=useCallback(async()=>{try{setRows(await businessRequest<TravelRow[]>('/business-accounts/travel'));setError('');}catch(e){setRows([]);setError(e instanceof Error?e.message:'Company travel unavailable.');}},[]);
 useEffect(()=>{const initial=setTimeout(()=>{void reload();},0);const timer=setInterval(()=>{if(document.visibilityState==='visible')void reload();},15000);return()=>{clearTimeout(initial);clearInterval(timer);};},[reload]);
 useEffect(()=>{if(!API)return;let active=true;fetch(`${API}/pricing/hourly`).then(r=>r.json()).then(data=>{if(active){setPolicy(data.policy);if(data.policy?.vehicles?.length&&!data.policy.vehicles.some((v:{vehicle:string})=>v.vehicle==='GO'))setVehicle(data.policy.vehicles[0].vehicle);}}).catch(()=>{});return()=>{active=false;};},[]);
 const canBookOthers=['OWNER','ADMIN'].includes(context.membership.role)||context.membership.canBookForOthers;
 const approve=(row:TravelRow)=>['OWNER','ADMIN'].includes(context.membership.role)||(context.membership.role==='MANAGER'&&!!context.membership.departmentId&&context.membership.departmentId===row.department_id);
 async function act(path:string,body:unknown){if(actionInFlight.current)return;actionInFlight.current=true;setBusy(true);try{await businessRequest(path,{method:'POST',body:JSON.stringify(body)});await reload();}catch(e){setError(e instanceof Error?e.message:'Company request failed.');}finally{actionInFlight.current=false;setBusy(false);}}
 async function submitBooking(body:Record<string,unknown>){
   if(actionInFlight.current||!bookingReady)return;
   actionInFlight.current=true;setBusy(true);setError('');
   try{
     const pending=rememberPending(window.sessionStorage,bookingKey,JSON.parse(JSON.stringify(body)) as Record<string,unknown>,()=>window.crypto.randomUUID());
     setPendingBookings(readPending(window.sessionStorage,bookingKey));
     const result=await businessRequest<TravelRow>('/business-accounts/travel',{method:'POST',body:JSON.stringify({...pending.body,requestId:pending.requestId})});
     if(!result?.id)throw new Error('Booking result is unconfirmed. Retry the pending request.');
     confirmPending(window.sessionStorage,bookingKey,pending.requestId);
     setPendingBookings(readPending(window.sessionStorage,bookingKey));await reload();
   }catch(e){setError(e instanceof Error?e.message:'Booking result is unconfirmed. Retry the pending request.');}
   finally{actionInFlight.current=false;setBusy(false);}
 }
 function submit(e:React.FormEvent){e.preventDefault();if(actionInFlight.current)return;if(!pickup||(service!=='HOURLY'&&!dropoff)){setError('Select the required locations from search results.');return;}void submitBooking({pickupAddress:`${pickup.title}, ${pickup.subtitle}`,pickupLat:pickup.latitude,pickupLng:pickup.longitude,dropoffAddress:dropoff?`${dropoff.title}, ${dropoff.subtitle}`:'',dropoffLat:dropoff?.latitude,dropoffLng:dropoff?.longitude,rideTypeId:service,hourlyHours:service==='HOURLY'?Number(hours):undefined,hourlyVehicle:service==='HOURLY'?vehicle:undefined,costCentreId:centre,riderId:rider,fundingMode:mode});}
 return <section className="space-y-6"><header><h2 className="text-2xl font-black">Company travel</h2><p className="mt-2 text-sm text-slate-400">Request a quote, get company approval, then request a driver. Approval reserves the cost centre budget and company funding. Quotes and approvals expire after 15 minutes.</p></header>{error&&<p role="alert" className="rounded-xl bg-amber-500/10 p-4 text-amber-200">{error}</p>}
 {!bookingReady&&<p role="status" className="text-amber-200">{bookingRecovery?.key===bookingKey?bookingRecovery.error:'Checking pending booking requests…'}</p>}
 {bookingReady&&pendingBookings.length>0&&<div className="space-y-2 rounded-xl border border-amber-400/30 p-4"><p>Unconfirmed requests in this tab. Retry with the original details to avoid duplicate bookings.</p>{pendingBookings.map(p=><button type="button" key={p.requestId} disabled={busy||!bookingReady} className={button} onClick={()=>void submitBooking(p.body)}>Retry {String(p.body.pickupAddress)} → {String(p.body.dropoffAddress||'Flexible destination')}</button>)}</div>}
 <form onSubmit={submit} className="grid gap-4 rounded-3xl border border-white/10 p-5 sm:grid-cols-2"><PlacePicker label="Pickup" onSelect={setPickup}/><PlacePicker label={service==='HOURLY'?'Destination (optional)':'Destination'} onSelect={setDropoff}/>
 <label>Service<select className={field} value={service} onChange={e=>setService(e.target.value)}>{['GO','COMFORT','XL','EXEC','AIRPORT','ACCESS','HOURLY'].map(t=><option key={t} disabled={t==='HOURLY'&&!policy?.enabled}>{t}</option>)}</select></label>
 <label>Cost centre<select required className={field} value={centre} onChange={e=>setCentre(e.target.value)}><option value="">Choose an assigned cost centre</option>{costCentres.filter(c=>c.status==='ACTIVE').map(c=><option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}</select></label>
 <label>Rider<select className={field} value={rider} onChange={e=>setRider(e.target.value)}><option value={context.membership.userId}>Myself</option>{canBookOthers&&members.filter(m=>m.status==='ACTIVE'&&m.userId!==context.membership.userId).map(m=><option key={m.id} value={m.userId}>{m.jobTitle||m.userId}</option>)}</select></label>
 <label>Payment<select className={field} value={mode} onChange={e=>setMode(e.target.value)}><option value="PREPAID">Company prepaid wallet</option><option value="INVOICE">Invoicing approved by CRUUZ</option></select></label>
 {service==='HOURLY'&&<><label>Hours<input required type="number" min="1" max="12" step="1" className={field} value={hours} onChange={e=>setHours(e.target.value)}/></label><label>Vehicle<select className={field} value={vehicle} onChange={e=>setVehicle(e.target.value)}>{(policy?.vehicles||[]).map((v:HourlyVehicle)=><option key={v.vehicle} value={v.vehicle}>{v.vehicle}</option>)}</select></label><p className="text-sm text-slate-400 sm:col-span-2">{policy?.vehicles?.find((v:HourlyVehicle)=>v.vehicle===vehicle)?.terms} Waiting at stops counts toward time. Company extensions require support approval.</p></>}
 <button disabled={busy||!bookingReady||(service==='HOURLY'&&!policy?.enabled)} className={button}>Request quote and approval</button></form>
 <div className="flex justify-between"><h3 className="font-bold">Requests and journeys</h3><button className="text-sky-300" disabled={busy} onClick={()=>void reload()}>Refresh</button></div>
 {!rows.length&&<p className="text-slate-400">No company travel requests in your access scope.</p>}{rows.map(row=><article key={row.id} className="space-y-3 rounded-2xl border border-white/10 p-5"><div className="flex flex-wrap justify-between gap-3"><strong>{row.request.pickupAddress} → {row.request.dropoffAddress||'Flexible Hourly destination'}</strong><span>GHS {Number(row.fare).toFixed(2)}</span></div><p className="text-sm text-slate-400">{row.status} · {row.funding_mode} · {row.request.rideTypeId}{row.request.hourlyHours?` · ${row.request.hourlyHours} hours`:''}{row.trip_status?` · Trip ${row.trip_status}`:''}</p>{row.reject_reason&&<p className="text-amber-200">{row.reject_reason}</p>}{row.trip_id&&<p className="text-xs text-slate-400">Trip {row.trip_id}. The rider can follow it in the app.</p>}{row.rider_pin&&<p>Pickup PIN: {row.rider_pin} — share only with your driver at pickup.</p>}
 <div className="flex flex-wrap gap-3">{row.status==='PENDING'&&approve(row)&&<><button className={button} disabled={busy} onClick={()=>void act(`/business-accounts/travel/${row.id}/decision`,{action:'APPROVE'})}>Approve GHS {Number(row.fare).toFixed(2)}</button><button className="text-amber-300" disabled={busy} onClick={()=>{const reason=window.prompt('Rejection reason');if(reason)void act(`/business-accounts/travel/${row.id}/decision`,{action:'REJECT',reason});}}>Reject</button></>}
 {row.status==='APPROVED'&&(approve(row)||row.requested_by===context.membership.userId)&&<button disabled={busy} className={button} onClick={()=>void act(`/business-accounts/travel/${row.id}/dispatch`,{})}>Request driver</button>}
 {['PENDING','APPROVED'].includes(row.status)&&(approve(row)||row.requested_by===context.membership.userId)&&<button disabled={busy} className="text-slate-300" onClick={()=>void act(`/business-accounts/travel/${row.id}/cancel`,{})}>Cancel reservation</button>}</div></article>)}</section>;
}
export function CompanyBillingWorkspace({context}:{context:BusinessContext}){
 const[data,setData]=useState<BillingData|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[amount,setAmount]=useState(''),[month,setMonth]=useState(()=>new Date().toISOString().slice(0,7)),[statement,setStatement]=useState<BillingStatement|null>(null);
 const paymentInFlight=useRef(false), statementGeneration=useRef(0);
 const repayment=useRef<{amount:number;requestId:string}|null>(null);
 const repayKey=recoveryKey(context.account.id,context.membership.userId,'repay');
 const [paymentNotice,setPaymentNotice]=useState(''),[fundingReference,setFundingReference]=useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('reference')||new URLSearchParams(window.location.search).get('trxref')||'');
 const [repayRecovery,setRepayRecovery]=useState<{key:string;error:string}|null>(null);
 const repaymentReady=repayRecovery?.key===repayKey&&!repayRecovery.error;
 useEffect(()=>{
   const timer=window.setTimeout(()=>{
     try{
       const pending=readPending<{amount:number}>(window.sessionStorage,repayKey)[0];
       repayment.current=pending?{amount:pending.body.amount,requestId:pending.requestId}:null;
       if(pending){setAmount(String(pending.body.amount));setPaymentNotice('An invoice repayment is unconfirmed. Retry this amount to reconcile it.');}
       setRepayRecovery({key:repayKey,error:''});
     }catch(e){repayment.current=null;setRepayRecovery({key:repayKey,error:e instanceof Error?e.message:'Pending payment recovery unavailable.'});}
   },0);
   return()=>window.clearTimeout(timer);
 },[repayKey]);
 const reload=useCallback(async()=>{try{setData(await businessRequest<BillingData>('/business-accounts/billing'));setError('');}catch(e){setData(null);setError(e instanceof Error?e.message:'Billing unavailable.');}},[]);
 useEffect(()=>{const initial=setTimeout(()=>{void reload();},0);const timer=setInterval(()=>{if(document.visibilityState==='visible')void reload();},15000);return()=>{clearTimeout(initial);clearInterval(timer);};},[reload]);
 async function verifyFunding(reference:string){
   if(paymentInFlight.current||!reference)return;
   paymentInFlight.current=true;setBusy(true);
   try {
     const result=await businessRequest<unknown>('/business-accounts/funding/verify',{method:'POST',body:JSON.stringify({reference})});
     const status=companyFundingStatus(result,reference);
     setPaymentNotice(status==='SUCCESS'?'Company funding verified. Refreshing the ledger.':status==='FAILED'?'Funding failed or was cancelled. No success was recorded.':'Funding is still pending. Verify again before starting another payment.');
     if(status!=='PENDING'){
       setFundingReference('');
       const url=new URL(window.location.href);url.searchParams.delete('reference');url.searchParams.delete('trxref');window.history.replaceState(window.history.state,'',url);
     }
     await reload();
   }catch(error){setPaymentNotice(error instanceof Error?error.message:'Payment verification unavailable.');}
   finally{paymentInFlight.current=false;setBusy(false);}
 }
 const canFund=['OWNER','ADMIN','FINANCE'].includes(context.membership.role)&&(['OWNER','ADMIN'].includes(context.membership.role)||context.membership.canViewBilling);
 async function pay(kind:'funding'|'repay'){
   const value=validCompanyAmount(amount);
   if(paymentInFlight.current||!repaymentReady||fundingReference||value===null)return;
   try{const pending=readPending<{amount:number}>(window.sessionStorage,repayKey)[0];repayment.current=pending?{amount:pending.body.amount,requestId:pending.requestId}:null;
   if(repayment.current&&(kind!=='repay'||repayment.current.amount!==value)){setPaymentNotice('A previous repayment is unconfirmed. Retry that same amount to reconcile it first.');return;}
   if(kind==='repay'&&!repayment.current){const pending=rememberPending(window.sessionStorage,repayKey,{amount:value},()=>window.crypto.randomUUID());repayment.current={amount:value,requestId:pending.requestId};}
   }catch(e){setPaymentNotice(e instanceof Error?e.message:'Pending payment recovery unavailable.');return;}
   paymentInFlight.current=true;setBusy(true);setError('');setPaymentNotice('');
   try{
     const result=await businessRequest<{authorizationUrl:string}>(kind==='funding'?'/business-accounts/funding':'/business-accounts/billing/repay',{method:'POST',body:JSON.stringify({amount:value,...(kind==='repay'?{requestId:repayment.current?.requestId}:{})})});
     if(kind==='funding')window.location.assign(companyCheckoutUrl(result.authorizationUrl));else{if(!result||!('id' in result)||!repayment.current)throw new Error('Invoice repayment result is unconfirmed. Retry the same amount.');confirmPending(window.sessionStorage,repayKey,repayment.current.requestId);repayment.current=null;setAmount('');setPaymentNotice('Invoice repayment recorded. Review the refreshed company ledger.');await reload();}
   }catch(error){
     if(kind==='repay'&&error instanceof BusinessApiError&&error.code==='COMPANY_REPAYMENT_REJECTED'&&repayment.current){try{confirmPending(window.sessionStorage,repayKey,repayment.current.requestId);repayment.current=null;}catch{setPaymentNotice('Recovery storage is unavailable. Review the ledger before retrying.');return;}}
     setPaymentNotice(error instanceof Error?error.message:'Company payment result is unconfirmed. Review the ledger before retrying.');}
   finally{paymentInFlight.current=false;setBusy(false);}
 }
 async function loadStatement(){const requestedMonth=month,generation=++statementGeneration.current;setStatement(null);try{const result=await businessRequest<BillingStatement>(`/business-accounts/billing/statement?month=${encodeURIComponent(requestedMonth)}`);if(generation===statementGeneration.current&&result.month===requestedMonth)setStatement(result);}catch(e){if(generation===statementGeneration.current)setError(e instanceof Error?e.message:'Statement unavailable.');}}
 const exportReady=statement?.excludedInvalidEntries===0&&data?.reconciliation?.balanced===true;
 function download(){if(!statement||!exportReady)return;const cell=companyStatementCell;const rows=[['Company','Month','Trip','Cost centre','Payment','Fare GHS','Charged at'],...statement.lines.map((line:BillingStatement["lines"][number])=>[statement.company,statement.month,line.trip_id,line.cost_centre_id,line.funding_mode,Number(line.fare).toFixed(2),line.charged_at])];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`CRUUZ-company-travel-${statement.month}.csv`;a.click();URL.revokeObjectURL(url);}
 return <section className="space-y-5"><h2 className="text-2xl font-black">Company billing</h2>{paymentNotice&&<p role="status" className="text-sky-200">{paymentNotice}</p>}{fundingReference&&<div className="rounded-xl border border-amber-400/30 p-4"><p>Verify the existing company funding reference before starting another payment.</p><button disabled={busy} className={button} onClick={()=>void verifyFunding(fundingReference)}>Verify funding status</button></div>}{error&&<p role="alert" className="text-amber-200">{error}</p>}{data&&<><div className="grid gap-4 sm:grid-cols-3">{[['Prepaid available',Number(data.balance.prepaid)-Number(data.balance.prepaid_reserved)],['Invoice outstanding',Number(data.balance.credit_used)],['Approved credit available',Math.max(0,Number(data.balance.credit_limit)-Number(data.balance.credit_used)-Number(data.balance.credit_reserved))]].map(([title,value])=><div className="rounded-2xl border border-white/10 p-5" key={String(title)}><p className="text-sm text-slate-400">{title}</p><strong className="text-xl">GHS {Number(value).toFixed(2)}</strong></div>)}</div><p className="text-sm text-slate-400">Prepaid reserved: GHS {Number(data.balance.prepaid_reserved).toFixed(2)} · Invoice reserved: GHS {Number(data.balance.credit_reserved).toFixed(2)}. Only CRUUZ Finance can approve credit.</p></>}
 {canFund&&!repaymentReady&&<p role="status" className="text-amber-200">{repayRecovery?.key===repayKey?repayRecovery.error:'Checking pending repayment requests…'}</p>}
 {canFund&&<div className="flex flex-wrap items-end gap-3"><label>Amount GHS<input type="number" min="0.01" step="0.01" className={field} value={amount} onChange={e=>setAmount(e.target.value)}/></label><button disabled={busy||!repaymentReady||!!fundingReference||validCompanyAmount(amount)===null} className={button} onClick={()=>void pay('funding')}>Add company funds with Paystack</button><button disabled={busy||!repaymentReady||!!fundingReference||validCompanyAmount(amount)===null} className="rounded-xl border border-white/15 p-3" onClick={()=>void pay('repay')}>Pay invoices from company wallet</button></div>}
 {data&&<section aria-label="Company financial reconciliation" className="rounded-2xl border border-white/10 p-5 space-y-3">
 <h3 className="font-bold">Company subledger reconciliation</h3><p className="text-sm text-slate-400">This checks company balances against recorded movements and reservations. It does not certify external bank, payment-provider or general-ledger settlement.</p>
 {data.reconciliation?<>
 <p role="status" className={data.reconciliation.balanced===true?'text-emerald-300':'text-amber-200'}>{data.reconciliation.balanced===true?'Balances match the company ledger and open reservations.':'Discrepancy detected. Contact CRUUZ Finance before relying on these totals.'}</p>
 <div className="grid gap-3 sm:grid-cols-2">{([['Total funding',data.reconciliation.top_ups],['Prepaid journey charges',data.reconciliation.prepaid_fares],['Invoice journey charges',data.reconciliation.invoice_fares],['Invoice repayments',data.reconciliation.invoice_payments]] as const).map(([label,value])=><div key={label}><p className="text-sm text-slate-400">{label}</p><strong>GHS {Number(value).toFixed(2)}</strong></div>)}</div>
 <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th>Balance</th><th>Recorded (GHS)</th><th>Expected (GHS)</th></tr></thead><tbody>{([['Prepaid',data.balance.prepaid,data.reconciliation.expected_prepaid],['Outstanding invoices',data.balance.credit_used,data.reconciliation.expected_credit_used],['Prepaid reserved',data.balance.prepaid_reserved,data.reconciliation.expected_prepaid_reserved],['Invoice reserved',data.balance.credit_reserved,data.reconciliation.expected_credit_reserved]] as const).map(([label,actual,expected])=><tr key={label}><th className="py-2 font-normal">{label}</th><td>{Number(actual).toFixed(2)}</td><td>{Number(expected).toFixed(2)}</td></tr>)}</tbody></table></div>
 <p className="text-sm text-slate-400">Invalid fare entries: {data.reconciliation.invalid_fare_entries} · Settled bookings with missing or duplicate charges: {data.reconciliation.invalid_settled_bookings}. Includes all company ledger history; does not change any balance.</p>
 </>:<p className="text-amber-200">Reconciliation unavailable on this API version. The recent ledger is not proof of reconciliation.</p>}</section>}
 <div className="flex flex-wrap items-end gap-3"><label>Billing month<input type="month" className={field} value={month} onChange={e=>{statementGeneration.current++;setMonth(e.target.value);setStatement(null);}}/></label><button className={button} onClick={()=>void loadStatement()}>Load monthly statement</button>{statement&&<button disabled={!exportReady} className="text-sky-300 disabled:opacity-40" onClick={download}>Download CSV</button>}</div>{statement&&<div className="rounded-2xl border border-white/10 p-5"><h3 className="font-bold">{statement.company} · {statement.month}</h3><p>Validated posted travel: GHS {Number(statement.total).toFixed(2)} · {statement.lines.length} journeys</p>{!exportReady&&<p role="alert" className="text-amber-200">CSV export is unavailable until the statement and company subledger checks pass. {typeof statement.excludedInvalidEntries==='number'&&statement.excludedInvalidEntries>0?`Excluded inconsistent fare entries: ${statement.excludedInvalidEntries}. Contact CRUUZ Finance.`:'Refresh billing or contact CRUUZ Finance.'}</p>}<p className="text-sm text-slate-400">Includes settled prepaid and approved invoice journeys. Top-ups are funding, not travel charges.</p></div>}
 <h3 className="font-bold">Recent funding and charges</h3>{data?.ledger?.length?data.ledger.map((row:BillingData["ledger"] extends (infer T)[] | undefined ? T : never)=><div key={row.id} className="flex flex-wrap justify-between border-b border-white/10 py-3"><span>{row.kind} · {new Date(row.created_at).toLocaleString()}</span><span>GHS {Number(row.amount).toFixed(2)}</span></div>):<p className="text-slate-400">No company ledger entries.</p>}<p className="text-xs text-slate-500">Up to 500 recent entries. Monthly exports include validated posted journeys in the selected month when checks pass.</p></section>;
}
export function CompanyPoliciesWorkspace({context,costCentres,departments}:{context:BusinessContext;costCentres:BusinessCostCentre[];departments:BusinessDepartment[]}){
 const[rows,setRows]=useState<TravelPolicy[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[name,setName]=useState(''),[centre,setCentre]=useState(''),[department,setDepartment]=useState(''),[perTrip,setPerTrip]=useState(''),[daily,setDaily]=useState(''),[monthly,setMonthly]=useState(''),[types,setTypes]=useState<string[]>([]),[others,setOthers]=useState(true),[airport,setAirport]=useState(true);
 const canManage=['OWNER','ADMIN'].includes(context.membership.role)||context.membership.canManagePolicies;
 const reload=useCallback(async()=>{try{setRows(await businessRequest<TravelPolicy[]>('/business-accounts/policies'));}catch(e){setError(e instanceof Error?e.message:'Policies unavailable.');}},[]);useEffect(()=>{const timer=window.setTimeout(()=>{void reload();},0);return()=>window.clearTimeout(timer);},[reload]);
 async function save(body:unknown){setBusy(true);try{await businessRequest('/business-accounts/policies',{method:'POST',body:JSON.stringify(body)});await reload();setError('');}catch(e){setError(e instanceof Error?e.message:'Policy update failed.');}finally{setBusy(false);}}
 return <section className="space-y-5"><h2 className="text-2xl font-black">Ride policies</h2><p className="text-sm text-slate-400">All matching active policies apply at approval, alongside cost centre budgets.</p>{error&&<p role="alert" className="text-amber-200">{error}</p>}
 {canManage&&<form className="grid gap-4 rounded-2xl border border-white/10 p-5 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void save({name,costCentreId:centre,departmentId:department,maximumFarePerTrip:perTrip,maximumDailySpend:daily,maximumMonthlySpend:monthly,allowedRideTypes:types,allowBookForOthers:others,allowAirportTransfers:airport});}}><label>Name<input required className={field} value={name} onChange={e=>setName(e.target.value)}/></label><label>Department<select className={field} value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{departments.filter(d=>d.status==='ACTIVE').map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Cost centre<select className={field} value={centre} onChange={e=>setCentre(e.target.value)}><option value="">All cost centres</option>{costCentres.filter(c=>c.status==='ACTIVE').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 {[["Per-trip limit",perTrip,setPerTrip],["Daily spend limit",daily,setDaily],["Monthly spend limit",monthly,setMonthly]].map(([label,value,setter])=><label key={String(label)}>{String(label)}<input type="number" min="0" step="0.01" placeholder="No limit" className={field} value={String(value)} onChange={e=>(setter as (s:string)=>void)(e.target.value)}/></label>)}<div className="sm:col-span-2"><p>Allowed services (none selected allows all)</p>{['GO','COMFORT','XL','EXEC','AIRPORT','DELIVERY','ACCESS','HOURLY'].map(t=><label className="mr-4 inline-flex gap-2" key={t}><input type="checkbox" checked={types.includes(t)} onChange={()=>setTypes(current=>current.includes(t)?current.filter(v=>v!==t):[...current,t])}/>{t}</label>)}</div><label><input type="checkbox" checked={others} onChange={e=>setOthers(e.target.checked)}/> Book for others</label><label><input type="checkbox" checked={airport} onChange={e=>setAirport(e.target.checked)}/> Airport transfers</label><button disabled={busy} className={button}>Create policy</button></form>}
 {rows.map(row=><div className="space-y-2 rounded-2xl border border-white/10 p-5" key={row.id}><strong>{row.name} · {row.status}</strong><p className="text-sm text-slate-400">Per trip: {row.maximum_fare_per_trip??'No limit'} · Daily: {row.maximum_daily_spend??'No limit'} · Monthly: {row.maximum_monthly_spend??'No limit'} · Services: {row.allowed_ride_types.join(', ')||'All'}</p>{canManage&&<button className="text-sky-300" disabled={busy} onClick={()=>void save({id:row.id,status:row.status==='ACTIVE'?'INACTIVE':'ACTIVE'})}>{row.status==='ACTIVE'?'Deactivate':'Activate'}</button>}</div>)}</section>;
}



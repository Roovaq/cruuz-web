"use client";

import {useEffect, useRef, useState, type FormEvent} from "react";
import Link from "next/link";
import {advanceInvitation, tokenFromFragment, enrollInvitationAuthenticator, confirmInvitationAuthenticator, type InvitationStep} from "@/lib/business/invitation";
import {BUSINESS_API_ORIGIN} from "@/lib/business/origin";
import {clearBusinessSession} from "@/lib/business/api";

export default function BusinessInvitationPage() {
  const [token,setToken]=useState(""), [email,setEmail]=useState(""), [password,setPassword]=useState("");
  const [error,setError]=useState(""), [ready,setReady]=useState(false), [busy,setBusy]=useState(false), [accepted,setAccepted]=useState(false);
  const [step,setStep]=useState<Exclude<InvitationStep,{kind:"accepted"}>|null>(null);
  const [code,setCode]=useState(""), [recovery,setRecovery]=useState(false), [secret,setSecret]=useState("");
  const [recoveryCodes,setRecoveryCodes]=useState<string[]|null>(null);
  const loaded=useRef(false), inFlight=useRef(false);
  useEffect(()=>{
    if(loaded.current)return;
    loaded.current=true;
    queueMicrotask(()=>{
      try{setToken(tokenFromFragment(window.location.hash));}
      catch(failure){setError(failure instanceof Error?failure.message:"Invalid invitation link.");}
      finally{window.history.replaceState(window.history.state,"",window.location.pathname);setReady(true);}
    });
  },[]);

  function restart(){
    setStep(null);setPassword("");setCode("");setRecovery(false);setSecret("");setError("");
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(inFlight.current||accepted||recoveryCodes!==null)return;
    inFlight.current=true;setBusy(true);setError("");
    try{
      const apiUrl=BUSINESS_API_ORIGIN||"";
      if(step?.kind==="enrollment"){
        if(!secret){setSecret(await enrollInvitationAuthenticator(apiUrl,step.accessToken));return;}
        const codes=await confirmInvitationAuthenticator(apiUrl,step.accessToken,code);
        restart();setRecoveryCodes(codes);return;
      }
      if(step?.kind==="challenge"&&Date.now()>=step.expiresAt){restart();throw new Error("Authenticator challenge expired. Sign in again.");}
      const result=await advanceInvitation({apiUrl,token,credential:step?.kind==="challenge"?{kind:"challenge",challenge:step,code,recovery}:{kind:"password",email,password}});
      if(result.kind!=="accepted"){setStep(result);setCode("");return;}
      setAccepted(true);setToken("");restart();
      try{
        clearBusinessSession();
        window.sessionStorage.setItem("cruuz_business_access_token",result.accessToken);
      }catch{setError("Your membership was created, but this browser could not save the session. Sign in to CRUUZ Business to continue.");}
    }catch(failure){setError(failure instanceof Error?failure.message:"Invitation acceptance failed.");}
    finally{setPassword("");setBusy(false);inFlight.current=false;}
  }

  const field="mt-2 w-full rounded-xl border border-white/15 bg-white/5 p-3 text-white";
  return <main className="min-h-screen bg-slate-950 px-5 py-16 text-slate-200">
    <div className="mx-auto max-w-lg rounded-3xl border border-white/10 bg-white/[0.025] p-7">
      <Link href="/business" className="font-black text-violet-300">CRUUZ Business</Link>
      <h1 className="mt-6 text-3xl font-black text-white">{accepted?"Invitation accepted":"Join your company"}</h1>
      {accepted?<div className="mt-5 space-y-4">
        <p>Your company membership is active. Your administrator controls your role, department and cost centre.</p>
        <Link href={error?"/business/login":"/business/dashboard"} className="inline-flex rounded-xl bg-violet-600 px-5 py-3 font-bold text-white">{error?"Sign in":"Open Business dashboard"}</Link>
      </div>:<>
        <p className="mt-4 text-sm leading-6">Use the invited email and your existing CRUUZ account. The server verifies your identity and invitation before granting membership.</p>
        {recoveryCodes!==null?<div className="mt-6 space-y-4">
          <p>Authenticator enabled. Save these recovery codes privately before continuing. You must sign in again to accept the invitation.</p>
          {recoveryCodes.length?<ul className="grid grid-cols-2 gap-2 rounded-xl bg-white/5 p-4 font-mono">{recoveryCodes.map(value=><li key={value}>{value}</li>)}</ul>:<p>No recovery codes were returned. Contact support if needed.</p>}
          <button type="button" className="w-full rounded-xl bg-violet-600 p-3 font-bold" onClick={()=>setRecoveryCodes(null)}>Continue to sign in</button>
        </div>:!ready?<p className="mt-5">Loading invitation…</p>:token?<form onSubmit={submit} className="mt-6 space-y-5">
          {!step?<><label className="block">Invited email<input className={field} type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)} disabled={busy} required/></label>
          <label className="block">CRUUZ password<input className={field} type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} disabled={busy} required/></label>
          <p className="text-sm text-slate-400">If you do not have a CRUUZ account with that email, ask your company administrator for account setup help.</p></>:step.kind==="challenge"?<>
          <p>Verify your authenticator to continue.</p>
          <label className="block">{recovery?"Recovery code":"Authenticator code"}<input className={field} value={code} onChange={event=>setCode(event.target.value)} autoComplete="one-time-code" inputMode={recovery?"text":"numeric"} disabled={busy} required/></label>
          <button className="text-violet-300" type="button" disabled={busy} onClick={()=>{setRecovery(!recovery);setCode("");}}>{recovery?"Use authenticator":"Use recovery code"}</button>
          </>:<>
          <p>Your account requires authenticator enrollment before you can join.</p>
          {secret?<><p>Enter this secret in your authenticator app. Keep it private.</p><code className="block break-all rounded-xl bg-white/5 p-3 select-all">{secret}</code>
          <label className="block">Authenticator code<input className={field} value={code} onChange={event=>setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" disabled={busy} required/></label></>:null}
          </>}
          <button className="w-full rounded-xl bg-violet-600 p-3 font-bold text-white disabled:opacity-50" disabled={busy}>{busy?"Checking…":step?.kind==="enrollment"?(secret?"Confirm authenticator":"Set up authenticator"):step?.kind==="challenge"?"Verify and accept":"Sign in and accept invitation"}</button>
          {step?<button type="button" className="text-violet-300" disabled={busy} onClick={restart}>Start sign-in again</button>:null}
        </form>:null}
      </>}
      {error?<p role="alert" className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">{error}</p>:null}
      {!accepted?<p className="mt-6 text-sm"><Link href="/business/login" className="text-violet-300">Already joined? Sign in to Business</Link></p>:null}
    </div>
  </main>;
}


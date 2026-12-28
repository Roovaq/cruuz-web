"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUSINESS_API_ORIGIN as API_URL } from "@/lib/business/origin";
import { classifyBusinessLogin, businessMfaProof, type BusinessLoginResponse, type BusinessLoginStep } from "@/lib/business/login-security";
import { businessAuthRequest, type BusinessAuthPath } from "@/lib/business/auth-transport";
import { clearBusinessSession, getBusinessAccessToken } from "@/lib/business/api";


type BusinessContextResponse = {
  success?: boolean;
  message?: string;
  data?: {
    account?: {
      id: string;
      legalName: string;
      tradingName?: string | null;
      status: string;
      verificationStatus: string;
    };
    membership?: {
      id: string;
      businessAccountId: string;
      userId: string;
      role: string;
      status: string;
      canBookForOthers: boolean;
      canViewBilling: boolean;
      canManageMembers: boolean;
      canManagePolicies: boolean;
    };
  };
};

export default function BusinessLoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [securityStep, setSecurityStep] = useState<Extract<BusinessLoginStep, {kind:"challenge"|"enrollment"}> | null>(null);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [enrollmentSecret, setEnrollmentSecret] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const inFlight = useRef(false);
  const activeAttempt=useRef<AbortController|null>(null);
  const flowToken=useRef<string|null>(null);
  useEffect(()=>()=>{activeAttempt.current?.abort();activeAttempt.current=null;},[]);

  function restart() {
    setSecurityStep(null);
    setPassword("");
    setCode("");
    setEnrollmentSecret("");
    setRecoveryCodes([]);
    setUseRecovery(false);
    setError(null);
  }

  async function openBusiness(accessToken:string,signal:AbortSignal,assertCurrent:()=>void) {
    if (!API_URL) throw new Error("CRUUZ Business authentication is not configured.");
    const {ok,data}=await businessAuthRequest<BusinessContextResponse>("/business-accounts/me",{headers:{Authorization:`Bearer ${accessToken}`}},signal);
    assertCurrent();
    if(!ok||data?.success!==true||!data.data?.account?.id||!data.data.membership?.id||data.data.membership.businessAccountId!==data.data.account.id||data.data.membership.status!=="ACTIVE"){
      throw new Error(data?.message || "No active Business membership was confirmed.");
    }
    const storage = rememberMe ? window.localStorage : window.sessionStorage;
    clearBusinessSession();
    try {
      storage.setItem("cruuz_business_account", JSON.stringify(data.data.account));
      storage.setItem("cruuz_business_membership", JSON.stringify(data.data.membership));
      storage.setItem("cruuz_business_access_token", accessToken);
    } catch {
      clearBusinessSession();
      throw new Error("Business session could not be stored securely in this browser.");
    }
    restart();
    router.push("/business/dashboard");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    setError(null);
    if (!API_URL) return setError("CRUUZ Business authentication is not configured.");
    if (!securityStep && (!email.trim() || !password)) return setError("Enter your business email and password.");
    inFlight.current = true;
    setSubmitting(true);
    const attempt=new AbortController();activeAttempt.current=attempt;
    try {
      if(!securityStep){clearBusinessSession();flowToken.current=getBusinessAccessToken();}
      const assertCurrent=()=>{if(activeAttempt.current!==attempt||attempt.signal.aborted||getBusinessAccessToken()!==flowToken.current)throw new Error("Sign-in session changed. Start over.");};
      const request=async <T,>(path:BusinessAuthPath,options:RequestInit)=>{assertCurrent();const response=await businessAuthRequest<T>(path,options,attempt.signal);assertCurrent();return response;};
      if (securityStep?.kind === "enrollment") {
        if (!enrollmentSecret) {
          const {ok,data}=await request<{success?:boolean;secret?:string;message?:string}>("/auth/mfa/totp/enroll",{method:"POST",headers:{Authorization:`Bearer ${securityStep.accessToken}`}});
          if (!ok || data?.success !== true || !data.secret) throw new Error(data?.message || "Authenticator setup could not be started.");
          setEnrollmentSecret(data.secret);
          return;
        }
        if (!/^\d{6}$/.test(code.trim())) throw new Error("Enter the six-digit authenticator code.");
        const {ok,data}=await request<{success?:boolean;recoveryCodes?:string[];message?:string}>("/auth/mfa/totp/confirm",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${securityStep.accessToken}`},body:JSON.stringify({token:code.trim()})});
        if (!ok || data?.success !== true) throw new Error(data?.message || "Authenticator setup was not confirmed.");
        setSecurityStep(null); setEnrollmentSecret(""); setCode("");
        setRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
        if (!data.recoveryCodes?.length) setError("Authenticator enabled. Sign in again to continue; contact support if recovery codes were not received.");
        return;
      }

      const afterMfa = securityStep?.kind === "challenge";
      if (afterMfa && Date.now() >= securityStep.expiresAt) {
        restart();
        throw new Error("Authenticator challenge expired. Sign in again.");
      }
      const body = afterMfa
        ? businessMfaProof(securityStep.challengeToken, code, useRecovery)
        : {identifier: email.trim().toLowerCase(), password};
      const {ok,data}=await request<BusinessLoginResponse>(afterMfa?"/auth/mfa/verify-login":"/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if (!ok) throw new Error(data?.message || "Sign-in was not confirmed.");
      const step = classifyBusinessLogin(data, Date.now(), afterMfa);
      if (step.kind === "blocked") throw new Error(step.message);
      if (step.kind === "challenge" || step.kind === "enrollment") {
        setPassword(""); setCode(""); setSecurityStep(step);
        return;
      }
      await openBusiness(step.accessToken,attempt.signal,assertCurrent);
    } catch (failure) {
      if(activeAttempt.current===attempt&&!attempt.signal.aborted)setError(failure instanceof Error ? failure.message : "CRUUZ Business could not complete sign-in.");
    } finally {
      if(activeAttempt.current===attempt){activeAttempt.current=null;inFlight.current=false;setSubmitting(false);}
    }
  }

  return (
    <main className="min-h-screen bg-[#061326] text-white">

      <section className="relative min-h-screen">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(139,92,246,0.16),transparent_34%),radial-gradient(circle_at_82%_18%,rgba(14,165,233,0.10),transparent_30%)]" />

        <div className="relative mx-auto grid w-full max-w-[1320px] items-start gap-12 px-6 pb-16 pt-[126px] md:px-8 md:pt-[136px] lg:grid-cols-[1fr_480px] lg:px-12 lg:pb-20 lg:pt-[142px] xl:px-16">
          {/* LEFT CONTENT */}
          <div className="hidden lg:block">
            <p className="text-sm font-black uppercase tracking-[0.24em] text-violet-400">
              CRUUZ Business
            </p>

            <h1 className="mt-5 max-w-2xl text-6xl font-black leading-[0.96] tracking-[-0.04em]">
              Your company.

              <span className="mt-2 block bg-gradient-to-r from-sky-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
                Your transport.
              </span>

              <span className="mt-2 block">
                One place.
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
              Sign in to manage employees, authorised riders,
              on-demand journeys, airport transfers, cost centres,
              billing and company travel policies.
            </p>

            <div className="mt-9 grid max-w-xl grid-cols-2 gap-3">
              <BusinessPoint
                number="01"
                title="Employees"
                text="Manage authorised riders"
              />

              <BusinessPoint
                number="02"
                title="Company rides"
                text="Plan company journeys"
              />

              <BusinessPoint
                number="03"
                title="Cost control"
                text="Departments and cost centres"
              />

              <BusinessPoint
                number="04"
                title="Billing"
                text="Company travel records"
              />
            </div>
          </div>

          {/* LOGIN PANEL */}
          <div className="w-full">
            <div className="rounded-[28px] border border-[#29415f] bg-[#0a1b32]/95 p-7 shadow-2xl backdrop-blur-xl md:p-9">
              <Link
                href="/business"
                className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-bold text-slate-400 transition hover:bg-white/5 hover:text-white"
              >
                <span aria-hidden="true">←</span>
                Back to Business
              </Link>

              <div className="mt-7">
                <p className="text-xs font-black uppercase tracking-[0.22em] text-violet-400">
                  Business Portal
                </p>

                <h2 className="mt-3 text-3xl font-black tracking-tight">
                  Business Login
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-400">
                  Sign in with the authorised credentials connected
                  to your CRUUZ Business account.
                </p>
              </div>

              <form
                onSubmit={handleSubmit}
                className="mt-8 space-y-5"
              >
                {recoveryCodes.length > 0 ? (
                  <section className="space-y-3 rounded-xl border border-emerald-500/30 p-4">
                    <h2 className="font-bold">Save your recovery codes now</h2>
                    <p className="text-sm text-slate-300">Keep these privately. They are shown once. Sign in again with your authenticator after saving them.</p>
                    <ul className="grid grid-cols-2 gap-2 font-mono text-sm">{recoveryCodes.map(value=><li key={value}>{value}</li>)}</ul>
                    <button type="button" className="text-violet-300 font-bold" onClick={restart}>I saved my codes — sign in again</button>
                  </section>
                ) : securityStep ? (
                  <section className="space-y-4 rounded-xl border border-white/15 p-4">
                    <h2 className="font-bold">{securityStep.kind === "enrollment" ? "Set up your authenticator" : "Verify your identity"}</h2>
                    {securityStep.kind === "enrollment" && !enrollmentSecret ? (
                      <p className="text-sm text-slate-300">Your account requires an authenticator. Start setup to receive a private setup key.</p>
                    ) : <>
                      {securityStep.kind === "enrollment" && <><p className="text-sm text-slate-300">Add a time-based account in your authenticator using this setup key. Do not share it.</p><code className="block break-all rounded bg-slate-900 p-3">{enrollmentSecret}</code></>}
                      <label className="block">
                        <span className="mb-2 block">{useRecovery ? "Recovery code" : "Authenticator code"}</span>
                        <input required autoComplete="one-time-code" inputMode={useRecovery?"text":"numeric"} maxLength={useRecovery?11:6} value={code} onChange={event=>setCode(event.target.value)} disabled={submitting} className="w-full rounded-xl border border-[#29415f] bg-[#071629] p-3 text-white"/>
                      </label>
                      {securityStep.kind === "challenge" && <button type="button" disabled={submitting} className="text-violet-300" onClick={()=>{setUseRecovery(current=>!current);setCode("");setError(null);}}>{useRecovery?"Use authenticator instead":"Use recovery code"}</button>}
                    </>}
                    <button type="button" disabled={submitting} className="block text-slate-300 underline" onClick={restart}>Start over</button>
                  </section>
                ) : <>
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-slate-200">
                    Business email
                  </span>

                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) =>
                      setEmail(event.target.value)
                    }
                    placeholder="you@company.com"
                    disabled={submitting}
                    className="w-full rounded-xl border border-[#29415f] bg-[#071629] px-4 py-3.5 text-white outline-none transition placeholder:text-slate-600 focus:border-violet-400 focus:ring-2 focus:ring-violet-500/10 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </label>

                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-slate-200">
                    Password
                  </span>

                  <div className="relative">
                    <input
                      type={
                        showPassword
                          ? "text"
                          : "password"
                      }
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) =>
                        setPassword(event.target.value)
                      }
                      placeholder="Enter your password"
                      disabled={submitting}
                      className="w-full rounded-xl border border-[#29415f] bg-[#071629] px-4 py-3.5 pr-20 text-white outline-none transition placeholder:text-slate-600 focus:border-violet-400 focus:ring-2 focus:ring-violet-500/10 disabled:cursor-not-allowed disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowPassword(
                          (current) => !current
                        )
                      }
                      disabled={submitting}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-3 py-2 text-xs font-bold text-slate-400 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-between gap-4">
                  <label className="flex items-center gap-2 text-sm text-slate-400">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(event) =>
                        setRememberMe(
                          event.target.checked
                        )
                      }
                      disabled={submitting}
                      className="h-4 w-4 rounded border-slate-600 bg-[#071629]"
                    />

                    Remember me
                  </label>

                  <Link
                    href="/business/reset-password"
                    className="text-sm font-bold text-violet-300 transition hover:text-white"
                  >
                    Forgot password?
                  </Link>
                </div>

                </>}
                {error && (
                  <div className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm leading-6 text-amber-200">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || recoveryCodes.length > 0}
                  className="inline-flex min-h-[54px] w-full items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-6 font-extrabold text-white shadow-[0_14px_35px_rgba(139,92,246,0.25)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? "Signing in..."
                    : securityStep?.kind === "enrollment" ? (enrollmentSecret ? "Confirm authenticator" : "Start authenticator setup") : securityStep ? "Verify and sign in" : "Sign in to CRUUZ Business →"}
                </button>
              </form>

              <div className="mt-7 border-t border-white/10 pt-6 text-center">
                <p className="text-sm text-slate-400">
                  Your company does not have an account?
                </p>

                <Link
                  href="/business/register"
                  className="mt-3 inline-flex font-bold text-violet-300 transition hover:text-white"
                >
                  Register your business →
                </Link>
              </div>
            </div>

            <div className="mt-5 text-center">
              <Link
                href="/"
                className="text-sm font-semibold text-slate-500 transition hover:text-white"
              >
                ← Back to CRUUZ Home
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function BusinessPoint({
  number,
  title,
  text,
}: {
  number: string;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
      <div className="text-xs font-black text-violet-400">
        {number}
      </div>

      <div className="mt-2 font-extrabold text-white">
        {title}
      </div>

      <div className="mt-1 text-xs leading-5 text-slate-400">
        {text}
      </div>
    </div>
  );
}

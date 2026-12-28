"use client";

import { useRef, useState } from "react";

const statusNames: Record<string, string> = {
  REQUESTED: "Request received",
  UNDER_REVIEW: "Under review",
  WAITING_FOR_CUSTOMER: "Waiting for customer response",
  ON_HOLD: "On hold",
  PROCESSING: "Deletion in progress",
};

export default function DeletionStatus() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ status: string; updatedAt: string } | null>(null);

  const active = useRef(false);
  async function check() {
    if (active.current || !/^[A-Za-z0-9_-]{32}$/.test(code.trim())) return;
    active.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/data-deletion/status", {
        method: "POST", redirect: "error", cache: "no-store", credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true || !statusNames[data.status]) {
        setError(data.message || "Could not check the request status.");
        return;
      }
      setResult(data);
      setCode("");
    } catch {
      setError("Could not check status. Try again or contact support@cruuz.org.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return (
    <section id="request-status" className="scroll-mt-32 space-y-4 rounded-3xl border border-white/10 bg-white/[0.035] p-6 sm:p-8">
      <h2 className="text-2xl font-bold">Check your deletion request status</h2>
      <p>Enter the private status code you saved in CRUUZ Rider or Driver. Keep the code private.</p>
      <form className="flex flex-col items-start gap-3" onSubmit={(event) => { event.preventDefault(); void check(); }}>
        <label htmlFor="deletion-status-code" className="font-semibold">Private status code</label>
        <input id="deletion-status-code" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
          required maxLength={32} value={code} disabled={busy} onChange={(event) => setCode(event.target.value)}
          className="w-full max-w-md rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-white" />
        <button disabled={busy || !/^[A-Za-z0-9_-]{32}$/.test(code.trim())}
          className="rounded-xl bg-cyan-300 px-5 py-3 font-bold text-slate-950 disabled:opacity-50">
          {busy ? "Checking…" : "Check status"}
        </button>
      </form>
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      {result && <p role="status">{statusNames[result.status]} · Updated {new Date(result.updatedAt).toLocaleDateString()}</p>}
    </section>
  );
}

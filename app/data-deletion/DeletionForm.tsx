"use client";
import { useRef, useState, type FormEvent } from "react";

export default function DeletionForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [reference, setReference] = useState("");
  const id = useRef("");
  const active = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    active.current = true;
    setBusy(true); setError("");
    const fields = new FormData(event.currentTarget);
    try {
      id.current ||= crypto.randomUUID();
      setReference(id.current);
      const response = await fetch("/api/data-deletion", {
        method: "POST", redirect: "error", cache: "no-store", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Idempotency-Key": id.current },
        body: JSON.stringify({
          name: fields.get("name"), email: fields.get("email"), phone: fields.get("phone"),
          subject: "Account and Data Deletion", website: fields.get("website"),
          message: "Permanent account and associated data deletion requested. Account type: " + fields.get("role"),
        }),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true) throw new Error("Unconfirmed");
      setDone(true);
    } catch { setError("Submission could not be confirmed. Retry or contact support@cruuz.org, mentioning your request reference if available."); }
    finally { active.current = false; setBusy(false); }
  }
  const input = "mt-2 block w-full rounded-xl border border-white/20 bg-[#111831] p-3 text-white";
  if (done) return <div role="status" className="space-y-2"><h3 className="font-bold">Deletion request recorded — identity verification pending</h3><p>Reference: {reference}</p><p>Account deletion has not yet occurred. Support must verify ownership and confirm completion.</p></div>;
  return <form onSubmit={submit} onChange={() => { if (!active.current) { id.current = ""; setReference(""); setError(""); } }} className="space-y-4">
    <fieldset disabled={busy} className="space-y-4">
      <label className="block">Account type<select name="role" required className={input}><option value="Rider">Rider</option><option value="Driver">Driver</option><option value="Both">Both</option></select></label>
      <label className="block">Account holder name<input name="name" required maxLength={120} autoComplete="name" className={input}/></label>
      <label className="block">Contact email<input name="email" type="email" required maxLength={254} autoComplete="email" className={input}/></label>
      <label className="block">Registered phone (if applicable)<input name="phone" type="tel" maxLength={40} autoComplete="tel" className={input}/></label>
      <div hidden aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
      <label className="flex items-start gap-3"><input type="checkbox" required className="mt-1"/>I request permanent deletion of my selected CRUUZ account and associated personal data, subject to lawful retention.</label>
      {error && <p role="alert">{error} {reference && "Reference: " + reference}</p>}
      <button type="submit" className="rounded-xl bg-cyan-300 px-5 py-3 font-bold text-[#101936]">{busy ? "Submitting…" : "Submit deletion request"}</button>
    </fieldset>
  </form>;
}

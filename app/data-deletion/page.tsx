import type { Metadata } from "next";
import Link from "next/link";
import DeletionForm from "./DeletionForm";
import DeletionStatus from "./DeletionStatus";

export const metadata: Metadata = {
  title: "Account and Data Deletion | CRUUZ — Isolated test",
  robots: { index: false, follow: false },
  description: "Request deletion of your CRUUZ Rider or Driver account and associated personal data.",
};

export default function DataDeletionPage() {
  return (
    <main className="min-h-screen bg-[#101936] px-6 pb-16 pt-36 text-white">
      <div className="mx-auto max-w-4xl space-y-8">
        <div role="note" className="rounded-xl border border-amber-300 p-4 text-amber-100">Isolated staging test only. Do not enter real personal data or use this preview to request account deletion. Synthetic test name: Synthetic Gateway Acceptance; email: privacy-smoke@example.invalid; leave phone empty.</div>
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-cyan-300">CRUUZ Legal</p>
        <h1 className="text-4xl font-black sm:text-5xl">Account and Data Deletion</h1>
        <p className="text-lg text-white/75">CRUUZ Logistics Ltd — Rider and Driver accounts</p>
        <section className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.035] p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Request permanent account deletion</h2>
          <p>Riders and drivers can request deletion without signing in or reinstalling the app. To start in the app, open Privacy under Account in CRUUZ Rider or Account security in CRUUZ Driver.</p>
          <p>The form below demonstrates the unverified intake flow using the synthetic test details above. No real account deletion is performed.</p>
          <DeletionForm />
          <p>Support email is not enabled in this isolated preview.</p>
        </section>
        <DeletionStatus />
        <section className="space-y-4 rounded-3xl border border-white/10 p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Identity verification and processing</h2>
          <p>Support must verify account ownership before deletion. Additional verification may be necessary if you cannot access your registered contact. Never send passwords, OTPs, full payment card numbers or identity documents in your initial email.</p>
          <p>A production request is subject to identity verification and applicable retention requirements. This isolated preview does not accept real requests or execute account deletion.</p>
        </section>
        <section className="space-y-4 rounded-3xl border border-white/10 p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Information covered by deletion</h2>
          <p>Deletion requests cover account profiles, contact information, authentication records, preferences, and associated rider or driver personal data, including location, support and verification records where there is no lawful reason to retain them. Permanent deletion is distinct from suspension or signing out.</p>
          <h2 className="text-2xl font-bold">Information that may be retained</h2>
          <p>Some transaction, settlement, tax, accounting, safety, fraud prevention or dispute records may need to be retained for applicable legal obligations or other legitimate lawful purposes. The reason and period depend on the relevant requirement. Independent payment or communications providers may have separate retention obligations.</p>
          <p>For more information, see our <Link className="text-cyan-300 underline" href="/privacy">Privacy Policy</Link> and <Link className="text-cyan-300 underline" href="/terms">Terms of Service</Link>.</p>
        </section>
      </div>
    </main>
  );
}

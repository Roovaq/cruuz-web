import type { Metadata } from "next";
import Link from "next/link";
import DeletionForm from "./DeletionForm";
import DeletionStatus from "./DeletionStatus";

export const metadata: Metadata = {
  title: "Account and Data Deletion | CRUUZ",
  description: "Request deletion of your CRUUZ Rider or Driver account and associated personal data.",
};

export default function DataDeletionPage() {
  const request = "mailto:support@cruuz.org?subject=CRUUZ%20account%20and%20data%20deletion%20request&body=I%20request%20deletion%20of%20my%20CRUUZ%20account%20and%20associated%20personal%20data.%0AAccount%20type%20(Rider%20or%20Driver)%3A%0ARegistered%20contact%20(email%20or%20phone)%3A";
  return (
    <main className="min-h-screen bg-[#101936] px-4 pb-10 pt-24 sm:px-6 sm:pb-16 sm:pt-36 text-white">
      <div className="mx-auto max-w-4xl space-y-8">
        <p className="text-sm font-bold uppercase tracking-[0.25em] text-cyan-300">CRUUZ Legal</p>
        <h1 className="text-4xl font-black sm:text-5xl">Account and Data Deletion</h1>
        <p className="text-lg text-white/75">CRUUZ Logistics Ltd — Rider and Driver accounts</p>
        <section className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.035] p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Request permanent account deletion</h2>
          <p>Riders and drivers can request deletion without signing in or reinstalling the app. To start in the app, open Privacy under Account in CRUUZ Rider or Account security in CRUUZ Driver.</p>
          <p>Submit the form below to initiate a deletion request without the mobile app. Provide your registered contact information where possible. If you have lost access, provide a reachable email address for verification arrangements.</p>
          <DeletionForm />
          <a href={request} className="inline-block rounded-xl bg-cyan-300 px-5 py-3 font-bold text-[#101936]">Alternative: prepare deletion request email</a>
          <p>Alternatively, email <a className="text-cyan-300 underline" href="mailto:support@cruuz.org">support@cruuz.org</a> directly. If you have lost access to your registered contact, explain this to support.</p>
        </section>
        <DeletionStatus />
        <section className="space-y-4 rounded-3xl border border-white/10 p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Identity verification and processing</h2>
          <p>Support must verify account ownership before deletion. Additional verification may be necessary if you cannot access your registered contact. Never send passwords, OTPs, full payment card numbers or identity documents in your initial email.</p>
          <p>Requests are subject to identity verification, applicable legal deadlines, and assessment of any lawful retention requirements. Request a confirmation of receipt and completion from support. A request is not proof that deletion has occurred.</p>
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

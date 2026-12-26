import Image from "next/image";
import Link from "next/link";
import { assets } from "@/lib/assets";

export default function Download() {
  return (
    <section
      id="download"
      className="mx-auto max-w-7xl px-6 pb-16"
    >
      <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#16214a] via-[#2830a0] to-[#7c3aed] md:grid md:min-h-[560px] md:grid-cols-[0.85fr_1.15fr]">
        <div className="relative z-10 flex flex-col justify-center p-8 md:p-12">
          <p className="text-sm font-black uppercase tracking-[0.3em] text-violet-100">
            Coming Soon
          </p>

          <h2 className="mt-3 text-5xl font-black tracking-tight text-white">
            The CRUUZ App is Ready
          </h2>

          <p className="mt-5 max-w-md text-lg leading-8 text-white/80">
            You can already book rides on the website. The full mobile app for riders and drivers is complete and being prepared for the App Store and Google Play. Join the list and we’ll notify you the moment it’s available to download.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/contact?type=launch"
              className="rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 px-7 py-4 font-black text-white shadow-lg shadow-violet-950/30 transition hover:scale-[1.02]"
            >
              Join the Launch List
            </Link>

            <span className="cursor-not-allowed rounded-2xl border border-white/20 bg-black/20 px-7 py-4 font-black text-white/65">
              App Store · Coming Soon
            </span>

            <span className="cursor-not-allowed rounded-2xl border border-white/20 bg-black/20 px-7 py-4 font-black text-white/65">
              Google Play · Coming Soon
            </span>
          </div>
        </div>

        <div className="relative min-h-[560px]">
          <div className="absolute inset-10 rounded-full bg-violet-400/30 blur-3xl" />

          <div className="absolute bottom-0 right-8 h-[590px] w-[420px] rotate-[-5deg] lg:right-12">
            <Image
              src={assets.phones.appLarge}
              alt="CRUUZ App"
              fill
              priority
              className="object-contain drop-shadow-[0_35px_80px_rgba(0,0,0,0.55)]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
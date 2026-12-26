const benefits = [
  {
    title: "Smart Earnings",
    text: "Receive ride opportunities based on demand and availability, with tools designed to help you earn more.",
  },
  {
    title: "Secure Payments",
    text: "Track your trips, earnings, and wallet balance clearly and securely.",
  },
  {
    title: "Driver Support",
    text: "Get help with onboarding, documents, safety, and account issues whenever you need it.",
  },
];

export default function WhyDrive() {
  return (
    <section className="mx-auto max-w-7xl px-6 py-20">
      <p className="text-sm font-black uppercase tracking-[0.3em] text-violet-300">
        Why drive with CRUUZ
      </p>

      <h2 className="mt-3 text-4xl font-black">
        Built to support drivers, not just trips.
      </h2>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {benefits.map((item) => (
          <div
            key={item.title}
            className="rounded-[2rem] border border-white/10 bg-white/[0.06] p-7"
          >
            <h3 className="text-xl font-black">{item.title}</h3>
            <p className="mt-3 leading-7 text-white/60">{item.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
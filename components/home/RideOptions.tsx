"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { rides } from "@/lib/rides";
import RideCard from "./RideCard";

export default function RideOptions() {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  const scrollToIndex = useCallback((index: number) => {
    const slider = sliderRef.current;
    if (!slider) return;

    const card = slider.children.item(index) as HTMLElement | null;
    if (!card) return;

    slider.scrollTo({
      left: card.offsetLeft - slider.offsetLeft,
      behavior: reducedMotion ? "instant" : "smooth",
    });

    setActive(index);
  }, [reducedMotion]);

  function scrollSlider(direction: "left" | "right") {
    const nextIndex =
      direction === "left"
        ? active === 0
          ? rides.length - 1
          : active - 1
        : active === rides.length - 1
          ? 0
          : active + 1;

    scrollToIndex(nextIndex);
  }

  useEffect(() => {
    if (paused || reducedMotion) return;

    const timer = setInterval(() => {
      scrollToIndex((active + 1) % rides.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [active, paused, reducedMotion, scrollToIndex]);

  return (
    <section id="rides" className="px-4 py-8 sm:px-6 sm:py-14">
      <div className="mx-auto mb-8 flex max-w-7xl items-end justify-between gap-5">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.3em] text-violet-300">
            Ride Options
          </p>
          <h2 className="mt-3 text-4xl font-black">Choose your CRUUZ.</h2>
        </div>

        <div className="hidden gap-3 md:flex">
          <button
            onClick={() => scrollSlider("left")}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/10 hover:bg-white/15"
            aria-label="Previous ride"
          >
            <ChevronLeft size={20} />
          </button>

          <button
            onClick={() => scrollSlider("right")}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/10 hover:bg-white/15"
            aria-label="Next ride"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <p className="mx-auto mb-3 max-w-7xl text-sm text-white/65 md:hidden">Swipe to explore more ride options.</p>
      <div
        ref={sliderRef}
        onScroll={() => {
          const slider = sliderRef.current;
          if (!slider) return;
          const cards = Array.from(slider.children) as HTMLElement[];
          const left = slider.getBoundingClientRect().left;
          const nearest = cards.reduce((best, card, index) => Math.abs(card.getBoundingClientRect().left - left) < Math.abs(cards[best].getBoundingClientRect().left - left) ? index : best, 0);
          setActive(nearest);
        }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="relative mx-auto flex w-full min-w-0 max-w-7xl snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {rides.map((ride) => (
          <RideCard key={ride.name} {...ride} />
        ))}
      </div>

      <div className="mt-4 flex justify-center gap-2">
        {rides.map((ride, index) => (
          <button
            key={ride.name}
            onClick={() => scrollToIndex(index)}
            className={`h-2.5 rounded-full transition-all ${
              active === index ? "w-8 bg-violet-400" : "w-2.5 bg-white/25"
            }`}
            aria-label={`Go to ${ride.name}`}
          />
        ))}
      </div>
    </section>
  );
}
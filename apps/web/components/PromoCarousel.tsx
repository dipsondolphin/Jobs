"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, GraduationCap, Globe2, Building2 } from "lucide-react";

const SLIDES = [
  {
    eyebrow: "Students & graduates", title: "Your future begins here",
    body: "Build a verified career passport, discover graduate programmes and internships, and track your readiness.",
    cta: "Explore opportunities", href: "/students", icon: GraduationCap,
    gradient: "linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)",
  },
  {
    eyebrow: "Global remote jobs", title: "Work from anywhere",
    body: "Connect with employers hiring across borders, with transparent remote eligibility and time-zone overlap.",
    cta: "Discover remote jobs", href: "/jobs?remote=true", icon: Globe2,
    gradient: "linear-gradient(135deg, #312e81 0%, #7c3aed 100%)",
  },
  {
    eyebrow: "Enterprise recruitment", title: "Hire exceptional talent",
    body: "Manage requisitions, pipelines, interviews and offers in one information-dense workspace.",
    cta: "Explore employer solutions", href: "/employer", icon: Building2,
    gradient: "linear-gradient(135deg, #059669 0%, #0d9488 100%)",
  },
];

export function PromoCarousel() {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index]!;
  const Icon = slide.icon;
  return (
    <section aria-roledescription="carousel" aria-label="Platform highlights" className="overflow-hidden rounded-2xl text-white" style={{ background: slide.gradient }}>
      <div className="flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-80">{slide.eyebrow}</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight md:text-3xl">{slide.title}</h2>
          <p className="mt-2 text-sm opacity-90">{slide.body}</p>
          <Link href={slide.href} className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-white px-4 text-sm font-semibold" style={{ color: "#4c1d95" }}>
            {slide.cta}
          </Link>
        </div>
        <div className="flex items-center gap-4">
          <Icon size={72} strokeWidth={1.1} className="opacity-70" aria-hidden />
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setIndex((index - 1 + SLIDES.length) % SLIDES.length)} aria-label="Previous slide" className="rounded-md bg-white/15 p-2 hover:bg-white/25">
              <ChevronLeft size={16} />
            </button>
            <button type="button" onClick={() => setIndex((index + 1) % SLIDES.length)} aria-label="Next slide" className="rounded-md bg-white/15 p-2 hover:bg-white/25">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 px-6 pb-5" role="tablist" aria-label="Slides">
        {SLIDES.map((s, i) => (
          <button key={s.title} type="button" role="tab" aria-selected={i === index} aria-label={s.title}
            onClick={() => setIndex(i)} className="h-1.5 rounded-full transition-all"
            style={{ width: i === index ? 28 : 8, background: i === index ? "#fff" : "rgba(255,255,255,.45)" }} />
        ))}
      </div>
    </section>
  );
}

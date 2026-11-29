"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search, MapPin } from "lucide-react";

export function SearchBar({ initialQuery = "", initialLocation = "", large = false }: { initialQuery?: string; initialLocation?: string; large?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [city, setCity] = useState(initialLocation);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (city.trim()) params.set("city", city.trim());
    router.push("/jobs" + (params.size ? "?" + params.toString() : ""));
  }

  return (
    <form onSubmit={submit} role="search" aria-label="Search jobs"
      className="card flex flex-col gap-2 p-2 sm:flex-row sm:items-center"
      style={{ borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-md)" }}>
      <div className="flex flex-1 items-center gap-2 px-3">
        <Search size={18} style={{ color: "var(--text-muted)" }} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job title, keyword, or company"
          aria-label="Job title, keyword, or company" className="h-11 w-full bg-transparent text-sm outline-none" style={{ color: "var(--text-primary)" }} />
      </div>
      <div className="hidden h-8 w-px sm:block" style={{ background: "var(--border)" }} />
      <div className="flex flex-1 items-center gap-2 px-3">
        <MapPin size={18} style={{ color: "var(--text-muted)" }} aria-hidden />
        <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Location"
          aria-label="Location" className="h-11 w-full bg-transparent text-sm outline-none" style={{ color: "var(--text-primary)" }} />
      </div>
      <button type="submit" className={"btn btn-primary " + (large ? "btn-lg" : "")}>Search jobs</button>
    </form>
  );
}

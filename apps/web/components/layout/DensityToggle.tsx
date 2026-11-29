"use client";

import { useEffect, useState } from "react";

type Density = "compact" | "standard" | "comfortable";

export function DensityToggle() {
  const [density, setDensity] = useState<Density>("standard");

  useEffect(() => {
    const stored = (localStorage.getItem("dexxa-density") as Density | null) ?? "standard";
    setDensity(stored);
    document.documentElement.setAttribute("data-density", stored);
  }, []);

  function apply(next: Density) {
    setDensity(next);
    localStorage.setItem("dexxa-density", next);
    document.documentElement.setAttribute("data-density", next);
  }

  return (
    <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
      Density
      <select className="input h-8 w-auto py-0 text-xs" value={density} onChange={(event) => apply(event.target.value as Density)} aria-label="Interface density">
        <option value="compact">Compact</option>
        <option value="standard">Standard</option>
        <option value="comfortable">Comfortable</option>
      </select>
    </label>
  );
}

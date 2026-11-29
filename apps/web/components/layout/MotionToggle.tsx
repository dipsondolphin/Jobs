"use client";

import { useEffect, useState } from "react";

type Motion = "full" | "off";

export function MotionToggle() {
  const [motion, setMotion] = useState<Motion>("full");

  useEffect(() => {
    const stored = (localStorage.getItem("dexxa-motion") as Motion | null) ?? "full";
    setMotion(stored);
    document.documentElement.setAttribute("data-motion", stored);
  }, []);

  function apply(next: Motion) {
    setMotion(next);
    localStorage.setItem("dexxa-motion", next);
    document.documentElement.setAttribute("data-motion", next);
  }

  return (
    <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
      Motion
      <select className="input h-8 w-auto py-0 text-xs" value={motion} onChange={(event) => apply(event.target.value as Motion)} aria-label="Motion preference">
        <option value="full">Full</option>
        <option value="off">Reduced</option>
      </select>
    </label>
  );
}

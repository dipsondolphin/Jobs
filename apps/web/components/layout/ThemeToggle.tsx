"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark" | "system" | "contrast";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    const stored = (localStorage.getItem("dexxa-theme") as Theme | null) ?? "system";
    setTheme(stored);
  }, []);

  function apply(next: Theme) {
    setTheme(next);
    localStorage.setItem("dexxa-theme", next);
    const resolved = next === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : next;
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }

  const ORDER: Theme[] = ["light", "dark", "system", "contrast"];
  const next: Theme = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]!;
  const label = theme === "light" ? "Light" : theme === "dark" ? "Dark" : theme === "contrast" ? "High contrast" : "System";

  return (
    <button type="button" onClick={() => apply(next)} className="btn btn-ghost btn-sm" aria-label={"Theme: " + label + ". Switch theme"} title={"Theme: " + label}>
      {theme === "dark" || theme === "contrast" ? <Moon size={16} /> : <Sun size={16} />}
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

"use client";
import { useEffect, useState } from "react";

const WIDGETS: Array<[string, string]> = [["interviews", "Interviews"], ["assessments", "Assessments"], ["messages", "Messages"], ["saved", "Saved jobs"], ["salary", "Salary"], ["recommendations", "Recommendations"], ["invitations", "Invitations"], ["documents", "Documents"], ["activity", "Activity"], ["skills", "Skills gap"], ["subscription", "Plan"]];

export function DashboardCustomizer() {
  const [hidden, setHidden] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try { setHidden(JSON.parse(localStorage.getItem("dexxa-dashboard-hidden") ?? "[]")); } catch { setHidden([]); }
  }, []);

  useEffect(() => {
    for (const [key] of WIDGETS) document.querySelectorAll('[data-widget="' + key + '"]').forEach((element) => { (element as HTMLElement).style.display = hidden.includes(key) ? "none" : ""; });
  }, [hidden]);

  function toggle(key: string) {
    const next = hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key];
    setHidden(next); localStorage.setItem("dexxa-dashboard-hidden", JSON.stringify(next));
  }

  return (
    <div className="relative">
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(!open)}>Customise dashboard</button>
      {open ? (
        <div className="card absolute right-0 z-20 mt-2 w-56 p-3">
          {WIDGETS.map(([key, label]) => <label key={key} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={!hidden.includes(key)} onChange={() => toggle(key)} /> {label}</label>)}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface SavedSearch { id: string; name: string; query: any; alert_enabled: boolean; frequency: string; last_match_count: number | null; last_run_at: string | null }

function hrefFor(query: any): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined && value !== "" && key !== "cursor") params.set(key, String(value));
  }
  return "/jobs" + (params.size ? "?" + params.toString() : "");
}

export function SavedSearches({ initial }: { initial: SavedSearch[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(item: SavedSearch) {
    setBusy(item.id);
    const res = await fetch("/api/actions/search/saved/" + item.id, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dexxa-method": "PATCH" },
      body: JSON.stringify({ alertEnabled: !item.alert_enabled }),
    });
    if (res.ok) setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, alert_enabled: !entry.alert_enabled } : entry));
    setBusy(null);
  }

  async function remove(item: SavedSearch) {
    setBusy(item.id);
    const res = await fetch("/api/actions/search/saved/" + item.id, {
      method: "POST", headers: { "content-type": "application/json", "x-dexxa-method": "DELETE" }, body: "{}",
    });
    if (res.ok) setItems((current) => current.filter((entry) => entry.id !== item.id));
    setBusy(null);
  }

  async function run(item: SavedSearch) {
    setBusy(item.id);
    await fetch("/api/actions/search/saved/" + item.id + "/run", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    router.refresh();
    setBusy(null);
  }

  if (items.length === 0) {
    return <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No saved searches yet. Save one from the jobs page to get daily alerts.</p>;
  }

  return (
    <ul className="mt-2 divide-y" style={{ borderColor: "var(--border)" }}>
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="min-w-0">
            <Link href={hrefFor(item.query)} className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>{item.name}</Link>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {item.frequency} · {item.alert_enabled ? "alerts on" : "alerts off"}
              {item.last_match_count !== null ? " · " + item.last_match_count + " matches on last run" : ""}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === item.id} onClick={() => run(item)}>Run</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === item.id} onClick={() => toggle(item)}>{item.alert_enabled ? "Pause" : "Resume"}</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === item.id} onClick={() => remove(item)} aria-label={"Delete " + item.name}>Delete</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

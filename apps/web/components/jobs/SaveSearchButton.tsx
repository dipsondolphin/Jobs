"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Bookmark } from "lucide-react";

export function SaveSearchButton({ signedIn }: { signedIn: boolean }) {
  const params = useSearchParams();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");

  if (!signedIn) return null;

  async function save() {
    setState("saving");
    const query: Record<string, string> = {};
    params.forEach((value, key) => { if (key !== "cursor") query[key] = value; });
    const label = query.q ? query.q + (query.city ? " in " + query.city : "") : "All jobs" + (query.city ? " in " + query.city : "");
    const res = await fetch("/api/actions/search/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: label.slice(0, 80), query, frequency: "daily" }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setState("saved"); setMessage("Saved. Daily alerts enabled."); }
    else { setState("error"); setMessage(data.detail ?? "Could not save this search."); }
  }

  return (
    <div className="flex items-center gap-2">
      <button type="button" className="btn btn-secondary btn-sm" onClick={save} disabled={state === "saving" || state === "saved"}>
        <Bookmark size={14} /> {state === "saved" ? "Search saved" : state === "saving" ? "Saving…" : "Save this search"}
      </button>
      {message ? <span className="text-xs" role="status" style={{ color: state === "error" ? "var(--color-danger)" : "var(--color-success)" }}>{message}</span> : null}
    </div>
  );
}

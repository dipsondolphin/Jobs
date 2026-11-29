"use client";

import { useRouter, useSearchParams } from "next/navigation";

export function SortSelect({ value }: { value: string }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
      Sort by
      <select
        className="input h-9 w-auto py-0 text-xs"
        value={value}
        onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          next.set("sort", event.target.value);
          router.push("/jobs?" + next.toString());
        }}
        aria-label="Sort results"
      >
        <option value="relevance">Relevance</option>
        <option value="recent">Most recent</option>
        <option value="salary">Highest salary</option>
      </select>
    </label>
  );
}

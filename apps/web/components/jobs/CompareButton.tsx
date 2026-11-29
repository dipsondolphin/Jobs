"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const KEY = "dexxa-compare";

export function CompareButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    try { setIds(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { setIds([]); }
  }, []);

  function toggle() {
    let next: string[];
    if (ids.includes(jobId)) next = ids.filter((id) => id !== jobId);
    else next = [...ids, jobId].slice(-3);
    setIds(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    if (next.length >= 2) router.push("/jobs/compare");
  }

  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={toggle}>
      {ids.includes(jobId) ? "Remove from compare" : "Compare"}
    </button>
  );
}

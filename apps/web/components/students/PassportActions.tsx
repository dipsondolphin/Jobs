"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function PassportActions() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function graduate() {
    const res = await fetch("/api/student/graduate", { method: "POST" });
    setMessage(res.ok ? "You are now an alumnus." : "Could not update.");
    if (res.ok) router.refresh();
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <a className="btn btn-primary btn-sm" href="/api/student/passport/pdf">Download PDF</a>
      <button className="btn btn-secondary btn-sm" type="button" onClick={graduate}>I have graduated</button>
      {message ? <span className="text-xs" style={{ color: "var(--text-muted)" }}>{message}</span> : null}
    </div>
  );
}

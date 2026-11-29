"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try { setVisible(!localStorage.getItem("dexxa-cookie-consent")); } catch { /* ignore */ }
  }, []);

  function decide(choice: "accepted" | "rejected") {
    try { localStorage.setItem("dexxa-cookie-consent", choice); } catch { /* ignore */ }
    setVisible(false);
  }

  if (!visible) return null;
  return (
    <div role="region" aria-label="Cookie consent" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-lg border p-4 shadow-lg" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
        We use essential cookies to run Dexxa Jobs OS and optional analytics cookies only with your consent. Read our <Link href="/cookies" className="link">cookie policy</Link>.
      </p>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary btn-sm" onClick={() => decide("accepted")}>Accept analytics</button>
        <button className="btn btn-secondary btn-sm" onClick={() => decide("rejected")}>Essential only</button>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
export default function MagicLoginPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Signing you in…");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!token) { setMessage("Missing sign-in token."); return; }
    fetch("/api/passwordless/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (res) => { if (res.ok) { router.push("/dashboard"); } else { const data = await res.json().catch(() => ({})); setMessage(data.detail ?? "Sign-in link is invalid or expired."); } })
      .catch(() => setMessage("Could not verify the link."));
  }, [router]);
  return <div className="container-page max-w-md py-16"><p className="text-sm" style={{ color: "var(--text-secondary)" }}>{message}</p></div>;
}

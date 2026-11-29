"use client";
import { useEffect } from "react";
export function ProfileViewTracker({ orgId }: { orgId: string }) {
  useEffect(() => { fetch("/api/company-view", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId }) }).catch(() => undefined); }, [orgId]);
  return null;
}

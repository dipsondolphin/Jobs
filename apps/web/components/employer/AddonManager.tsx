"use client";
import { useEffect, useState } from "react";
export function AddonManager({ subscriptionId }: { subscriptionId: string }) {
  const [catalog, setCatalog] = useState<any[]>([]);
  const [active, setActive] = useState<any[]>([]);
  async function load() {
    const data = await fetch("/api/addons").then((res) => res.json()).catch(() => ({ addons: [] }));
    setCatalog(data.addons ?? []);
    if (subscriptionId) {
      const current = await fetch("/api/addons?subscriptionId=" + subscriptionId).then((res) => res.json()).catch(() => ({ addons: [] }));
      setActive(current.addons ?? []);
    }
  }
  useEffect(() => { void load(); }, [subscriptionId]);
  async function toggle(code: string, on: boolean) {
    if (on) await fetch("/api/subscription/addons", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscriptionId, addonCode: code }) });
    else await fetch("/api/subscription/addons?subscriptionId=" + subscriptionId + "&code=" + code, { method: "DELETE" });
    await load();
  }
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Add-ons</h2>
      {!subscriptionId ? <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Choose a plan to add extras.</p> : (
        <ul className="mt-2 space-y-2">{catalog.map((addon) => {
          const on = active.some((item) => item.addon_code === addon.code);
          return <li key={addon.code} className="flex items-center justify-between text-sm"><span style={{ color: "var(--text-secondary)" }}>{addon.name} · {addon.currency} {addon.amount}/{addon.interval}</span><input type="checkbox" checked={on} onChange={(event) => toggle(addon.code, event.target.checked)} aria-label={"Enable " + addon.name} /></li>;
        })}</ul>
      )}
    </section>
  );
}

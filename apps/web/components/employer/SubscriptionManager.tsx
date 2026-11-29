"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function SubscriptionManager({ subscription, plans }: { subscription: any; plans: any[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [interval, setInterval] = useState("month");
  const [grandfather, setGrandfather] = useState(false);
  async function act(action: string, planCode?: string) {
    const res = await fetch("/api/subscription", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, id: subscription?.id, planCode, interval, grandfather }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? "Subscription updated." : data.detail ?? "Could not update subscription.");
    if (res.ok) router.refresh();
  }
  return (
    <div className="mt-5">
      <section className="card p-5">
        <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Current plan</h2>
        {subscription ? (
          <div className="mt-2 text-sm" style={{ color: "var(--text-secondary)" }}>
            <p className="capitalize">{subscription.plan_code} · {subscription.status} · {subscription.seats} seats</p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{subscription.currency} {subscription.amount} / {subscription.interval}{subscription.trial_ends_at ? " · trial ends " + new Date(subscription.trial_ends_at).toLocaleDateString("en-GB") : ""}</p>
            <div className="mt-2 flex gap-2">
              {subscription.cancel_at_period_end ? <button className="btn btn-primary btn-sm" type="button" onClick={() => act("reactivate")}>Reactivate</button> : <button className="btn btn-secondary btn-sm" type="button" onClick={() => act("cancel")}>Cancel at period end</button>}
            </div>
          </div>
        ) : <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>No subscription yet — choose a plan below.</p>}
      </section>
      <label className="mt-3 flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}><input type="checkbox" checked={grandfather} onChange={(event) => setGrandfather(event.target.checked)} /> Keep my current price when switching plans (grandfathering)</label>
      <div className="mt-4 flex items-center gap-2"><span className="text-sm" style={{ color: "var(--text-secondary)" }}>Billing interval</span><select className="input w-32" value={interval} onChange={(event) => setInterval(event.target.value)} aria-label="Billing interval"><option value="month">Monthly</option><option value="year">Annual</option></select></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {(plans.length ? plans : ["starter", "growth", "enterprise"].map((code) => ({ code, amount: 0, currency: "NGN" }))).slice(0, 3).map((plan) => (
          <div key={plan.code} className="card p-4">
            <h3 className="text-sm font-semibold capitalize" style={{ color: "var(--text-primary)" }}>{plan.code}</h3>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{plan.currency} {plan.amount} / {plan.unit ?? "month"}</p>
            <button className="btn btn-primary btn-sm mt-3" type="button" onClick={() => act(subscription ? "change" : "subscribe", plan.code)}>{subscription ? "Switch" : "Choose"}</button>
          </div>
        ))}
      </div>
      {message ? <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>{message}</p> : null}
    </div>
  );
}

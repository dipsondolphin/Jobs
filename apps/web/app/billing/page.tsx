import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { PayButton } from "@/components/billing/PayButton";

export const metadata: Metadata = { title: "Billing" };
export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/billing");
  const [invoices, ledger] = await Promise.all([
    apiGetSafe<{ invoices: any[] }>("/billing/invoices", { invoices: [] }, { token: session.token }),
    apiGetSafe<{ entries: any[] }>("/billing/ledger", { entries: [] }, { token: session.token }),
  ]);
  const money = (amount: number, currency: string) => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);

  return (
    <div className="container-page py-8">
      <p className="eyebrow">Employer billing</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>Invoices and payments</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Sandbox checkout is used until live provider keys are configured.</p>

      <section className="card mt-6 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Invoices</h2></div>
        <table className="table-base">
          <thead><tr><th>Number</th><th>Amount</th><th>Status</th><th>Created</th><th /></tr></thead>
          <tbody>
            {invoices.invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td className="font-mono text-xs">{invoice.number ?? invoice.id.slice(-8)}</td>
                <td>{money(invoice.amount, invoice.currency)}</td>
                <td><span className={"badge " + (invoice.status === "paid" ? "badge-success" : invoice.status === "failed" ? "badge-danger" : "")}>{invoice.status}</span></td>
                <td>{new Date(invoice.created_at).toLocaleDateString("en-GB")}</td>
                <td className="text-right">
                  {invoice.status === "open" || invoice.status === "failed" ? <PayButton invoiceId={invoice.id} /> : <Link className="link text-xs" href={"/billing/receipt/" + invoice.id}>Receipt</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {invoices.invoices.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No invoices yet. Start a subscription from the pricing page.</p> : null}
      </section>

      <section className="card mt-4 overflow-hidden">
        <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}><h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Ledger</h2></div>
        <table className="table-base">
          <thead><tr><th>Type</th><th>Amount</th><th>Reference</th><th>When</th></tr></thead>
          <tbody>
            {ledger.entries.map((entry) => (
              <tr key={entry.id}>
                <td className="capitalize">{entry.entry_type.replace("_", " ")}</td>
                <td style={{ color: entry.amount < 0 ? "var(--color-danger)" : "var(--color-success)" }}>{money(entry.amount, entry.currency)}</td>
                <td className="font-mono text-[11px]">{String(entry.reference ?? "").slice(-10)}</td>
                <td>{new Date(entry.created_at).toLocaleString("en-GB")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {ledger.entries.length === 0 ? <p className="p-6 text-sm" style={{ color: "var(--text-muted)" }}>No ledger entries.</p> : null}
      </section>
    </div>
  );
}

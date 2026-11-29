import Link from "next/link";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login?next=/billing");
  const { id } = await params;
  const data = await apiGetSafe<{ receipt: any }>("/billing/invoices/" + id + "/receipt", { receipt: null }, { token: session.token });
  const receipt = data.receipt;
  if (!receipt) return <div className="container-page py-12">Receipt unavailable.</div>;
  return (
    <div className="container-page max-w-xl py-10">
      <div className="card p-8">
        <p className="eyebrow">Receipt</p>
        <h1 className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>{receipt.number}</h1>
        <dl className="mt-4 space-y-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          <div className="flex justify-between"><dt>Status</dt><dd>{receipt.status}</dd></div>
          <div className="flex justify-between"><dt>Amount</dt><dd>{new Intl.NumberFormat("en", { style: "currency", currency: receipt.currency, maximumFractionDigits: 0 }).format(receipt.amount)}</dd></div>
          <div className="flex justify-between"><dt>Provider</dt><dd>{receipt.provider ?? "—"}</dd></div>
          <div className="flex justify-between"><dt>Reference</dt><dd className="font-mono text-xs">{receipt.reference ?? "—"}</dd></div>
          <div className="flex justify-between"><dt>Paid</dt><dd>{receipt.paidAt ? new Date(receipt.paidAt).toLocaleString("en-GB") : "—"}</dd></div>
        </dl>
        <p className="mt-4 text-xs" style={{ color: "var(--text-muted)" }}>{receipt.taxNote}</p>
        <Link href="/billing" className="link mt-4 inline-block text-sm">Back to billing</Link>
      </div>
    </div>
  );
}

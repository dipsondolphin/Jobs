import { SandboxButton } from "./SandboxButton";

export const dynamic = "force-dynamic";

export default async function SandboxCheckout({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return (
    <div className="container-page max-w-lg py-16">
      <div className="card p-8 text-center">
        <p className="eyebrow">Sandbox checkout</p>
        <h1 className="mt-1 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>Simulated payment</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
          No live payment provider is configured. Completing this page sends a signed sandbox webhook, exercising the same settlement path as a real provider.
        </p>
        <p className="mt-2 font-mono text-xs" style={{ color: "var(--text-muted)" }}>{reference}</p>
        <div className="mt-5"><SandboxButton reference={reference} /></div>
      </div>
    </div>
  );
}

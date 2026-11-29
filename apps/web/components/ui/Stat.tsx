export function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "brand" | "success" | "warning" }) {
  const color = tone === "success" ? "var(--color-success)" : tone === "warning" ? "var(--color-warning)" : "var(--text-primary)";
  return (
    <div className="card p-5">
      <p className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight" style={{ color }}>{value}</p>
      {hint ? <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{hint}</p> : null}
    </div>
  );
}

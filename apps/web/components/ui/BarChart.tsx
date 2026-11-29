interface BarDatum { label: string; value: number }

export function BarChart({ title, data, unit = "" }: { title: string; data: BarDatum[]; unit?: string }) {
  const max = Math.max(1, ...data.map((item) => item.value));
  return (
    <figure className="card p-4">
      <figcaption className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{title}</figcaption>
      <div role="img" aria-label={title + ": " + data.map((item) => item.label + " " + item.value + unit).join(", ")} className="mt-3 space-y-2">
        {data.map((item) => (
          <div key={item.label} className="grid grid-cols-[7rem_1fr_auto] items-center gap-2 text-xs">
            <span style={{ color: "var(--text-secondary)" }}>{item.label}</span>
            <span className="h-2 rounded-full" style={{ width: Math.max(4, (item.value / max) * 100) + "%", background: "var(--brand-primary)" }} />
            <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>{item.value}{unit}</span>
          </div>
        ))}
      </div>
      <details className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
        <summary className="cursor-pointer">Show data as a table</summary>
        <table className="table-base mt-2">
          <caption className="sr-only">{title} data table</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Value</th></tr></thead>
          <tbody>{data.map((item) => <tr key={item.label}><td>{item.label}</td><td className="tabular-nums">{item.value}{unit}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

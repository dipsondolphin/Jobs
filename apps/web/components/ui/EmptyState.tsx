import type { ReactNode } from "react";

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: "var(--brand-light)", color: "var(--brand-primary)" }} aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </div>
      <h3 className="mt-2 text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h3>
      <p className="max-w-md text-sm" style={{ color: "var(--text-muted)" }}>{description}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

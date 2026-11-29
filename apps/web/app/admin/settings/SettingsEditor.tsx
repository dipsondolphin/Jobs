"use client";

import { useMemo, useState } from "react";

interface Definition {
  key: string; group: string; type: "boolean" | "integer" | "string" | "enum";
  default: unknown; description: string; values?: string[]; min?: number; max?: number;
}

export function SettingsEditor({ registry, initial }: { registry: Definition[]; initial: { values: Record<string, unknown>; versions: Record<string, number>; sources: Record<string, string> } }) {
  const [values, setValues] = useState<Record<string, unknown>>(initial.values);
  const [versions, setVersions] = useState<Record<string, number>>(initial.versions);
  const [sources, setSources] = useState<Record<string, string>>(initial.sources);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ key: string; ok: boolean; text: string } | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, Definition[]>();
    for (const definition of registry) {
      const list = map.get(definition.group) ?? [];
      list.push(definition);
      map.set(definition.group, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [registry]);

  async function save(definition: Definition) {
    setBusy(definition.key);
    setMessage(null);
    let value = values[definition.key];
    if (definition.type === "integer") value = Number(value);
    const res = await fetch("/api/actions/settings", {
      method: "POST",
      headers: { "content-type": "application/json", "x-dexxa-method": "PUT" },
      body: JSON.stringify({ key: definition.key, scope: "global", value }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setVersions((current) => ({ ...current, [definition.key]: data.version }));
      setSources((current) => ({ ...current, [definition.key]: "global" }));
      setMessage({ key: definition.key, ok: true, text: "Saved as version " + data.version });
    } else {
      setMessage({ key: definition.key, ok: false, text: data.detail ?? data.errors?.[0]?.message ?? "Could not save" });
    }
    setBusy(null);
  }

  return (
    <div className="space-y-6">
      {groups.map(([group, definitions]) => (
        <section key={group} className="card overflow-hidden">
          <div className="border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
            <h2 className="text-sm font-semibold capitalize" style={{ color: "var(--text-primary)" }}>{group.replace(/_/g, " ")}</h2>
          </div>
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {definitions.map((definition) => (
              <li key={definition.key} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0 max-w-xl">
                  <p className="font-mono text-xs" style={{ color: "var(--text-muted)" }}>{definition.key}</p>
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>{definition.description}</p>
                  <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                    version {versions[definition.key] ?? "default"} · source {sources[definition.key] ?? "default"} · type {definition.type}
                    {definition.min !== undefined || definition.max !== undefined ? " · range " + (definition.min ?? "-") + "…" + (definition.max ?? "-") : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {definition.type === "boolean" ? (
                    <label className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                      <input type="checkbox" checked={Boolean(values[definition.key])} onChange={(e) => setValues((current) => ({ ...current, [definition.key]: e.target.checked }))} />
                      {Boolean(values[definition.key]) ? "Enabled" : "Disabled"}
                    </label>
                  ) : definition.type === "enum" ? (
                    <select className="input h-9 w-48 text-xs" value={String(values[definition.key] ?? "")} onChange={(e) => setValues((current) => ({ ...current, [definition.key]: e.target.value }))} aria-label={definition.key}>
                      {(definition.values ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                  ) : (
                    <input
                      className="input h-9 w-56 text-xs"
                      type={definition.type === "integer" ? "number" : "text"}
                      min={definition.min}
                      max={definition.max}
                      value={String(values[definition.key] ?? "")}
                      onChange={(e) => setValues((current) => ({ ...current, [definition.key]: e.target.value }))}
                      aria-label={definition.key}
                    />
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy === definition.key} onClick={() => save(definition)}>
                    {busy === definition.key ? "Saving…" : "Save"}
                  </button>
                </div>
                {message && message.key === definition.key ? (
                  <p className="w-full text-xs" role="status" style={{ color: message.ok ? "var(--color-success)" : "var(--color-danger)" }}>{message.text}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

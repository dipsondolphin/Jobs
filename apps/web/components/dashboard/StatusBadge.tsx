import { titleCase } from "@/lib/format";

const TONES: Record<string, string> = {
  submitted: "badge", acknowledged: "badge", screening: "badge badge-brand", shortlisted: "badge badge-success",
  interview: "badge badge-brand", assessment: "badge badge-brand", offer: "badge badge-success", hired: "badge badge-success",
  rejected: "badge badge-danger", withdrawn: "badge", talent_pool: "badge badge-warning",
  draft: "badge", published: "badge badge-success", paused: "badge badge-warning", closed: "badge", expired: "badge",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={TONES[status] ?? "badge"}>{titleCase(status)}</span>;
}

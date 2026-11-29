export function formatSalary(min: number | null, max: number | null, currency: string | null, period: string | null): string | null {
  if (min == null && max == null) return null;
  if (!currency) return null;
  const fmt = (value: number) =>
    new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  const suffix = period === "year" ? "/yr" : period === "month" ? "/mo" : period === "hour" ? "/hr" : period ? "/" + period : "";
  if (min != null && max != null) return fmt(min) + " – " + fmt(max) + suffix;
  return fmt((min ?? max)!) + suffix;
}

export function timeAgo(input: string | Date | null | undefined): string {
  if (!input) return "recently";
  const date = typeof input === "string" ? new Date(input) : input;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "recently";
  const diff = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return minutes <= 1 ? "just now" : minutes + "m ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days < 30) return days + "d ago";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDate(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function titleCase(value: string): string {
  return value.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

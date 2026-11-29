import { optionalEnv } from "@dexxa/kernel";

export interface Subscriber {
  name: string;
  url: string;
  events: string[];
}

function matches(pattern: string, type: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return type.startsWith(pattern.slice(0, -1));
  return pattern === type;
}

export function loadSubscribers(): Subscriber[] {
  const raw = optionalEnv("BUS_SUBSCRIBERS");
  // Service discovery via environment so the same code works on a host and inside Docker DNS.
  const defaults: Subscriber[] = [
    { name: "search", url: optionalEnv("SEARCH_URL") ?? "http://127.0.0.1:4004", events: ["job.*", "employer.verified"] },
    { name: "notifications", url: optionalEnv("NOTIFICATIONS_URL") ?? "http://127.0.0.1:4009", events: ["*"] },
    { name: "career", url: optionalEnv("CAREER_URL") ?? "http://127.0.0.1:4008", events: ["application.*", "job.published"] },
    { name: "employers", url: optionalEnv("EMPLOYERS_URL") ?? "http://127.0.0.1:4002", events: ["user.registered", "job.*"] },
    { name: "billing", url: optionalEnv("BILLING_URL") ?? "http://127.0.0.1:4010", events: ["job.published", "subscription.*"] },
    { name: "referrals", url: optionalEnv("REFERRALS_URL") ?? "http://127.0.0.1:4012", events: ["user.registered", "offer.accepted"] },
    { name: "salaries", url: optionalEnv("SALARIES_URL") ?? "http://127.0.0.1:4013", events: ["job.published"] },
  ];
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Subscriber[];
    if (!Array.isArray(parsed)) return defaults;
    return parsed.filter((s) => s && typeof s.name === "string" && typeof s.url === "string" && Array.isArray(s.events));
  } catch {
    return defaults;
  }
}

export function subscribersFor(subs: Subscriber[], type: string): Subscriber[] {
  return subs.filter((s) => s.events.some((p) => matches(p, type)));
}

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

function toCsv(rows: any[]): string {
  if (!rows.length) return "";
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: any) => {
    const text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return [headers.join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\n");
}

export async function GET(_request: Request, { params }: { params: Promise<{ type: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { type } = await params;
  const configs: Record<string, { path: string; pick: (data: any) => any[]; filename: string }> = {
    ads: { path: "/admin/ads/analytics", pick: (data) => data.campaigns ?? [], filename: "ad-campaigns.csv" },
    funnel: { path: "/admin/analytics/funnel", pick: (data) => data.stages ?? [], filename: "platform-hiring-funnel.csv" },
    support: { path: "/admin/support/tickets?limit=200", pick: (data) => data.tickets ?? [], filename: "support-tickets.csv" },
    referrals: { path: "/referrals", pick: (data) => data.referrals ?? [], filename: "referrals.csv" },
    universities: { path: "/universities?limit=100", pick: (data) => data.institutions ?? [], filename: "universities.csv" },
  };
  const config = configs[type];
  if (!config) return NextResponse.json({ code: "unknown_export" }, { status: 404 });
  const res = await fetch(GATEWAY + "/api/v1" + config.path, { headers: { authorization: "Bearer " + session.token }, cache: "no-store" });
  if (!res.ok) return NextResponse.json({ code: "export_failed" }, { status: res.status });
  const data = await res.json().catch(() => ({}));
  const csv = toCsv(config.pick(data));
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="' + config.filename + '"', "cache-control": "no-store" } });
}

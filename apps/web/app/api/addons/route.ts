import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(request: Request) {
  const subscriptionId = new URL(request.url).searchParams.get("subscriptionId");
  if (subscriptionId) {
    const session = await getSession();
    if (!session) return NextResponse.json({ addons: [] }, { status: 401 });
    const res = await fetch(GATEWAY + "/api/v1/billing/subscriptions/" + subscriptionId + "/addons", { headers: { authorization: "Bearer " + session.token } });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  }
  const res = await fetch(GATEWAY + "/api/v1/billing/addons");
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

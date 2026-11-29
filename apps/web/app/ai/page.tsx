import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { apiGetSafe } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { AiAssistant } from "@/components/ai/AiAssistant";

export const metadata: Metadata = { title: "AI assistant", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AiPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/ai");
  const data = await apiGetSafe<{ prompts: any[] }>("/ai/prompts", { prompts: [] });
  return (
    <div className="container-page max-w-2xl py-8">
      <p className="eyebrow">AI</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>AI assistant</h1>
      <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>Drafts run through the configured provider; without a key they return mock output.</p>
      <AiAssistant prompts={data.prompts} />
    </div>
  );
}

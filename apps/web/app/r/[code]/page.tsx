import { redirect } from "next/navigation";

export default async function ReferralLanding({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect("/register?ref=" + encodeURIComponent(code.replace(/[^A-Za-z0-9]/g, "").slice(0, 24)));
}

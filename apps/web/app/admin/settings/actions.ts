"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

async function post(path: string, body: unknown) {
  const session = await getSession();
  if (!session) return;
  await fetch(GATEWAY + "/api/v1" + path, {
    method: "POST",
    headers: { authorization: "Bearer " + session.token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  revalidatePath("/admin/settings");
}

export async function decideApproval(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const approve = formData.get("approve") === "yes";
  if (id) await post("/settings/approvals/" + id + "/decide", { approve });
}

export async function runScheduledChanges() {
  await post("/settings/schedule/run", {});
}

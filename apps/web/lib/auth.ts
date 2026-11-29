import { cookies } from "next/headers";

export const ACCESS_COOKIE = "dexxa_at";
export const REFRESH_COOKIE = "dexxa_rt";

export interface SessionUser {
  id: string;
  email: string;
  kind: string;
  tenantId: string | null;
  organisationId: string | null;
  roles: string[];
  permissions: string[];
}

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export async function getSession(): Promise<{ token: string; user: SessionUser } | null> {
  const store = await cookies();
  const token = store.get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) return null;
  return {
    token,
    user: {
      id: String(payload.sub ?? ""),
      email: String(payload.email ?? ""),
      kind: String(payload.kind ?? "candidate"),
      tenantId: (payload.tenant_id as string | null) ?? null,
      organisationId: (payload.org_id as string | null) ?? null,
      roles: Array.isArray(payload.roles) ? payload.roles : [],
      permissions: Array.isArray(payload.perms) ? payload.perms : [],
    },
  };
}

export function isEmployer(user: SessionUser | null): boolean {
  return Boolean(user && (user.roles.includes("employer_owner") || user.roles.includes("employer_admin") || user.roles.includes("recruiter")));
}

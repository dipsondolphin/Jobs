const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiGet<T>(path: string, init?: { revalidate?: number; token?: string }): Promise<T> {
  const res = await fetch(GATEWAY + "/api/v1" + path, {
    headers: init?.token ? { authorization: "Bearer " + init.token } : {},
    next: { revalidate: init?.revalidate ?? 30 },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.code ?? "request_failed", body.detail ?? "Request failed");
  }
  return (await res.json()) as T;
}

export async function apiGetSafe<T>(path: string, fallback: T, init?: { revalidate?: number; token?: string }): Promise<T> {
  try {
    return await apiGet<T>(path, init);
  } catch {
    return fallback;
  }
}

export const GATEWAY_URL = GATEWAY;

export async function apiPost<T>(path: string, body: unknown, init?: { token?: string }): Promise<T> {
  const res = await fetch(GATEWAY + "/api/v1" + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(init?.token ? { authorization: "Bearer " + init.token } : {}) },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new ApiError(res.status, payload.code ?? "request_failed", payload.detail ?? "Request failed");
  }
  return (await res.json()) as T;
}

export async function apiPostSafe<T>(path: string, body: unknown, fallback: T, init?: { token?: string }): Promise<T> {
  try { return await apiPost<T>(path, body, init); } catch { return fallback; }
}

export const PUBLIC_API = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function publicPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(PUBLIC_API + "/api/v1" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail ?? "Request failed");
  return data as T;
}

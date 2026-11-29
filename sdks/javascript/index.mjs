export class DexxaJobsClient {
  constructor({ baseUrl = "http://127.0.0.1:4000", accessToken } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.accessToken = accessToken ?? null;
  }

  static async fromApiKey({ baseUrl, apiKey }) {
    const res = await fetch(baseUrl.replace(/\/$/, "") + "/api/v1/auth/api-key/token", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey }),
    });
    if (!res.ok) throw new Error("API key exchange failed: " + res.status);
    const data = await res.json();
    return new DexxaJobsClient({ baseUrl, accessToken: data.tokens.accessToken });
  }

  async request(method, pathName, { body, query } = {}) {
    const url = new URL(this.baseUrl + "/api/v1" + pathName);
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
    const res = await fetch(url, {
      method,
      headers: { ...(this.accessToken ? { authorization: "Bearer " + this.accessToken } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(data?.detail ?? "Request failed"), { status: res.status, data });
    return data;
  }

  searchJobs(query) { return this.request("GET", "/search/jobs", { query }); }
  job(id) { return this.request("GET", "/jobs/" + id); }
}

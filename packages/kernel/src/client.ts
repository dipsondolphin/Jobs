import { dependencyFailed } from "./errors.ts";
import { createLogger } from "./logger.ts";

const log = createLogger("kernel:client");

export interface ClientOptions {
  name: string;
  baseUrl: string;
  timeoutMs?: number;
  retries?: number;
}

interface BreakerState {
  failures: number;
  openedAt: number;
}

const breakers = new Map<string, BreakerState>();
const FAILURE_THRESHOLD = 5;
const OPEN_MS = 15_000;

export interface RequestOptions {
  token?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  idempotencyKey?: string;
  retries?: number;
}

export function createServiceClient(opts: ClientOptions) {
  const timeout = opts.timeoutMs ?? 5000;
  const retries = opts.retries ?? 2;

  function breaker(): BreakerState {
    let s = breakers.get(opts.name);
    if (!s) {
      s = { failures: 0, openedAt: 0 };
      breakers.set(opts.name, s);
    }
    return s;
  }

  function isOpen(): boolean {
    const s = breaker();
    if (s.failures < FAILURE_THRESHOLD) return false;
    if (Date.now() - s.openedAt > OPEN_MS) {
      s.failures = 0;
      return false;
    }
    return true;
  }

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    if (isOpen()) throw dependencyFailed(opts.name, `${opts.name} circuit breaker is open`);

    const url = new URL(path, opts.baseUrl);
    for (const [k, v] of Object.entries(options.query ?? {})) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }

    const maxAttempts = (options.retries ?? retries) + 1;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? timeout);
      try {
        const res = await fetch(url, {
          method,
          headers: {
            accept: "application/json",
            ...(body !== undefined ? { "content-type": "application/json" } : {}),
            ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
            ...(options.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {}),
            ...options.headers,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await res.text();
        const data = text ? JSON.parse(text) : null;
        if (!res.ok) {
          if (res.status >= 500 || res.status === 429) {
            throw Object.assign(new Error(`upstream ${res.status}`), { retryable: true });
          }
          const err = new Error(data?.detail ?? data?.title ?? `Upstream error ${res.status}`);
          throw Object.assign(err, { retryable: false, status: res.status, body: data });
        }
        const s = breaker();
        s.failures = 0;
        return data as T;
      } catch (err) {
        const retryable = (err as any)?.retryable === true || (err as any)?.name === "AbortError" || err instanceof TypeError;
        lastErr = err;
        if (!retryable || attempt === maxAttempts) break;
        await new Promise((r) => setTimeout(r, 120 * attempt));
      } finally {
        clearTimeout(timer);
      }
    }

    const s = breaker();
    s.failures += 1;
    if (s.failures === FAILURE_THRESHOLD) s.openedAt = Date.now();
    log.warn({ service: opts.name, path, err: (lastErr as Error)?.message }, "service call failed");
    if ((lastErr as any)?.status) {
      throw Object.assign(new Error((lastErr as any).message), { status: (lastErr as any).status, body: (lastErr as any).body });
    }
    throw dependencyFailed(opts.name);
  }

  return {
    get: <T>(path: string, options?: RequestOptions) => request<T>("GET", path, undefined, options),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("POST", path, body, options),
    patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("PATCH", path, body, options),
    put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("PUT", path, body, options),
    delete: <T>(path: string, options?: RequestOptions) => request<T>("DELETE", path, undefined, options),
    baseUrl: opts.baseUrl,
    name: opts.name,
  };
}

export type ServiceClient = ReturnType<typeof createServiceClient>;

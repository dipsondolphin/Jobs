import { createHmac, timingSafeEqual } from "node:crypto";
import { optionalEnv } from "@dexxa/kernel";

export type ProviderId = "paystack" | "flutterwave" | "stripe" | "paypal" | "mock";
export interface InitializeInput { amount: number; currency: string; reference: string; email?: string; callbackUrl?: string; description?: string; }
export interface InitializeResult { provider: ProviderId; reference: string; checkoutUrl: string; sandbox: boolean; }
export interface RefundResult { provider: ProviderId; reference: string; status: "processed" | "pending"; sandbox: boolean; }

const SANDBOX_BASE = "/billing/sandbox/";
const configuredBool: Record<ProviderId, () => boolean> = {
  paystack: () => Boolean(optionalEnv("PAYSTACK_SECRET_KEY")),
  flutterwave: () => Boolean(optionalEnv("FLUTTERWAVE_SECRET_KEY")),
  stripe: () => Boolean(optionalEnv("STRIPE_SECRET_KEY")),
  paypal: () => Boolean(optionalEnv("PAYPAL_CLIENT_ID") && optionalEnv("PAYPAL_CLIENT_SECRET")),
  mock: () => true,
};

export function isConfigured(provider: ProviderId): boolean { return configuredBool[provider](); }
function configured(provider: ProviderId): boolean { return isConfigured(provider); }

/** Routing: requested → currency preference → remaining configured providers → sandbox. */
export function providerOrder(currency: string, requested?: string): ProviderId[] {
  const preferred: ProviderId = currency === "NGN" ? "paystack" : ["GBP", "EUR", "USD"].includes(currency) ? "stripe" : "mock";
  const first = requested && requested !== "auto" ? (requested as ProviderId) : preferred;
  const ordered: ProviderId[] = [first];
  for (const provider of ["paystack", "flutterwave", "stripe", "paypal"] as ProviderId[]) {
    if (!ordered.includes(provider)) ordered.push(provider);
  }
  const usable = ordered.filter((provider) => configured(provider));
  return usable.length ? usable : ["mock"];
}

export function resolveProvider(currency: string, requested?: string): ProviderId {
  return providerOrder(currency, requested)[0]!;
}

function signature(raw: string, secret: string, algorithm: "sha256" | "sha512" = "sha256"): string {
  return createHmac(algorithm, secret).update(raw).digest("hex");
}
function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error("provider responded " + res.status + ": " + text.slice(0, 200));
  return JSON.parse(text) as any;
}

async function paypalToken(): Promise<string> {
  const id = optionalEnv("PAYPAL_CLIENT_ID")!;
  const secret = optionalEnv("PAYPAL_CLIENT_SECRET")!;
  const base = optionalEnv("PAYPAL_API_BASE") ?? "https://api-m.paypal.com";
  const res = await fetch(base + "/v1/oauth2/token", {
    method: "POST",
    headers: { authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"), "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error("paypal token failed");
  return (await res.json() as any).access_token;
}

/** Async because PayPal verifies webhooks through its API rather than a local signature. */
export async function verifyWebhook(provider: ProviderId, raw: string, headers: Record<string, unknown>): Promise<boolean> {
  const pick = (name: string) => (typeof headers[name] === "string" ? headers[name] as string : "");
  switch (provider) {
    case "paystack": {
      const secret = optionalEnv("PAYSTACK_SECRET_KEY");
      return Boolean(secret) && safeCompare(signature(raw, secret!, "sha512"), pick("x-paystack-signature"));
    }
    case "flutterwave": {
      const secret = optionalEnv("FLUTTERWAVE_WEBHOOK_HASH") ?? optionalEnv("FLUTTERWAVE_SECRET_KEY");
      return Boolean(secret) && safeCompare(secret!, pick("verif-hash"));
    }
    case "stripe": {
      const secret = optionalEnv("STRIPE_WEBHOOK_SECRET");
      if (!secret) return false;
      const parts = Object.fromEntries(pick("stripe-signature").split(",").map((part) => part.split("=") as [string, string]));
      if (!parts.t || !parts.v1) return false;
      return safeCompare(signature(parts.t + "." + raw, secret), parts.v1);
    }
    case "paypal": {
      if (!configured("paypal")) return false;
      try {
        const base = optionalEnv("PAYPAL_API_BASE") ?? "https://api-m.paypal.com";
        const token = await paypalToken();
        const event = JSON.parse(raw);
        const res = await fetch(base + "/v1/notifications/verify-webhook-signature", {
          method: "POST",
          headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: JSON.stringify({
            auth_algo: pick("paypal-auth-algo"), cert_url: pick("paypal-cert-url"),
            transmission_id: pick("paypal-transmission-id"), transmission_sig: pick("paypal-transmission-sig"),
            transmission_time: pick("paypal-transmission-time"), webhook_id: optionalEnv("PAYPAL_WEBHOOK_ID"),
            webhook_event: event,
          }),
        });
        if (!res.ok) return false;
        return (await res.json() as any).verification_status === "SUCCESS";
      } catch { return false; }
    }
    default: {
      const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
      return safeCompare(signature(raw, secret), pick("x-mock-signature"));
    }
  }
}

export function mockSignature(raw: string): string {
  return signature(raw, optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret");
}

export async function initializePayment(provider: ProviderId, input: InitializeInput): Promise<InitializeResult> {
  if (provider === "paystack" && configured("paystack")) {
    const data = await postJson("https://api.paystack.co/transaction/initialize", {
      email: input.email ?? "billing@dexxabyte.com", amount: input.amount * 100, currency: input.currency,
      reference: input.reference, callback_url: input.callbackUrl,
    }, { authorization: "Bearer " + optionalEnv("PAYSTACK_SECRET_KEY") });
    return { provider, reference: input.reference, checkoutUrl: data.data.authorization_url, sandbox: false };
  }
  if (provider === "flutterwave" && configured("flutterwave")) {
    const data = await postJson("https://api.flutterwave.com/v3/payments", {
      tx_ref: input.reference, amount: input.amount, currency: input.currency,
      redirect_url: input.callbackUrl ?? "https://jobs.dexxabyte.com/billing",
      customer: { email: input.email ?? "billing@dexxabyte.com" },
      customizations: { title: input.description ?? "Dexxa Jobs OS" },
    }, { authorization: "Bearer " + optionalEnv("FLUTTERWAVE_SECRET_KEY") });
    return { provider, reference: input.reference, checkoutUrl: data.data.link, sandbox: false };
  }
  if (provider === "stripe" && configured("stripe")) {
    const params = new URLSearchParams({
      "line_items[0][price_data][currency]": input.currency.toLowerCase(),
      "line_items[0][price_data][product_data][name]": input.description ?? "Dexxa Jobs OS",
      "line_items[0][price_data][unit_amount]": String(input.amount * 100),
      "line_items[0][quantity]": "1", mode: "payment",
      success_url: (input.callbackUrl ?? "https://jobs.dexxabyte.com") + "?status=success",
      cancel_url: (input.callbackUrl ?? "https://jobs.dexxabyte.com") + "?status=cancelled",
      client_reference_id: input.reference,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { authorization: "Bearer " + optionalEnv("STRIPE_SECRET_KEY"), "content-type": "application/x-www-form-urlencoded" }, body: params.toString(),
    });
    const data: any = await res.json();
    if (!res.ok) throw new Error("stripe error: " + (data.error?.message ?? res.status));
    return { provider, reference: input.reference, checkoutUrl: data.url, sandbox: false };
  }
  if (provider === "paypal" && configured("paypal")) {
    const base = optionalEnv("PAYPAL_API_BASE") ?? "https://api-m.paypal.com";
    const token = await paypalToken();
    const order = await postJson(base + "/v2/checkout/orders", {
      intent: "CAPTURE",
      purchase_units: [{ reference_id: input.reference, amount: { currency_code: input.currency, value: (input.amount / 100).toFixed(2) } }],
      application_context: { return_url: input.callbackUrl ?? "https://jobs.dexxabyte.com/billing", cancel_url: input.callbackUrl ?? "https://jobs.dexxabyte.com/billing" },
    }, { authorization: "Bearer " + token });
    const link = order.links?.find((entry: any) => entry.rel === "approve")?.href;
    if (!link) throw new Error("paypal approve link missing");
    return { provider, reference: input.reference, checkoutUrl: link, sandbox: false };
  }
  return { provider: "mock", reference: input.reference, checkoutUrl: SANDBOX_BASE + input.reference, sandbox: true };
}

/** Tries each configured provider in order; the sandbox is the final fallback. */
export async function initializeWithFailover(currency: string, requested: string | undefined, input: Omit<InitializeInput, "reference">): Promise<{ result: InitializeResult; attemptErrors: string[] }> {
  const errors: string[] = [];
  for (const provider of providerOrder(currency, requested)) {
    try {
      const result = await initializePayment(provider, { ...input, reference: input.reference ?? "" });
      return { result, attemptErrors: errors };
    } catch (error) {
      errors.push(provider + ": " + (error as Error).message);
    }
  }
  const result = await initializePayment("mock", input as InitializeInput);
  return { result, attemptErrors: errors };
}

export async function refundPayment(provider: ProviderId, reference: string, amount: number): Promise<RefundResult> {
  if (provider === "paystack" && configured("paystack")) {
    await postJson("https://api.paystack.co/refund", { transaction: reference, amount: amount * 100 }, { authorization: "Bearer " + optionalEnv("PAYSTACK_SECRET_KEY") });
    return { provider, reference, status: "processed", sandbox: false };
  }
  if (provider === "flutterwave" && configured("flutterwave")) {
    await postJson("https://api.flutterwave.com/v3/transactions/" + reference + "/refund", { amount }, { authorization: "Bearer " + optionalEnv("FLUTTERWAVE_SECRET_KEY") });
    return { provider, reference, status: "processed", sandbox: false };
  }
  if (provider === "stripe" && configured("stripe")) {
    const params = new URLSearchParams({ payment_intent: reference, amount: String(amount * 100) });
    const res = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST", headers: { authorization: "Bearer " + optionalEnv("STRIPE_SECRET_KEY"), "content-type": "application/x-www-form-urlencoded" }, body: params.toString(),
    });
    if (!res.ok) throw new Error("stripe refund failed");
    return { provider, reference, status: "processed", sandbox: false };
  }
  return { provider: "mock", reference: reference + "-rf", status: "processed", sandbox: true };
}

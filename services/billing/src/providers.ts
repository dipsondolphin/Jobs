import { createHmac, timingSafeEqual } from "node:crypto";
import { optionalEnv } from "@dexxa/kernel";

export type ProviderId = "paystack" | "flutterwave" | "stripe" | "paypal" | "mock";

export interface InitializeInput {
  amount: number;
  currency: string;
  reference: string;
  email?: string;
  callbackUrl?: string;
  description?: string;
}

export interface InitializeResult {
  provider: ProviderId;
  reference: string;
  checkoutUrl: string;
  sandbox: boolean;
}

export interface RefundResult {
  provider: ProviderId;
  reference: string;
  status: "processed" | "pending";
  sandbox: boolean;
}

const SANDBOX_BASE = "/billing/sandbox/";

function configured(provider: ProviderId): boolean {
  switch (provider) {
    case "paystack": return Boolean(optionalEnv("PAYSTACK_SECRET_KEY"));
    case "flutterwave": return Boolean(optionalEnv("FLUTTERWAVE_SECRET_KEY"));
    case "stripe": return Boolean(optionalEnv("STRIPE_SECRET_KEY"));
    case "paypal": return Boolean(optionalEnv("PAYPAL_CLIENT_SECRET"));
    default: return true;
  }
}

export function resolveProvider(currency: string, requested?: string): ProviderId {
  if (requested && requested !== "auto") {
    const candidate = requested as ProviderId;
    return configured(candidate) ? candidate : "mock";
  }
  const preferred: ProviderId = currency === "NGN" ? "paystack" : currency === "GBP" || currency === "EUR" || currency === "USD" ? "stripe" : "mock";
  return configured(preferred) ? preferred : "mock";
}

function signature(raw: string, secret: string, algorithm: "sha256" | "sha512" = "sha256"): string {
  return createHmac(algorithm, secret).update(raw).digest("hex");
}

function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Verifies a provider webhook against the raw request body. Never trusts parsed JSON. */
export function verifyWebhook(provider: ProviderId, raw: string, headers: Record<string, unknown>): boolean {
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
      const header = pick("stripe-signature");
      const parts = Object.fromEntries(header.split(",").map((part) => part.split("=") as [string, string]));
      if (!parts.t || !parts.v1) return false;
      return safeCompare(signature(parts.t + "." + raw, secret), parts.v1);
    }
    case "paypal": {
      // PayPal verifies webhooks through its API; until credentials exist we reject rather than fail open.
      return false;
    }
    default: {
      const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
      return safeCompare(signature(raw, secret), pick("x-mock-signature"));
    }
  }
}

export function mockSignature(raw: string): string {
  const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  return signature(raw, secret);
}

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error("provider responded " + res.status + ": " + text.slice(0, 200));
  return JSON.parse(text) as any;
}

export async function initializePayment(provider: ProviderId, input: InitializeInput): Promise<InitializeResult> {
  if (provider === "paystack" && configured("paystack")) {
    const data = await postJson("https://api.paystack.co/transaction/initialize", {
      email: input.email ?? "billing@dexxabyte.com",
      amount: input.amount * 100,
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
    }, { authorization: "Bearer " + optionalEnv("PAYSTACK_SECRET_KEY") });
    return { provider, reference: input.reference, checkoutUrl: data.data.authorization_url, sandbox: false };
  }
  if (provider === "stripe" && configured("stripe")) {
    const params = new URLSearchParams({
      "line_items[0][price_data][currency]": input.currency.toLowerCase(),
      "line_items[0][price_data][product_data][name]": input.description ?? "Dexxa Jobs OS",
      "line_items[0][price_data][unit_amount]": String(input.amount * 100),
      "line_items[0][quantity]": "1",
      mode: "payment",
      success_url: (input.callbackUrl ?? "https://jobs.dexxabyte.com") + "?status=success",
      cancel_url: (input.callbackUrl ?? "https://jobs.dexxabyte.com") + "?status=cancelled",
      client_reference_id: input.reference,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: "Bearer " + optionalEnv("STRIPE_SECRET_KEY"), "content-type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    const data: any = await res.json();
    if (!res.ok) throw new Error("stripe error: " + (data.error?.message ?? res.status));
    return { provider, reference: input.reference, checkoutUrl: data.url, sandbox: false };
  }
  // Sandbox: a local checkout page marks the intent paid through the verified webhook path.
  return { provider: "mock", reference: input.reference, checkoutUrl: SANDBOX_BASE + input.reference, sandbox: true };
}

export async function refundPayment(provider: ProviderId, reference: string, amount: number): Promise<RefundResult> {
  if (provider === "paystack" && configured("paystack")) {
    await postJson("https://api.paystack.co/refund", { transaction: reference, amount: amount * 100 }, { authorization: "Bearer " + optionalEnv("PAYSTACK_SECRET_KEY") });
    return { provider, reference, status: "processed", sandbox: false };
  }
  if (provider === "stripe" && configured("stripe")) {
    const params = new URLSearchParams({ payment_intent: reference, amount: String(amount * 100) });
    const res = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST",
      headers: { authorization: "Bearer " + optionalEnv("STRIPE_SECRET_KEY"), "content-type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    if (!res.ok) throw new Error("stripe refund failed");
    return { provider, reference, status: "processed", sandbox: false };
  }
  return { provider: "mock", reference: reference + "-rf", status: "processed", sandbox: true };
}

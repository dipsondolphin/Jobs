"use client";

import { useState } from "react";
import { publicPost } from "@/lib/publicApi";

interface Quote {
  currency: string;
  lineItems: Array<{ name: string; amount: number; quantity: number }>;
  subtotal: number; discount: number; tax: number; total: number; taxRate: number;
}

const PRODUCTS = [
  { code: "job_post", label: "Standard posting" },
  { code: "job_featured", label: "Featured posting" },
  { code: "job_sponsored", label: "Sponsored posting" },
];

export function PricingCalculator({ defaultCountry = "NG" }: { defaultCountry?: string }) {
  const [country, setCountry] = useState(defaultCountry);
  const [code, setCode] = useState("job_post");
  const [quantity, setQuantity] = useState(5);
  const [promo, setPromo] = useState("LAUNCH10");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function calculate() {
    setLoading(true);
    setError("");
    try {
      const result = await publicPost<{ quote: Quote }>("/billing/quote", { country, code, quantity, promoCode: promo || undefined });
      setQuote(result.quote);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not calculate a price");
    } finally {
      setLoading(false);
    }
  }

  const money = (value: number) => new Intl.NumberFormat("en", { style: "currency", currency: quote?.currency ?? "NGN", maximumFractionDigits: 0 }).format(value);

  return (
    <div className="card p-6">
      <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>Price a campaign</h2>
      <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Illustrative configuration computed from versioned country pricing rules, not final commercial pricing.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="pricing-country">Employer market</label>
          <select id="pricing-country" className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="NG">Nigeria</option><option value="GB">United Kingdom</option><option value="US">United States</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="pricing-product">Promotion type</label>
          <select id="pricing-product" className="input" value={code} onChange={(e) => setCode(e.target.value)}>
            {PRODUCTS.map((product) => <option key={product.code} value={product.code}>{product.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="pricing-quantity">Number of vacancies</label>
          <input id="pricing-quantity" type="number" min={1} max={100} className="input" value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))} />
        </div>
        <div>
          <label className="label" htmlFor="pricing-promo">Promotional code</label>
          <input id="pricing-promo" className="input" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} placeholder="LAUNCH10" />
        </div>
      </div>

      <button type="button" className="btn btn-primary mt-4 w-full" onClick={calculate} disabled={loading}>
        {loading ? "Calculating…" : "Calculate price"}
      </button>
      {error ? <p role="alert" className="mt-2 text-xs" style={{ color: "var(--color-danger)" }}>{error}</p> : null}

      {quote ? (
        <dl className="mt-5 space-y-2 border-t pt-4 text-sm" style={{ borderColor: "var(--border)" }}>
          <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Subtotal</dt><dd style={{ color: "var(--text-secondary)" }}>{money(quote.subtotal)}</dd></div>
          <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Discount</dt><dd style={{ color: "var(--color-success)" }}>−{money(quote.discount)}</dd></div>
          <div className="flex justify-between"><dt style={{ color: "var(--text-muted)" }}>Tax ({(quote.taxRate * 100).toFixed(1)}%)</dt><dd style={{ color: "var(--text-secondary)" }}>{money(quote.tax)}</dd></div>
          <div className="flex items-baseline justify-between border-t pt-2" style={{ borderColor: "var(--border)" }}>
            <dt className="font-semibold" style={{ color: "var(--text-primary)" }}>Total before tax adjustment</dt>
            <dd className="text-2xl font-semibold" style={{ color: "var(--brand-primary)" }}>{money(quote.total)}</dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}

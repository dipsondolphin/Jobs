export const COUNTRIES = {
  NG: { name: "Nigeria", currency: "NGN", locale: "en-NG", dial: "+234", postal: /^\d{6}$/ },
  GH: { name: "Ghana", currency: "GHS", locale: "en-GH", dial: "+233", postal: /^[A-Z0-9]{5,8}$/i },
  KE: { name: "Kenya", currency: "KES", locale: "en-KE", dial: "+254", postal: /^\d{5}$/ },
  ZA: { name: "South Africa", currency: "ZAR", locale: "en-ZA", dial: "+27", postal: /^\d{4}$/ },
  GB: { name: "United Kingdom", currency: "GBP", locale: "en-GB", dial: "+44", postal: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i },
  US: { name: "United States", currency: "USD", locale: "en-US", dial: "+1", postal: /^\d{5}(-\d{4})?$/ },
} as const;

export type CountryCode = keyof typeof COUNTRIES;

export function currencyFor(country: string): string {
  return COUNTRIES[country.toUpperCase() as CountryCode]?.currency ?? "USD";
}

export function localeFor(country: string): string {
  return COUNTRIES[country.toUpperCase() as CountryCode]?.locale ?? "en-GB";
}

export function formatMoney(amount: number, currency: string, country = "GB"): string {
  return new Intl.NumberFormat(localeFor(country), { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

export function formatDate(value: string | Date, country = "GB"): string {
  return new Intl.DateTimeFormat(localeFor(country), { dateStyle: "medium" }).format(new Date(value));
}

export function normalisePhone(input: string, country: string): string | null {
  const meta = COUNTRIES[country.toUpperCase() as CountryCode];
  if (!meta) return null;
  const digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith(meta.dial)) return digits;
  if (digits.startsWith("0")) return meta.dial + digits.slice(1);
  if (digits.startsWith("+")) return digits;
  return meta.dial + digits;
}

export function isValidPostalCode(input: string, country: string): boolean {
  const meta = COUNTRIES[country.toUpperCase() as CountryCode];
  return meta ? meta.postal.test(input.trim()) : false;
}

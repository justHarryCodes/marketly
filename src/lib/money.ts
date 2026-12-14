export const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY || "USD";

export function money(cents: number, currency = CURRENCY) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(cents / 100);
}

export function toCents(input: string | number): number {
  const n = typeof input === "number" ? input : Number(input.replace(/,/g, "").trim());
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

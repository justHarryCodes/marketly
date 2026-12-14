// Other currencies are for viewing prices only. Orders are always charged in the store currency.
// No framework imports, so it can be tested.
import { CURRENCY, money } from "./money";

export type Currency = { code: string; rate: number }; // rate = units of this currency per 1 unit of the store's

export const BASE: Currency = { code: CURRENCY, rate: 1 };
export const CURRENCY_COOKIE = "mk_cur";

/** "NGN=1550" lines, as typed by an admin. Anything that is not a code and a positive number is dropped. */
export function parseRates(input: string | undefined): Currency[] {
  const found = new Map<string, number>();
  for (const part of (input ?? "").split(/[\n,;]+/)) {
    const match = /^\s*([A-Za-z]{3})\s*[=:]\s*(\d+(?:\.\d+)?)\s*$/.exec(part);
    if (!match) continue;
    const code = match[1].toUpperCase();
    const rate = Number(match[2]);
    if (code !== CURRENCY && rate > 0 && rate < 1_000_000) found.set(code, rate);
  }
  return [...found].slice(0, 12).map(([code, rate]) => ({ code, rate }));
}

export const formatIn = (cents: number, currency: Currency) => money(Math.round(cents * currency.rate), currency.code);

/** A tidy "under X" amount in the shopper's currency, e.g. 25 in the store's becomes 39,000 rather than 38,750. */
export function tidyAmount(amount: number, rate: number) {
  const value = amount * rate;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / step) * step;
}

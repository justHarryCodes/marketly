import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { BASE, CURRENCY_COOKIE, formatIn, type Currency } from "./currency";
import { getSettings } from "./settings";

/** The currency this visitor chose to see prices in. Unknown values fall back to the store currency. */
export const shopCurrency = cache(async (): Promise<Currency> => {
  const { currencies } = await getSettings();
  const code = (await cookies()).get(CURRENCY_COOKIE)?.value;
  return currencies.find((c) => c.code === code) ?? BASE;
});

/** `const money = await shopMoney()` then `money(cents)`, with cents in the store currency. */
export const shopMoney = cache(async () => {
  const currency = await shopCurrency();
  return (cents: number) => formatIn(cents, currency);
});

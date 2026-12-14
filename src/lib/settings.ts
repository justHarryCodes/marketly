import "server-only";
import { cache } from "react";
import { db } from "../db";
import { settings } from "../db/schema";
import { cached } from "./cache";
import { BASE, parseRates } from "./currency";

export const SETTING_DEFAULTS = {
  store_name: "Marketly",
  tagline: "Everything you need, from sellers you can trust",
  support_email: "support@example.com",
  shipping_fee_cents: "999",
  free_shipping_cents: "10000",
  commission_bps: "1000",
  product_approval: "true",
  lead_popup: "true",
  lead_percent: "5",
  lead_min_spend_cents: "2000",
  lead_voucher_days: "7",
  affiliate_bps: "500",
  affiliate_min_payout_cents: "2000",
  legal_company: "",
  legal_address: "",
  legal_country: "",
  // Starting guesses only; an admin should keep these current in Store settings.
  currency_rates: BASE.code === "USD" ? "NGN=1550,GHS=12,KES=129,ZAR=18,GBP=0.79,EUR=0.92" : "",
};
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export const getSettings = cache(async () => {
  const rows = await cached("settings", 300, () => db.select().from(settings));
  const map = { ...SETTING_DEFAULTS };
  for (const r of rows) if (r.key in map) map[r.key as SettingKey] = r.value;
  return {
    storeName: map.store_name,
    tagline: map.tagline,
    supportEmail: map.support_email,
    shippingFeeCents: Number(map.shipping_fee_cents),
    freeShippingCents: Number(map.free_shipping_cents),
    commissionBps: Number(map.commission_bps),
    productApproval: map.product_approval === "true",
    leadPopup: map.lead_popup === "true",
    leadPercent: Number(map.lead_percent),
    leadMinSpendCents: Number(map.lead_min_spend_cents),
    leadVoucherDays: Number(map.lead_voucher_days),
    affiliateBps: Number(map.affiliate_bps),
    affiliateMinPayoutCents: Number(map.affiliate_min_payout_cents),
    legalCompany: map.legal_company || map.store_name,
    legalAddress: map.legal_address,
    legalCountry: map.legal_country,
    currencies: parseRates(map.currency_rates),
  };
});

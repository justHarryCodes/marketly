import "server-only";
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "../db";
import { ads, products, vendors } from "../db/schema";
import type { AdSlot } from "./ad-slots";
import { cardFields, type ProductCardData } from "./catalog";

/** Ads that are switched on and inside their dates, highest priority first, equal priorities rotating. */
const liveAds = cache(async () => {
  const now = new Date();
  return db.select().from(ads)
    .where(and(eq(ads.active, true), or(isNull(ads.startsAt), lte(ads.startsAt, now)), or(isNull(ads.endsAt), gte(ads.endsAt, now))))
    .orderBy(desc(ads.priority), sql`random()`);
});

function countViews(ids: string[]) {
  if (!ids.length) return;
  // Best effort: a failed count must never break a page.
  db.update(ads).set({ impressions: sql`${ads.impressions} + 1` }).where(inArray(ads.id, ids)).execute().catch(() => {});
}

export async function bannerAds(slot: AdSlot, limit = 1) {
  const list = (await liveAds()).filter((a) => a.slot === slot).slice(0, limit);
  countViews(list.map((a) => a.id));
  return list;
}

export type PromotedProduct = ProductCardData & { adId: string };

/** Promoted products for a slot. Hidden, sold-out or suspended-seller products never show. */
export async function promotedProducts(slot: AdSlot, limit = 12): Promise<PromotedProduct[]> {
  const list = (await liveAds()).filter((a) => a.slot === slot && a.productId);
  if (!list.length) return [];
  const rows = await db.select(cardFields).from(products).innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(inArray(products.id, list.map((a) => a.productId!)), eq(products.status, "active"), eq(vendors.status, "active"), sql`${products.stock} > 0`));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const shown = list.flatMap((a) => {
    const product = byId.get(a.productId!);
    if (!product) return [];
    byId.delete(a.productId!); // one card per product
    return [{ ...product, adId: a.id }];
  }).slice(0, limit);
  countViews(shown.map((s) => s.adId));
  return shown;
}

import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "../db";
import { productVariants, products, vendors } from "../db/schema";
import { randomToken } from "./crypto";
import { compareNow, dealEndsAt, dealLabel, priceNow } from "./deal-sql";
import { kv } from "./redis";
import { cookieOptions } from "./session";
import { lineKey, parseLineKey } from "./variants";

// Carts live in Redis so guests can shop without an account.
const COOKIE = "mk_cart";
const TTL = 30 * 86_400;
export const MAX_QTY = 20;
type Cart = Record<string, number>;

export async function readCart(): Promise<Cart> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return {};
  const raw = await kv().get(`cart:${id}`);
  return raw ? (JSON.parse(raw) as Cart) : {};
}

/** Only callable from Server Actions (it may set a cookie). */
export async function writeCart(cart: Cart) {
  const jar = await cookies();
  let id = jar.get(COOKIE)?.value;
  if (!id || !/^[\w-]{20,40}$/.test(id)) id = randomToken(24);
  jar.set(COOKIE, id, cookieOptions(TTL));
  await kv().set(`cart:${id}`, JSON.stringify(cart), TTL);
}

export const cartCount = async () => Object.values(await readCart()).reduce((a, b) => a + b, 0);

export const cartDetails = cache(async () => {
  const cart = await readCart();
  const entries = Object.entries(cart).map(([key, quantity]) => ({ key, quantity, ...parseLineKey(key) }));
  if (entries.length === 0) return [];
  const ids = [...new Set(entries.map((e) => e.productId))];
  const rows = await db
    .select({ product: products, vendorName: vendors.name, priceNow, compareNow, dealLabel, dealEnds: dealEndsAt })
    .from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(inArray(products.id, ids), eq(products.status, "active"), eq(vendors.status, "active")));
  const chosen = entries.flatMap((e) => e.variantId ?? []);
  const variants = chosen.length ? await db.select().from(productVariants).where(inArray(productVariants.id, chosen)) : [];
  return entries.flatMap((e) => {
    const row = rows.find((r) => r.product.id === e.productId);
    if (!row) return [];
    const variant = variants.find((v) => v.id === e.variantId && v.productId === e.productId && v.active);
    // A choice that disappeared, or an option added after the item was put in the cart.
    const needsChoice = row.product.optionNames.length ? !variant : !!e.variantId;
    const available = needsChoice ? 0 : Math.max(0, variant ? variant.stock : row.product.stock);
    return [{
      ...row,
      key: lineKey(e.productId, e.variantId),
      productId: e.productId,
      variantId: e.variantId,
      variantLabel: variant?.label ?? null,
      needsChoice,
      available,
      quantity: Math.min(e.quantity, available),
      priceCents: row.priceNow + (variant?.extraCents ?? 0),
      compareCents: row.compareNow && row.compareNow + (variant?.extraCents ?? 0),
    }];
  });
});

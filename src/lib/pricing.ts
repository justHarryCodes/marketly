// Pure order maths: the single source of truth, always run on the server.
export type CouponRule = {
  kind: "percent" | "amount" | "shipping"; value: number; minSpendCents: number;
  maxUses: number | null; usedCount: number; expiresAt: Date | null; active: boolean;
};

export function couponProblem(c: CouponRule, subtotal: number, now = new Date()): string | null {
  if (!c.active) return "This coupon is not active.";
  if (c.expiresAt && c.expiresAt < now) return "This coupon has expired.";
  if (c.maxUses !== null && c.usedCount >= c.maxUses) return "This coupon has been fully used.";
  if (subtotal < c.minSpendCents) return "Your order is below the minimum spend for this coupon.";
  return null;
}

export function totals(
  lines: { priceCents: number; quantity: number }[],
  config: { shippingFeeCents: number; freeShippingCents: number },
  coupon?: CouponRule | null,
) {
  const subtotal = lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0);
  let shipping = subtotal === 0 || (config.freeShippingCents > 0 && subtotal >= config.freeShippingCents) ? 0 : config.shippingFeeCents;
  let discount = 0;
  if (coupon && !couponProblem(coupon, subtotal)) {
    if (coupon.kind === "percent") discount = Math.round((subtotal * Math.min(coupon.value, 90)) / 100);
    else if (coupon.kind === "amount") discount = Math.min(coupon.value, subtotal);
    else shipping = 0;
  }
  return { subtotal, discount, shipping, total: Math.max(0, subtotal - discount) + shipping };
}

/** An affiliate's share comes out of the platform's commission, so a referred sale never loses money. */
export function affiliateCommission(subtotalCents: number, discountCents: number, bps: number, platformCents: number) {
  const wanted = Math.round(((subtotalCents - discountCents) * bps) / 10_000);
  return Math.max(0, Math.min(wanted, platformCents - discountCents));
}

/** Platform commission on a vendor's goods. Discounts are funded by the platform. */
export function splitCommission(subtotalCents: number, commissionBps: number) {
  const commission = Math.round((subtotalCents * commissionBps) / 10_000);
  return { commission, net: subtotalCents - commission };
}

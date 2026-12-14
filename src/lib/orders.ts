import "server-only";
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import {
  campaigns, coupons, fulfillments, ledgerEntries, orderItems, orders, payments, productVariants, products, vendors,
  leads, returnRequests, type ShippingAddress,
} from "../db/schema";
import { creditAffiliate, referrerFor, reverseAffiliate } from "./affiliates";
import { randomToken } from "./crypto";
import { priceNow } from "./deal-sql";
import { env } from "./env";
import { sendMail } from "./mail";
import { CURRENCY, money } from "./money";
import { orderKey } from "./order-key";
import { refundPayment, verifyPayment } from "./payments";
import { affiliateCommission, couponProblem, splitCommission, totals } from "./pricing";
import { getSettings } from "./settings";
import { lineKey } from "./variants";

export class OrderError extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const HOLD_MINUTES = 30;

export async function createOrder(input: {
  userId: string | null; email: string; shipping: ShippingAddress;
  lines: { productId: string; variantId?: string | null; quantity: number }[]; couponCode?: string;
  refCode?: string; campaignId?: string;
}) {
  if (input.lines.length === 0) throw new OrderError("Your cart is empty.");
  const config = await getSettings();

  return db.transaction(async (tx) => {
    // Prices, stock and seller state are always read from the database, never the client.
    const rows = await tx
      .select({ product: products, commissionBps: vendors.commissionBps, priceNow })
      .from(products)
      .innerJoin(vendors, eq(vendors.id, products.vendorId))
      .where(and(
        inArray(products.id, input.lines.map((l) => l.productId)),
        eq(products.status, "active"),
        eq(vendors.status, "active"),
      ));
    const byId = new Map(rows.map((r) => [r.product.id, r]));

    const chosen = input.lines.flatMap((l) => l.variantId ?? []);
    const variants = new Map((chosen.length
      ? await tx.select().from(productVariants).where(and(inArray(productVariants.id, chosen), eq(productVariants.active, true)))
      : []).map((v) => [v.id, v]));

    // Sorted so concurrent checkouts lock rows in the same order (no deadlocks).
    const key = (l: (typeof input.lines)[number]) => lineKey(l.productId, l.variantId);
    const lines = [...input.lines].sort((a, b) => key(a).localeCompare(key(b))).map((l) => {
      const row = byId.get(l.productId);
      if (!row) throw new OrderError("An item in your cart is no longer available. Please review your cart.");
      if (!Number.isInteger(l.quantity) || l.quantity < 1) throw new OrderError("Invalid quantity.");
      const variant = l.variantId ? variants.get(l.variantId) : undefined;
      if (row.product.optionNames.length) {
        if (variant?.productId !== l.productId) throw new OrderError(`Choose the ${row.product.optionNames.join(" and ").toLowerCase()} for ${row.product.name}.`);
      } else if (l.variantId) {
        throw new OrderError("An item in your cart has changed. Please add it again.");
      }
      const name = variant ? `${row.product.name} (${variant.label})` : row.product.name;
      return { ...row, variant, name, quantity: l.quantity, priceCents: row.priceNow + (variant?.extraCents ?? 0) };
    });

    for (const line of lines) {
      const reserved = await tx.update(products)
        .set({ stock: sql`${products.stock} - ${line.quantity}` })
        .where(and(eq(products.id, line.product.id), gte(products.stock, line.quantity)))
        .returning({ id: products.id });
      if (reserved.length === 0) throw new OrderError(`Not enough stock for ${line.name}.`);
      if (line.variant) {
        const held = await tx.update(productVariants)
          .set({ stock: sql`${productVariants.stock} - ${line.quantity}` })
          .where(and(eq(productVariants.id, line.variant.id), eq(productVariants.active, true), gte(productVariants.stock, line.quantity)))
          .returning({ id: productVariants.id });
        if (held.length === 0) throw new OrderError(`Not enough stock for ${line.name}.`);
      }
    }

    let coupon = null;
    if (input.couponCode) {
      [coupon] = await tx.select().from(coupons).where(eq(coupons.code, input.couponCode.toUpperCase())).limit(1);
      if (!coupon) throw new OrderError("That coupon code is not valid.");
      if (coupon.email && coupon.email !== input.email) throw new OrderError("This voucher belongs to a different email address.");
      const subtotal = lines.reduce((s, l) => s + l.priceCents * l.quantity, 0);
      const problem = couponProblem(coupon, subtotal);
      if (problem) throw new OrderError(problem);
      const used = await tx.update(coupons)
        .set({ usedCount: sql`${coupons.usedCount} + 1` })
        .where(and(eq(coupons.id, coupon.id), or(isNull(coupons.maxUses), lt(coupons.usedCount, coupons.maxUses))))
        .returning({ id: coupons.id });
      if (used.length === 0) throw new OrderError("This coupon has been fully used.");
    }

    const sum = totals(lines, config, coupon);
    const referrer = await referrerFor(tx, input.refCode, input);
    // A campaign that was deleted since the click must not break the order.
    const [campaign] = input.campaignId
      ? await tx.select({ id: campaigns.id }).from(campaigns).where(eq(campaigns.id, input.campaignId))
      : [];
    const [order] = await tx.insert(orders).values({
      number: `MK-${randomToken(12).replace(/[^a-zA-Z0-9]/g, "").toUpperCase().padEnd(10, "X").slice(0, 10)}`,
      userId: input.userId,
      email: input.email,
      shipping: input.shipping,
      currency: CURRENCY,
      subtotalCents: sum.subtotal,
      discountCents: sum.discount,
      shippingCents: sum.shipping,
      totalCents: sum.total,
      couponCode: coupon?.code,
      affiliateId: referrer?.id,
      campaignId: campaign?.id,
      expiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000),
    }).returning();

    let platformCents = 0;
    for (const vendorId of new Set(lines.map((l) => l.product.vendorId))) {
      const mine = lines.filter((l) => l.product.vendorId === vendorId);
      const subtotal = mine.reduce((s, l) => s + l.priceCents * l.quantity, 0);
      const { commission, net } = splitCommission(subtotal, mine[0].commissionBps ?? config.commissionBps);
      platformCents += commission;
      const [f] = await tx.insert(fulfillments)
        .values({ orderId: order.id, vendorId, subtotalCents: subtotal, commissionCents: commission, netCents: net })
        .returning();
      await tx.insert(orderItems).values(mine.map((l) => ({
        orderId: order.id, fulfillmentId: f.id, productId: l.product.id, name: l.name,
        variantId: l.variant?.id, warrantyMonths: l.product.warrantyMonths,
        image: l.product.images[0] ?? null, priceCents: l.priceCents, quantity: l.quantity,
      })));
    }

    if (referrer) {
      await tx.update(orders).set({
        affiliateCommissionCents: affiliateCommission(sum.subtotal, sum.discount, referrer.commissionBps ?? config.affiliateBps, platformCents),
      }).where(eq(orders.id, order.id));
    }

    const reference = `mk_${randomToken(18)}`;
    await tx.insert(payments).values({
      orderId: order.id, provider: env.paymentProvider, reference, amountCents: sum.total, currency: CURRENCY,
    });
    return { order, reference };
  });
}

async function adjustStock(tx: Tx, orderId: string, direction: 1 | -1) {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const item of items) {
    if (!item.productId) continue;
    // Stock of a choice the seller has since removed does not come back into the product's total.
    if (item.variantId) {
      const back = await tx.update(productVariants)
        .set({ stock: sql`greatest(0, ${productVariants.stock} + ${direction * item.quantity})` })
        .where(and(eq(productVariants.id, item.variantId), eq(productVariants.active, true)))
        .returning({ id: productVariants.id });
      if (back.length === 0) continue;
    }
    await tx.update(products)
      .set({ stock: sql`greatest(0, ${products.stock} + ${direction * item.quantity})` })
      .where(eq(products.id, item.productId));
  }
}

/** Idempotent. Only call after the provider has confirmed the payment server-side. */
export async function markPaid(reference: string, paid: { amountCents: number; currency: string }) {
  const result = await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.reference, reference)).for("update");
    if (!payment || payment.status === "succeeded" || payment.status === "refunded") return null;
    const [order] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).for("update");

    if (paid.amountCents < payment.amountCents || paid.currency !== payment.currency) {
      await tx.update(orders).set({ adminNote: `Payment mismatch on ${reference}: received ${paid.amountCents} ${paid.currency}` })
        .where(eq(orders.id, order.id));
      return null;
    }
    await tx.update(payments).set({ status: "succeeded" }).where(eq(payments.id, payment.id));

    if (order.status !== "pending_payment") {
      await tx.update(orders).set({ adminNote: "Paid after the order was cancelled. Refund the customer." })
        .where(eq(orders.id, order.id));
      return null;
    }
    await tx.update(orders).set({ status: "paid", paidAt: new Date(), expiresAt: null }).where(eq(orders.id, order.id));
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    for (const item of items) {
      if (!item.productId) continue;
      await tx.update(products).set({ soldCount: sql`${products.soldCount} + ${item.quantity}` }).where(eq(products.id, item.productId));
    }
    await tx.update(leads).set({ status: "converted" }).where(and(eq(leads.email, order.email), inArray(leads.status, ["new", "contacted"])));
    return order;
  });

  if (result) {
    await sendMail(
      result.email,
      `Order ${result.number} confirmed`,
      `Thank you for your order.\n\nTotal paid: ${money(result.totalCents, result.currency)}\n\nTrack it here:\n${env.appUrl}/order/${result.number}?key=${orderKey(result.id)}`,
    );
  }
}

/** Cancels an unpaid order and returns its stock and coupon use. */
export async function releaseOrder(orderId: string) {
  await db.transaction(async (tx) => {
    const changed = await tx.update(orders).set({ status: "cancelled", expiresAt: null })
      .where(and(eq(orders.id, orderId), eq(orders.status, "pending_payment")))
      .returning();
    if (changed.length === 0) return;
    await tx.update(fulfillments).set({ status: "cancelled", updatedAt: new Date() }).where(eq(fulfillments.orderId, orderId));
    await tx.update(payments).set({ status: "failed" }).where(and(eq(payments.orderId, orderId), eq(payments.status, "initiated")));
    await adjustStock(tx, orderId, 1);
    const code = changed[0].couponCode;
    if (code) await tx.update(coupons).set({ usedCount: sql`greatest(0, ${coupons.usedCount} - 1)` }).where(eq(coupons.code, code));
  });
}

export async function expireStaleOrders() {
  const stale = await db.select({ id: orders.id, reference: payments.reference })
    .from(orders)
    .leftJoin(payments, eq(payments.orderId, orders.id))
    .where(and(eq(orders.status, "pending_payment"), lt(orders.expiresAt, new Date())))
    .limit(50);
  let released = 0;
  for (const row of stale) {
    try {
      // Ask the provider first: the customer may have paid while the webhook was delayed.
      const v = row.reference ? await verifyPayment(row.reference) : null;
      if (v?.status === "succeeded") { await markPaid(row.reference!, v); continue; }
      await releaseOrder(row.id);
      released++;
    } catch (e) {
      console.error("[orders] could not expire", row.id, (e as Error).message);
    }
  }
  return released;
}

const NEXT: Record<string, string[]> = {
  pending: ["processing", "shipped"], processing: ["shipped"], shipped: ["delivered"], delivered: [], cancelled: [],
};

/** Move one vendor's shipment forward. Pass vendorId to enforce tenant ownership. */
export async function advanceFulfillment(input: {
  fulfillmentId: string; status: "processing" | "shipped" | "delivered"; tracking?: string; vendorId?: string;
}) {
  await db.transaction(async (tx) => {
    const where = input.vendorId
      ? and(eq(fulfillments.id, input.fulfillmentId), eq(fulfillments.vendorId, input.vendorId))
      : eq(fulfillments.id, input.fulfillmentId);
    const [found] = await tx.select().from(fulfillments).where(where);
    if (!found) throw new OrderError("Shipment not found.");
    // Lock the order first (same order as refunds) so the two cannot deadlock or race.
    const [order] = await tx.select().from(orders).where(eq(orders.id, found.orderId)).for("update");
    const [f] = await tx.select().from(fulfillments).where(eq(fulfillments.id, found.id)).for("update");
    if (!["paid", "processing"].includes(order.status)) throw new OrderError("This order is not ready to ship.");
    if (!NEXT[f.status].includes(input.status)) throw new OrderError(`Cannot move from ${f.status} to ${input.status}.`);

    await tx.update(fulfillments)
      .set({ status: input.status, tracking: input.tracking || f.tracking, updatedAt: new Date() })
      .where(eq(fulfillments.id, f.id));

    if (input.status === "delivered") {
      // Earnings are released on delivery. The unique index makes this safe to repeat.
      await tx.insert(ledgerEntries)
        .values({ vendorId: f.vendorId, kind: "sale", amountCents: f.netCents, refId: f.id })
        .onConflictDoNothing();
    }
    const all = await tx.select({ status: fulfillments.status }).from(fulfillments).where(eq(fulfillments.orderId, order.id));
    const done = all.every((x) => x.status === "delivered" || x.status === "cancelled");
    await tx.update(orders).set({ status: done ? "completed" : "processing" }).where(eq(orders.id, order.id));
    if (done) await creditAffiliate(tx, order.id);
  });
}

/** Full refund of an order with a successful payment. */
export async function refundOrder(orderId: string) {
  // Claim the successful payment first so two clicks cannot refund twice.
  const [payment] = await db.update(payments).set({ status: "refunded" })
    .where(and(eq(payments.orderId, orderId), eq(payments.status, "succeeded")))
    .returning();
  if (!payment) throw new OrderError("There is no successful payment to refund.");
  try {
    // Anything already refunded through returns must not be paid out twice.
    const returned = await db.select({ f: fulfillments, o: orders })
      .from(returnRequests)
      .innerJoin(fulfillments, eq(fulfillments.id, returnRequests.fulfillmentId))
      .innerJoin(orders, eq(orders.id, fulfillments.orderId))
      .where(and(eq(orders.id, orderId), eq(returnRequests.status, "refunded")));
    const already = returned.reduce((s, r) => s + returnValue(r.f.subtotalCents, r.o), 0);
    const due = payment.amountCents - already;
    if (due > 0) await refundPayment(payment.provider, payment.reference, due);
  } catch (e) {
    await db.update(payments).set({ status: "succeeded" }).where(eq(payments.id, payment.id));
    throw new OrderError((e as Error).message);
  }
  await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    const list = await tx.select().from(fulfillments).where(eq(fulfillments.orderId, orderId)).for("update");
    for (const f of list) {
      const [sale] = await tx.select().from(ledgerEntries).where(and(eq(ledgerEntries.kind, "sale"), eq(ledgerEntries.refId, f.id)));
      if (sale) {
        await tx.insert(ledgerEntries)
          .values({ vendorId: f.vendorId, kind: "refund", amountCents: -sale.amountCents, refId: f.id })
          .onConflictDoNothing();
      }
    }
    // Only goods that never left the seller go back into stock.
    if (order.status !== "cancelled" && list.every((f) => f.status === "pending" || f.status === "processing")) {
      await adjustStock(tx, orderId, 1);
    }
    await tx.update(fulfillments).set({ status: "cancelled", updatedAt: new Date() }).where(eq(fulfillments.orderId, orderId));
    await tx.update(orders).set({ status: "refunded" }).where(eq(orders.id, orderId));
    await reverseAffiliate(tx, orderId, orderId);
  });
}

export async function vendorBalance(vendorId: string, tx: Pick<Tx, "select"> = db) {
  const [row] = await tx.select({ total: sql<string>`coalesce(sum(${ledgerEntries.amountCents}), 0)` })
    .from(ledgerEntries).where(eq(ledgerEntries.vendorId, vendorId));
  return Number(row.total);
}

/** What a customer gets back for one shipment: goods minus their share of any discount. */
export const returnValue = (subtotalCents: number, order: { subtotalCents: number; discountCents: number }) =>
  subtotalCents - Math.round((order.discountCents * subtotalCents) / Math.max(1, order.subtotalCents));

export async function refundReturn(returnId: string) {
  const [row] = await db.select({ r: returnRequests, f: fulfillments, o: orders })
    .from(returnRequests)
    .innerJoin(fulfillments, eq(fulfillments.id, returnRequests.fulfillmentId))
    .innerJoin(orders, eq(orders.id, fulfillments.orderId))
    .where(eq(returnRequests.id, returnId));
  if (!row) throw new OrderError("Return not found.");
  const [payment] = await db.select().from(payments)
    .where(and(eq(payments.orderId, row.o.id), eq(payments.status, "succeeded")));
  if (!payment) throw new OrderError("There is no successful payment to refund.");
  const claimed = await db.update(returnRequests).set({ status: "refunded" })
    .where(and(eq(returnRequests.id, returnId), eq(returnRequests.status, "approved")))
    .returning();
  if (claimed.length === 0) throw new OrderError("Approve the return before refunding it.");
  try {
    await refundPayment(payment.provider, payment.reference, returnValue(row.f.subtotalCents, row.o));
  } catch (e) {
    await db.update(returnRequests).set({ status: "approved" }).where(eq(returnRequests.id, returnId));
    throw new OrderError((e as Error).message);
  }
  await db.insert(ledgerEntries)
    .values({ vendorId: row.f.vendorId, kind: "refund", amountCents: -row.f.netCents, refId: row.f.id })
    .onConflictDoNothing();
  await db.transaction((tx) => reverseAffiliate(tx, row.o.id, row.f.id, row.f.subtotalCents));
}

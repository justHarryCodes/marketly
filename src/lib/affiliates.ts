import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { affiliateLedger, affiliatePayouts, affiliates, fulfillments, orders, returnRequests, users } from "../db/schema";
import { UserError } from "./fields";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const AFFILIATE_CODE = /^[A-Z2-9]{8}$/;

/** The approved affiliate behind a code, unless the buyer is that same person. */
export async function referrerFor(tx: Tx, code: string | undefined, buyer: { userId: string | null; email: string }) {
  if (!code || !AFFILIATE_CODE.test(code)) return null;
  const [row] = await tx.select({ affiliate: affiliates, email: users.email }).from(affiliates)
    .innerJoin(users, eq(users.id, affiliates.userId))
    .where(and(eq(affiliates.code, code), eq(affiliates.status, "approved"), eq(users.status, "active")));
  if (!row || row.affiliate.userId === buyer.userId || row.email === buyer.email) return null;
  return row.affiliate;
}

export async function affiliateBalance(affiliateId: string, tx: Pick<Tx, "select"> = db) {
  const [row] = await tx.select({ total: sql<string>`coalesce(sum(${affiliateLedger.amountCents}), 0)` })
    .from(affiliateLedger).where(eq(affiliateLedger.affiliateId, affiliateId));
  return Number(row.total);
}

/** Paid once the whole order has arrived, on the goods that were not sent back. */
export async function creditAffiliate(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order.affiliateId || order.affiliateCommissionCents <= 0) return;
  const parts = await tx.select({ f: fulfillments, returned: returnRequests.status }).from(fulfillments)
    .leftJoin(returnRequests, eq(returnRequests.fulfillmentId, fulfillments.id))
    .where(eq(fulfillments.orderId, orderId));
  const kept = parts.filter((p) => p.f.status === "delivered" && p.returned !== "refunded").reduce((s, p) => s + p.f.subtotalCents, 0);
  const amount = Math.round((order.affiliateCommissionCents * kept) / Math.max(1, order.subtotalCents));
  if (amount > 0) {
    await tx.insert(affiliateLedger)
      .values({ affiliateId: order.affiliateId, orderId, kind: "commission", amountCents: amount, refId: orderId })
      .onConflictDoNothing();
  }
}

/** Takes back commission after a refund. `goodsCents` limits it to one returned shipment. */
export async function reverseAffiliate(tx: Tx, orderId: string, refId: string, goodsCents?: number) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order.affiliateId) return;
  const [row] = await tx.select({ total: sql<string>`coalesce(sum(${affiliateLedger.amountCents}), 0)` })
    .from(affiliateLedger).where(eq(affiliateLedger.orderId, orderId));
  let amount = Number(row.total);
  if (goodsCents !== undefined) {
    amount = Math.min(amount, Math.round((order.affiliateCommissionCents * goodsCents) / Math.max(1, order.subtotalCents)));
  }
  if (amount > 0) {
    await tx.insert(affiliateLedger)
      .values({ affiliateId: order.affiliateId, orderId, kind: "reversal", amountCents: -amount, refId })
      .onConflictDoNothing();
  }
}

export async function requestAffiliatePayout(affiliateId: string, minimumCents: number) {
  await db.transaction(async (tx) => {
    // The row lock stops two requests from spending the same balance.
    const [a] = await tx.select().from(affiliates).where(eq(affiliates.id, affiliateId)).for("update");
    if (a?.status !== "approved") throw new UserError("Your affiliate account is not active.");
    if (!a.payoutDetails) throw new UserError("Add your bank details first.");
    const balance = await affiliateBalance(affiliateId, tx);
    if (balance < Math.max(1, minimumCents)) throw new UserError("Your balance is below the minimum payout.");
    const [payout] = await tx.insert(affiliatePayouts).values({ affiliateId, amountCents: balance }).returning();
    await tx.insert(affiliateLedger).values({ affiliateId, kind: "payout", amountCents: -balance, refId: payout.id });
  });
}

export async function resolveAffiliatePayout(payoutId: string, status: "paid" | "rejected", reference?: string) {
  await db.transaction(async (tx) => {
    const [payout] = await tx.update(affiliatePayouts).set({ status, reference: reference ?? null, resolvedAt: new Date() })
      .where(and(eq(affiliatePayouts.id, payoutId), eq(affiliatePayouts.status, "requested"))).returning();
    if (!payout) throw new UserError("This payout was already handled.");
    if (status === "rejected") {
      await tx.insert(affiliateLedger)
        .values({ affiliateId: payout.affiliateId, kind: "payout_reversal", amountCents: payout.amountCents, refId: payout.id });
    }
  });
}

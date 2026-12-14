import "server-only";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { coupons, fulfillments, orderItems, orders, products, reviews } from "@/db/schema";

/** Delivered products this customer has not reviewed yet. */
export function pendingReviews(userId: string) {
  return db.selectDistinctOn([products.id], { id: products.id, name: products.name, slug: products.slug, images: products.images })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(fulfillments, eq(fulfillments.id, orderItems.fulfillmentId))
    .innerJoin(products, eq(products.id, orderItems.productId))
    .leftJoin(reviews, and(eq(reviews.productId, products.id), eq(reviews.userId, userId)))
    .where(and(eq(orders.userId, userId), eq(fulfillments.status, "delivered"), eq(products.status, "active"), isNull(reviews.id)));
}

/** Conversations where support spoke last, so the customer has something to read. */
export async function inboxWaiting(userId: string) {
  const [row] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from tickets t
    where t.user_id = ${userId} and t.status <> 'closed'
      and (select m.from_staff from ticket_messages m where m.ticket_id = t.id order by m.created_at desc limit 1)`);
  return row?.n ?? 0;
}

/** Only coupons staff marked as public. Private codes are never listed. */
/** Vouchers everyone sees, plus any issued to this (confirmed) email address. */
export function publicVouchers(ownEmail?: string) {
  return db.select().from(coupons)
    .where(and(
      ownEmail ? or(eq(coupons.isPublic, true), eq(coupons.email, ownEmail)) : eq(coupons.isPublic, true), eq(coupons.active, true),
      or(isNull(coupons.expiresAt), gt(coupons.expiresAt, new Date())),
      or(isNull(coupons.maxUses), lt(coupons.usedCount, coupons.maxUses)),
    ))
    .orderBy(desc(coupons.createdAt));
}

/** A customer's orders, newest first, each with its items. Scoped to that customer. */
export async function customerOrders(userId: string, statuses?: (typeof orders.$inferSelect.status)[], limit = 50) {
  const list = await db.select().from(orders)
    .where(and(eq(orders.userId, userId), statuses ? inArray(orders.status, statuses) : undefined))
    .orderBy(desc(orders.createdAt)).limit(limit);
  const items = list.length
    ? await db.select().from(orderItems).where(inArray(orderItems.orderId, list.map((o) => o.id)))
    : [];
  return list.map((o) => ({ ...o, items: items.filter((i) => i.orderId === o.id) }));
}

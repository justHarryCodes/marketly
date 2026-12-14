import "server-only";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../db";
import {
  addresses, affiliates, authTokens, campaignSends, coupons, customerNotes, deletionRequests, leads, newsletter,
  orders, products, returnRequests, reviews, sessions, tickets, users, vendorApplications, wishlist,
} from "../db/schema";
import { UserError } from "./fields";
import { randomToken } from "./crypto";

const ERASED = "erased@deleted.invalid";

/**
 * Removes a person's data for an email address, with or without an account. Order, payment and
 * commission records are legally needed accounting entries: they stay, stripped of who it was.
 *
 * Pass proven = false when we do not know the person owns the address (an account that never
 * entered its email code): then only what belongs to the account itself is touched, never guest
 * orders or lists that merely share the address.
 */
export async function erasePerson(email: string, proven = true) {
  await db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
    if (user && user.role !== "customer") {
      throw new UserError("Seller and staff accounts have records to settle first. Contact support to close this account.");
    }
    if (!proven && !user) return;
    const theirOrders = !user ? eq(orders.email, email)
      : proven ? or(eq(orders.email, email), eq(orders.userId, user.id))! : eq(orders.userId, user.id);
    const [open] = await tx.select({ id: orders.id }).from(orders)
      .where(and(theirOrders, inArray(orders.status, ["pending_payment", "paid", "processing"]))).limit(1);
    if (open) throw new UserError("There is an order still in progress. Delete once it has been delivered or cancelled.");
    if (user) {
      const [returning] = await tx.select({ id: returnRequests.id }).from(returnRequests)
        .where(and(eq(returnRequests.userId, user.id), inArray(returnRequests.status, ["requested", "approved"]))).limit(1);
      if (returning) throw new UserError("There is a return still in progress. Delete once it has been settled.");

      const written = await tx.delete(reviews).where(eq(reviews.userId, user.id)).returning();
      for (const r of written) {
        if (r.status !== "published") continue;
        await tx.update(products).set({
          ratingSum: sql`greatest(0, ${products.ratingSum} - ${r.rating})`,
          ratingCount: sql`greatest(0, ${products.ratingCount} - 1)`,
        }).where(eq(products.id, r.productId));
      }
      await tx.delete(addresses).where(eq(addresses.userId, user.id));
      await tx.delete(wishlist).where(eq(wishlist.userId, user.id));
      await tx.delete(customerNotes).where(eq(customerNotes.userId, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      await tx.delete(authTokens).where(eq(authTokens.userId, user.id));
      await tx.update(returnRequests).set({ reason: "Erased", adminNote: null }).where(eq(returnRequests.userId, user.id));
      await tx.update(affiliates).set({ status: "suspended", channel: "", about: "", payoutDetails: null }).where(eq(affiliates.userId, user.id));
    }
    await tx.update(orders).set({
      email: ERASED, adminNote: null,
      shipping: { fullName: "Erased", phone: "", line1: "", city: "", region: "", country: "" },
    }).where(theirOrders);
    await tx.delete(tickets).where(!user ? eq(tickets.email, email)
      : proven ? or(eq(tickets.email, email), eq(tickets.userId, user.id)) : eq(tickets.userId, user.id));
    if (proven) {
      await tx.delete(newsletter).where(eq(newsletter.email, email));
      await tx.delete(leads).where(eq(leads.email, email));
      await tx.delete(campaignSends).where(eq(campaignSends.email, email));
      await tx.update(coupons).set({ email: ERASED, active: false }).where(eq(coupons.email, email));
      await tx.delete(vendorApplications).where(and(eq(vendorApplications.email, email), inArray(vendorApplications.status, ["pending", "rejected"])));
      await tx.update(deletionRequests).set({ email: ERASED, details: null, status: "completed", resolvedAt: new Date() })
        .where(eq(deletionRequests.email, email));
    } else {
      await tx.delete(newsletter).where(and(eq(newsletter.email, email), isNull(newsletter.confirmedAt)));
    }
    if (user) {
      await tx.update(users).set({
        email: `erased-${user.id}@deleted.invalid`, name: "Deleted user", phone: null, status: "suspended",
        passwordHash: randomToken(), totpSecret: null, totpEnabled: false, totpLastStep: null, tags: [],
        emailVerifiedAt: null, lastLoginAt: null,
      }).where(eq(users.id, user.id));
    }
  });
}

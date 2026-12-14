import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { addresses, affiliates, leads, newsletter, orderItems, orders, reviews, ticketMessages, tickets, wishlist } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { limitByIp, RateLimitError } from "@/lib/request";

/** A customer's own data as a file. Passwords, 2FA secrets and staff notes are never included. */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  try {
    await limitByIp("export", 5, 3600);
  } catch (e) {
    if (e instanceof RateLimitError) return new Response(e.message, { status: 429 });
    throw e;
  }
  const [myOrders, myAddresses, myReviews, myWishlist, myTickets] = await Promise.all([
    db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.createdAt)),
    db.select().from(addresses).where(eq(addresses.userId, user.id)),
    db.select().from(reviews).where(eq(reviews.userId, user.id)),
    db.select().from(wishlist).where(eq(wishlist.userId, user.id)),
    db.select().from(tickets).where(eq(tickets.userId, user.id)),
  ]);
  const items = myOrders.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, myOrders.map((o) => o.id))) : [];
  const messages = myTickets.length ? await db.select().from(ticketMessages).where(inArray(ticketMessages.ticketId, myTickets.map((t) => t.id))) : [];
  // Records held by email address are only handed over once the address has been confirmed.
  const proven = user.emailVerifiedAt ? user.email : "";
  const [[subscription], [quiz], [affiliate]] = await Promise.all([
    db.select().from(newsletter).where(eq(newsletter.email, proven)),
    db.select().from(leads).where(eq(leads.email, proven)),
    db.select().from(affiliates).where(eq(affiliates.userId, user.id)),
  ]);
  const data = {
    marketing: subscription ? { confirmedAt: subscription.confirmedAt, unsubscribedAt: subscription.unsubscribedAt, source: subscription.source } : null,
    savingsQuiz: quiz ? { perk: quiz.perk, interest: quiz.interest, answers: quiz.answers, createdAt: quiz.createdAt } : null,
    affiliate: affiliate ? { code: affiliate.code, status: affiliate.status, channel: affiliate.channel, about: affiliate.about } : null,
    exportedAt: new Date().toISOString(),
    profile: { name: user.name, email: user.email, phone: user.phone, createdAt: user.createdAt },
    addresses: myAddresses.map(({ userId: _, ...a }) => a),
    orders: myOrders.map(({ adminNote: _, ...o }) => ({ ...o, items: items.filter((i) => i.orderId === o.id) })),
    reviews: myReviews,
    wishlist: myWishlist.map((w) => w.productId),
    support: myTickets.map((t) => ({ ...t, messages: messages.filter((m) => m.ticketId === t.id) })),
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="my-marketly-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}

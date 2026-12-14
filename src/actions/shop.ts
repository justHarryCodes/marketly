"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import {
  addresses, fulfillments, orderItems, orders, payments, products, returnRequests, reviews,
  productVariants, ticketMessages, tickets, users, vendorApplications, wishlist,
} from "@/db/schema";
import { readAttribution } from "@/lib/attribution";
import { currentUser, requireUser } from "@/lib/auth";
import { cartDetails, MAX_QTY, readCart, writeCart } from "@/lib/cart";
import { BASE, CURRENCY_COOKIE } from "@/lib/currency";
import { env } from "@/lib/env";
import { email, optional, parse, parseStrict, run, text, UserError, uuid, type FormState } from "@/lib/forms";
import { sendMail } from "@/lib/mail";
import { orderKey } from "@/lib/order-key";
import { createOrder, expireStaleOrders, markPaid, releaseOrder } from "@/lib/orders";
import { initializePayment } from "@/lib/payments";
import { kv } from "@/lib/redis";
import { limitByIp } from "@/lib/request";
import { cookieOptions } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { requestSubscription } from "@/lib/subscribers";
import { lineKey } from "@/lib/variants";

const qty = z.coerce.number().int().min(0).max(MAX_QTY);

export async function addToCart(form: FormData) {
  await limitByIp("cart", 120, 60);
  const data = parse(z.object({ productId: uuid, variantId: optional().pipe(uuid.optional()), quantity: qty.default(1), buy: optional() }), form);
  const [product] = await db.select({ stock: products.stock, slug: products.slug, optionNames: products.optionNames }).from(products)
    .where(and(eq(products.id, data.productId), eq(products.status, "active")));
  if (!product || product.stock < 1) return;
  let stock = product.stock;
  const variantId = product.optionNames.length ? data.variantId : undefined;
  if (product.optionNames.length) {
    const [variant] = variantId ? await db.select({ stock: productVariants.stock }).from(productVariants)
      .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, data.productId), eq(productVariants.active, true))) : [];
    if (!variant || variant.stock < 1) redirect(`/p/${product.slug}?choose=1`);
    stock = variant.stock;
  }
  const key = lineKey(data.productId, variantId);
  const cart = await readCart();
  if (Object.keys(cart).length >= 50 && !cart[key]) redirect("/cart");
  cart[key] = Math.min((cart[key] ?? 0) + Math.max(1, data.quantity), MAX_QTY, stock);
  await writeCart(cart);
  revalidatePath("/", "layout");
  if (data.buy) redirect("/checkout");
}

export async function updateCart(form: FormData) {
  await limitByIp("cart", 120, 60);
  const data = parse(z.object({ productId: uuid, variantId: optional().pipe(uuid.optional()), quantity: qty }), form);
  const key = lineKey(data.productId, data.variantId);
  const cart = await readCart();
  if (data.quantity === 0) delete cart[key];
  else if (cart[key]) cart[key] = data.quantity;
  await writeCart(cart);
  revalidatePath("/", "layout");
}

const addressShape = {
  fullName: text(2, 100), phone: z.string().trim().regex(/^[+\d][\d\s()-]{6,19}$/, "is not a valid phone number"),
  line1: text(5, 200), city: text(2, 80), region: text(2, 80), country: text(2, 80),
};

export async function checkout(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("checkout", 10, 600);
    const data = parseStrict({ email, coupon: optional(40), saveAddress: optional(), ...addressShape }, form);
    const user = await currentUser();
    await expireStaleOrders();
    const inCart = await cartDetails();
    const unchosen = inCart.find((l) => l.needsChoice);
    if (unchosen) throw new UserError(`Choose the options for ${unchosen.product.name} again, or remove it from your cart.`);
    const lines = inCart.filter((l) => l.quantity > 0).map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }));
    const shipping = {
      fullName: data.fullName, phone: data.phone, line1: data.line1, city: data.city, region: data.region, country: data.country,
    };
    const { order, reference } = await createOrder({
      userId: user?.id ?? null, email: data.email, shipping, lines, couponCode: data.coupon,
      ...(await readAttribution()),
    });
    if (user && data.saveAddress) await db.insert(addresses).values({ userId: user.id, ...shipping });
    // Lets this browser (guest or not) open the order afterwards.
    (await cookies()).set(`mk_order_${order.number}`, orderKey(order.id), cookieOptions(30 * 86_400));

    let url: string;
    try {
      url = await initializePayment({ reference, amountCents: order.totalCents, currency: order.currency, email: order.email });
    } catch (e) {
      console.error("[checkout]", e);
      await releaseOrder(order.id);
      throw new UserError("We could not reach the payment provider. Please try again.");
    }
    await kv().set(`pay:${reference}`, url, 1800);
    redirect(url);
  });
}

export async function resumePayment(form: FormData) {
  const { reference } = parse(z.object({ reference: text(5, 60) }), form);
  const url = await kv().get(`pay:${reference}`);
  if (url) redirect(url);
  redirect("/cart");
}

/** Simulated gateway, available only when PAYMENT_PROVIDER=test. */
export async function completeTestPayment(form: FormData) {
  if (env.paymentProvider !== "test") redirect("/");
  await limitByIp("testpay", 20, 600);
  const data = parse(z.object({ reference: text(5, 60), outcome: z.enum(["success", "fail"]) }), form);
  const [row] = await db.select({ p: payments, o: orders }).from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(payments.reference, data.reference));
  if (!row || row.p.provider !== "test") redirect("/");
  if (data.outcome === "success") {
    await markPaid(row.p.reference, { amountCents: row.p.amountCents, currency: row.p.currency });
    await writeCart({});
  } else {
    await releaseOrder(row.o.id);
  }
  revalidatePath("/", "layout");
  redirect(`/order/${row.o.number}`);
}

export async function setCurrency(form: FormData) {
  const { code } = parseStrict({ code: z.string().regex(/^[A-Z]{3}$/) }, form);
  const { currencies } = await getSettings();
  if (code !== BASE.code && !currencies.some((c) => c.code === code)) return;
  (await cookies()).set(CURRENCY_COOKIE, code, cookieOptions(365 * 86_400));
  revalidatePath("/", "layout");
}

export async function trackOrder(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("track", 10, 900);
    const data = parseStrict({ number: text(5, 30), email }, form);
    const [order] = await db.select().from(orders)
      .where(and(eq(orders.number, data.number.toUpperCase()), eq(orders.email, data.email)));
    if (!order) throw new UserError("No order matches that number and email.");
    redirect(`/order/${order.number}?key=${orderKey(order.id)}`);
  });
}

export async function toggleWishlist(form: FormData) {
  const { productId, slug } = parse(z.object({ productId: uuid, slug: text() }), form);
  const user = await requireUser(`/p/${encodeURIComponent(slug)}`);
  const removed = await db.delete(wishlist)
    .where(and(eq(wishlist.userId, user.id), eq(wishlist.productId, productId))).returning();
  if (removed.length === 0) await db.insert(wishlist).values({ userId: user.id, productId }).onConflictDoNothing();
  revalidatePath("/", "layout");
}

export async function addReview(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser();
    await limitByIp("review", 10, 3600);
    const data = parseStrict({ productId: uuid, rating: z.coerce.number().int().min(1).max(5), body: text(5, 1000) }, form);
    const [bought] = await db.select({ id: orderItems.id }).from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(fulfillments, eq(fulfillments.id, orderItems.fulfillmentId))
      .where(and(eq(orderItems.productId, data.productId), eq(orders.userId, user.id), eq(fulfillments.status, "delivered")))
      .limit(1);
    if (!bought) throw new UserError("Only customers who received this item can review it.");
    await db.transaction(async (tx) => {
      const [added] = await tx.insert(reviews)
        .values({ productId: data.productId, userId: user.id, rating: data.rating, body: data.body })
        .onConflictDoNothing().returning();
      if (!added) throw new UserError("You have already reviewed this item.");
      await tx.update(products)
        .set({ ratingSum: sql`${products.ratingSum} + ${data.rating}`, ratingCount: sql`${products.ratingCount} + 1` })
        .where(eq(products.id, data.productId));
    });
    revalidatePath("/p", "layout");
    revalidatePath("/account", "layout");
    return { ok: "Thanks for your review." };
  });
}

export async function requestReturn(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/orders");
    const data = parseStrict({ fulfillmentId: uuid, reason: text(10, 500) }, form);
    const [row] = await db.select({ f: fulfillments }).from(fulfillments)
      .innerJoin(orders, eq(orders.id, fulfillments.orderId))
      .where(and(eq(fulfillments.id, data.fulfillmentId), eq(orders.userId, user.id), eq(fulfillments.status, "delivered")));
    if (!row) throw new UserError("This shipment cannot be returned.");
    if (Date.now() - row.f.updatedAt.getTime() > 15 * 86_400_000) throw new UserError("The 15-day return window has closed.");
    await db.insert(returnRequests).values({ fulfillmentId: row.f.id, userId: user.id, reason: data.reason }).onConflictDoNothing();
    revalidatePath("/order", "layout");
    return { ok: "Return requested. We will be in touch." };
  });
}

export async function saveAddress(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/addresses");
    const { id, ...data } = parseStrict({ ...addressShape, id: optional().pipe(uuid.optional()) }, form);
    if (id) {
      // Scoped to the owner, so another customer's address id changes nothing.
      const updated = await db.update(addresses).set(data)
        .where(and(eq(addresses.id, id), eq(addresses.userId, user.id))).returning({ id: addresses.id });
      if (!updated.length) throw new UserError("Address not found.");
    } else {
      const existing = await db.select({ id: addresses.id }).from(addresses).where(eq(addresses.userId, user.id));
      if (existing.length >= 10) throw new UserError("You can save up to 10 addresses.");
      await db.insert(addresses).values({ userId: user.id, ...data });
    }
    revalidatePath("/account/addresses");
    revalidatePath("/welcome");
    return { ok: "Address saved." };
  });
}

export async function deleteAddress(form: FormData) {
  const user = await requireUser("/account/addresses");
  const { id } = parse(z.object({ id: uuid }), form);
  await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, user.id)));
  revalidatePath("/account/addresses");
}

export async function subscribe(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("newsletter", 5, 3600);
    const data = parseStrict({ email }, form);
    await requestSubscription(data.email, "footer");
    return { ok: "Check your email and press the button to confirm." };
  });
}

export async function contactSupport(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("support", 5, 3600);
    const data = parseStrict({ name: text(2, 80), email, subject: text(3, 150), body: text(10, 3000) }, form);
    const user = await currentUser();
    await db.transaction(async (tx) => {
      // Only link the ticket to an account when the email really is that account's.
      const [t] = await tx.insert(tickets).values({
        userId: user?.email === data.email ? user.id : null, email: data.email, name: data.name, subject: data.subject,
      }).returning();
      await tx.insert(ticketMessages).values({ ticketId: t.id, body: data.body });
    });
    return { ok: user?.email === data.email ? "Message sent. Follow it in your inbox." : "Message sent. We reply by email." };
  });
}

export async function replyToTicket(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/inbox");
    await limitByIp("support-reply", 20, 3600);
    const data = parseStrict({ id: uuid, body: text(2, 3000) }, form);
    // The ownership check is part of the query: nobody can post into another customer's thread.
    const [ticket] = await db.update(tickets).set({ status: "open", updatedAt: new Date() })
      .where(and(eq(tickets.id, data.id), eq(tickets.userId, user.id))).returning({ id: tickets.id });
    if (!ticket) throw new UserError("Message not found.");
    await db.insert(ticketMessages).values({ ticketId: ticket.id, body: data.body });
    revalidatePath("/account/inbox");
    return { ok: "Reply sent." };
  });
}

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const user = await requireUser("/account/profile");
    const data = parseStrict({ name: text(2, 80), phone: optional(30) }, form);
    await db.update(users).set({ name: data.name, phone: data.phone ?? null }).where(eq(users.id, user.id));
    revalidatePath("/", "layout");
    return { ok: "Profile saved." };
  });
}

export async function applyAsVendor(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await limitByIp("apply", 3, 86_400);
    const data = parseStrict({
      businessName: text(2, 100), contactName: text(2, 100), email,
      phone: addressShape.phone, country: text(2, 80), sector: text(2, 80),
      website: optional(200).refine((v) => !v || /^https?:\/\/\S+$/.test(v), "must start with http:// or https://"),
      registrationNumber: optional(80), description: text(40, 2000),
    }, form);
    const [pending] = await db.select({ id: vendorApplications.id }).from(vendorApplications)
      .where(and(eq(vendorApplications.email, data.email), eq(vendorApplications.status, "pending")));
    if (!pending) {
      await db.insert(vendorApplications).values(data);
      await sendMail(data.email, "We received your seller application",
        `Hi ${data.contactName},\n\nThanks for applying to sell with us. Our team will review ${data.businessName} and email you.`);
    }
    return { ok: "Application received. If approved, you will get an invitation link by email to create your seller account." };
  });
}

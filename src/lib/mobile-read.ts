import "server-only";
// What the mobile app reads. Public catalogue answers come from Redis; personal ones never do.
import { and, asc, count, desc, eq, inArray, sum } from "drizzle-orm";
import { db } from "../db";
import {
  addresses, affiliateLedger, affiliatePayouts, affiliates, banners, categories, coupons, fulfillments, newsletter, orderItems,
  orders, payments, productVariants, products, returnRequests, reviews, ticketMessages, tickets, users, vendors, wishlist,
} from "../db/schema";
import { customerOrders, inboxWaiting, pendingReviews, publicVouchers } from "./account";
import { affiliateBalance } from "./affiliates";
import { bannerAds, promotedProducts } from "./ads";
import { cached } from "./cache";
import { alsoLiked, cachedProducts, categoryTree, getCategories, productsByIds, type ProductCardData, type ProductQuery } from "./catalog";
import { compareNow, dealEndsAt, dealLabel, priceNow } from "./deal-sql";
import { env } from "./env";
import { UserError } from "./fields";
import { CURRENCY } from "./money";
import { orderKey, validOrderKey } from "./order-key";
import { couponProblem, totals } from "./pricing";
import { kv } from "./redis";
import { liveSale } from "./sales";
import { getSettings } from "./settings";
import { mediaUrl } from "./util";
import { lineKey, warrantyText } from "./variants";

type User = typeof users.$inferSelect;

// Always through this server, so the app can ask for a small copy (?w=) wherever the original is stored.
const image = (key: string | null | undefined) => (key ? `/media/${key}` : mediaUrl(null));
export const card = (p: ProductCardData) => ({
  id: p.id, slug: p.slug, name: p.name, priceCents: p.priceCents, compareAtCents: p.compareAtCents, dealLabel: p.dealLabel,
  image: image(p.images[0]), stock: p.stock, rating: p.ratingCount ? p.ratingSum / p.ratingCount : 0,
  ratingCount: p.ratingCount, sold: p.soldCount, hasOptions: p.optionNames.length > 0,
});

export async function config() {
  const s = await getSettings();
  return {
    storeName: s.storeName, tagline: s.tagline, supportEmail: s.supportEmail, currency: CURRENCY, webUrl: env.appUrl,
    shippingFeeCents: s.shippingFeeCents, freeShippingCents: s.freeShippingCents, quiz: s.leadPopup,
    leadPercent: s.leadPercent, affiliateRate: s.affiliateBps / 100, currencies: s.currencies,
  };
}

export async function categoryList() {
  const all = await getCategories();
  const node = (c: (typeof all)[number], depth: number): unknown => ({
    id: c.id, slug: c.slug, name: c.name, image: image(c.imageKey),
    children: depth < 2 ? all.filter((x) => x.parentId === c.id).map((x) => node(x, depth + 1)) : [],
  });
  return all.filter((c) => !c.parentId).map((c) => node(c, 0));
}

export const home = () => cached("app:home", 60, async () => {
  const [slides, sale, deals, popular, fresh, sponsored, tiles, wide, settings, cats] = await Promise.all([
    db.select().from(banners).where(eq(banners.active, true)).orderBy(asc(banners.sortOrder)),
    liveSale(),
    cachedProducts({ deals: true, limit: 12 }),
    cachedProducts({ sort: "popular", limit: 20 }),
    cachedProducts({ sort: "newest", limit: 12 }),
    promotedProducts("promoted_rail", 10),
    bannerAds("home_tiles", 4),
    bannerAds("home_wide", 2),
    config(),
    categoryList(),
  ]);
  const saleItems = sale ? await cachedProducts({ sale: true, limit: 12 }) : null;
  return {
    config: settings,
    categories: cats,
    banners: slides.map((b) => ({
      id: b.id, eyebrow: b.eyebrow, title: b.title, subtitle: b.subtitle, cta: b.ctaLabel, href: b.href,
      image: b.imageKey ? image(b.imageKey) : null, placement: b.placement,
    })),
    ads: [...tiles, ...wide].map((a) => ({
      id: a.id, title: a.title, subtitle: a.subtitle, cta: a.ctaLabel, href: a.href, image: a.imageKey ? image(a.imageKey) : null,
    })),
    sale: sale && saleItems ? { label: sale.label, name: sale.name, endsAt: sale.endsAt.toISOString(), items: saleItems.items.map(card) } : null,
    deals: deals.items.map(card),
    popular: popular.items.map(card),
    fresh: fresh.items.map(card),
    sponsored: sponsored.map((p) => ({ ...card(p), adId: p.adId })),
  };
});

export async function listing(params: URLSearchParams) {
  const number = (name: string) => {
    const n = Number(params.get(name));
    return Number.isInteger(n) && n > 0 && n < 1e9 ? n : undefined;
  };
  const query: ProductQuery = {
    q: params.get("q")?.slice(0, 100) || undefined,
    sort: ["popular", "newest", "price_asc", "price_desc"].find((s) => s === params.get("sort")),
    deals: params.get("deals") === "1" || undefined,
    sale: params.get("sale") === "1" || undefined,
    min: number("min"), max: number("max"), page: number("page"), limit: 20,
  };
  let title: string | undefined;
  const slug = params.get("category");
  if (slug) {
    const all = await getCategories();
    const found = all.find((c) => c.slug === slug);
    if (!found) return { title: "Not found", items: [], total: 0, page: 1, pages: 1 };
    query.categoryIds = categoryTree(all, found.id);
    title = found.name;
  }
  const store = params.get("store");
  if (store) {
    const [v] = await db.select().from(vendors).where(and(eq(vendors.slug, store.slice(0, 100)), eq(vendors.status, "active")));
    if (!v) return { title: "Not found", items: [], total: 0, page: 1, pages: 1 };
    query.vendorId = v.id;
    title = v.name;
  }
  const found = await cachedProducts(query);
  return { title, items: found.items.map(card), total: found.total, page: found.page, pages: found.pages };
}

export const productPage = (slug: string) => cached(`app:product:${slug.slice(0, 120)}`, 30, async () => {
  const [row] = await db.select({
    p: products, store: { name: vendors.name, slug: vendors.slug, kyc: vendors.kycStatus },
    price: priceNow, compare: compareNow, label: dealLabel, ends: dealEndsAt, category: { name: categories.name, slug: categories.slug },
  }).from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(and(eq(products.slug, slug.slice(0, 120)), eq(products.status, "active"), eq(vendors.status, "active")));
  if (!row) return null;
  const { p } = row;
  const [variants, written, related] = await Promise.all([
    db.select({ id: productVariants.id, values: productVariants.values, extraCents: productVariants.extraCents, stock: productVariants.stock })
      .from(productVariants).where(and(eq(productVariants.productId, p.id), eq(productVariants.active, true))).orderBy(asc(productVariants.position)),
    db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, at: reviews.createdAt, name: users.name })
      .from(reviews).innerJoin(users, eq(users.id, reviews.userId))
      .where(and(eq(reviews.productId, p.id), eq(reviews.status, "published"))).orderBy(desc(reviews.createdAt)).limit(20),
    alsoLiked(p.id, p.categoryId, 10),
  ]);
  return {
    id: p.id, slug: p.slug, name: p.name, brand: p.brand, description: p.description, priceCents: row.price,
    compareAtCents: row.compare, dealLabel: row.label, dealEndsAt: row.ends ? new Date(row.ends).toISOString() : null,
    images: (p.images.length ? p.images : [null]).map(image), specs: p.specs, stock: p.stock,
    optionNames: p.optionNames, variants, warranty: warrantyText(p.warrantyMonths), warrantyTerms: p.warrantyTerms,
    rating: p.ratingCount ? p.ratingSum / p.ratingCount : 0, ratingCount: p.ratingCount, sold: p.soldCount,
    category: row.category, store: { name: row.store.name, slug: row.store.slug, verified: row.store.kyc === "verified" },
    // Only a first name is shown with a review.
    reviews: written.map((r) => ({ id: r.id, rating: r.rating, body: r.body, date: r.at.toISOString(), name: r.name.split(" ")[0] })),
    related: related.map(card),
  };
});

export const cardsById = async (ids: string[]) => (await productsByIds(ids)).map(card);

/** Prices a cart from the database. The app never decides what anything costs. */
export async function quote(items: { id: string; variant?: string; qty: number }[], code?: string, email?: string) {
  const settings = await getSettings();
  const found = new Map((await productsByIds(items.map((i) => i.id))).map((p) => [p.id, p]));
  const chosen = items.flatMap((i) => i.variant ?? []);
  const variants = chosen.length ? await db.select().from(productVariants).where(inArray(productVariants.id, chosen)) : [];
  const lines = items.flatMap((i) => {
    const p = found.get(i.id);
    if (!p) return [];
    const variant = variants.find((v) => v.id === i.variant && v.productId === i.id && v.active);
    const needsChoice = p.optionNames.length ? !variant : !!i.variant;
    const available = needsChoice ? 0 : Math.max(0, variant ? variant.stock : p.stock);
    const extra = variant?.extraCents ?? 0;
    return [{
      ...card(p), key: lineKey(i.id, i.variant), variant: i.variant ?? null, variantLabel: variant?.label ?? null, needsChoice,
      priceCents: p.priceCents + extra, compareAtCents: p.compareAtCents && p.compareAtCents + extra,
      stock: available, qty: Math.min(i.qty, available),
    }];
  });
  const priced = lines.map((l) => ({ priceCents: l.priceCents, quantity: l.qty }));
  let coupon = null;
  let couponMessage: string | null = null;
  if (code) {
    [coupon] = await db.select().from(coupons).where(eq(coupons.code, code.toUpperCase()));
    const subtotal = totals(priced, settings).subtotal;
    couponMessage = !coupon ? "That coupon code is not valid."
      : coupon.email && coupon.email !== email ? "This voucher belongs to a different email address."
      : couponProblem(coupon, subtotal);
    if (couponMessage) coupon = null;
  }
  const sum = totals(priced, settings, coupon);
  return { lines, subtotalCents: sum.subtotal, discountCents: sum.discount, shippingCents: sum.shipping, totalCents: sum.total, couponMessage };
}

/** An order, for its owner or for whoever holds its secret key. */
export async function orderDetail(number: string, user: User | null, key?: string) {
  const [order] = await db.select().from(orders).where(eq(orders.number, number.slice(0, 30).toUpperCase()));
  if (!order || !((user && order.userId === user.id) || validOrderKey(order.id, key))) throw new UserError("Order not found.");
  const [parts, items, [payment]] = await Promise.all([
    db.select({ f: fulfillments, store: vendors.name, returned: returnRequests.status }).from(fulfillments)
      .innerJoin(vendors, eq(vendors.id, fulfillments.vendorId))
      .leftJoin(returnRequests, eq(returnRequests.fulfillmentId, fulfillments.id))
      .where(eq(fulfillments.orderId, order.id)),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(payments).where(eq(payments.orderId, order.id)),
  ]);
  const payUrl = order.status === "pending_payment" && payment ? await kv().get(`pay:${payment.reference}`) : null;
  return {
    number: order.number, key: orderKey(order.id), status: order.status, date: order.createdAt.toISOString(),
    email: order.email, shipping: order.shipping, subtotalCents: order.subtotalCents, discountCents: order.discountCents,
    shippingCents: order.shippingCents, totalCents: order.totalCents, payUrl,
    mine: !!user && order.userId === user.id,
    shipments: parts.map(({ f, store, returned }) => ({
      id: f.id, store, status: f.status, tracking: f.tracking, returnStatus: returned,
      canReturn: f.status === "delivered" && !returned && Date.now() - f.updatedAt.getTime() < 15 * 86_400_000,
      items: items.filter((i) => i.fulfillmentId === f.id)
        .map((i) => ({ id: i.id, name: i.name, image: image(i.image), priceCents: i.priceCents, qty: i.quantity, warranty: warrantyText(i.warrantyMonths) })),
    })),
  };
}

export async function me(user: User) {
  const [inbox, toReview, saved] = await Promise.all([
    inboxWaiting(user.id), pendingReviews(user.id),
    db.select({ id: wishlist.productId }).from(wishlist).where(eq(wishlist.userId, user.id)),
  ]);
  return {
    user: { name: user.name, email: user.email, phone: user.phone, verified: !!user.emailVerifiedAt, role: user.role },
    inbox, toReview: toReview.length, wishlist: saved.map((w) => w.id),
  };
}

export async function myOrders(user: User) {
  return (await customerOrders(user.id)).map((o) => ({
    number: o.number, status: o.status, date: o.createdAt.toISOString(), totalCents: o.totalCents,
    items: o.items.map((i) => ({ name: i.name, image: image(i.image), qty: i.quantity })),
  }));
}

export const myReviews = async (user: User) =>
  (await pendingReviews(user.id)).map((p) => ({ id: p.id, slug: p.slug, name: p.name, image: image(p.images[0]) }));

export async function myWishlist(user: User) {
  const saved = await db.select({ id: wishlist.productId }).from(wishlist).where(eq(wishlist.userId, user.id)).orderBy(desc(wishlist.createdAt));
  return cardsById(saved.map((w) => w.id));
}

export const myAddresses = (user: User) =>
  db.select({
    id: addresses.id, fullName: addresses.fullName, phone: addresses.phone, line1: addresses.line1,
    city: addresses.city, region: addresses.region, country: addresses.country,
  }).from(addresses).where(eq(addresses.userId, user.id)).orderBy(desc(addresses.createdAt));

export const myVouchers = async (user: User) =>
  (await publicVouchers(user.emailVerifiedAt ? user.email : undefined)).map((c) => ({
    code: c.code, kind: c.kind, value: c.value, minSpendCents: c.minSpendCents, expiresAt: c.expiresAt?.toISOString() ?? null,
  }));

export async function myInbox(user: User) {
  const threads = await db.select().from(tickets).where(eq(tickets.userId, user.id)).orderBy(desc(tickets.updatedAt)).limit(30);
  const messages = threads.length
    ? await db.select().from(ticketMessages).where(inArray(ticketMessages.ticketId, threads.map((t) => t.id))).orderBy(asc(ticketMessages.createdAt))
    : [];
  return threads.map((t) => ({
    id: t.id, subject: t.subject, status: t.status,
    messages: messages.filter((m) => m.ticketId === t.id).map((m) => ({ id: m.id, fromStaff: m.fromStaff, body: m.body, date: m.createdAt.toISOString() })),
  }));
}

export async function myAffiliate(user: User) {
  const [mine] = await db.select().from(affiliates).where(eq(affiliates.userId, user.id));
  const settings = await getSettings();
  const base = { status: mine?.status ?? null, rate: (mine?.commissionBps ?? settings.affiliateBps) / 100, minPayoutCents: settings.affiliateMinPayoutCents };
  if (mine?.status !== "approved") return base;
  const [balance, [earned], [sales], payouts] = await Promise.all([
    affiliateBalance(mine.id),
    db.select({ total: sum(affiliateLedger.amountCents) }).from(affiliateLedger).where(and(eq(affiliateLedger.affiliateId, mine.id), eq(affiliateLedger.kind, "commission"))),
    db.select({ n: count() }).from(orders).where(and(eq(orders.affiliateId, mine.id), inArray(orders.status, ["paid", "processing", "completed"]))),
    db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, mine.id)).orderBy(desc(affiliatePayouts.createdAt)).limit(10),
  ]);
  return {
    ...base, code: mine.code, link: `${env.appUrl}/r/${mine.code}`, clicks: mine.clicks, sales: sales.n,
    balanceCents: balance, earnedCents: Number(earned.total ?? 0), hasBank: !!mine.payoutDetails,
    payouts: payouts.map((p) => ({ id: p.id, amountCents: p.amountCents, status: p.status, date: p.createdAt.toISOString() })),
  };
}

export async function myPrivacy(user: User) {
  const [sub] = user.emailVerifiedAt ? await db.select().from(newsletter).where(eq(newsletter.email, user.email)) : [];
  return {
    verified: !!user.emailVerifiedAt, canManage: !!sub, subscribed: !!sub?.confirmedAt && !sub.unsubscribedAt,
    // Their own token, used with the same preference action as the website.
    token: sub?.token ?? null,
  };
}

// Money and stock rules against a real PostgreSQL (npm run db:local, then npm run test:db).
// Uses its own throwaway database.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const base = process.env.TEST_SERVER_URL ?? "postgres://marketly:marketly@127.0.0.1:5433";
const name = "marketly_test";
process.env.DATABASE_URL = `${base}/${name}`;
process.env.PAYMENT_PROVIDER = "test";

const { db } = await import("../src/db");
const s = await import("../src/db/schema");
const orders = await import("../src/lib/orders");
const account = await import("../src/lib/account");
const adverts = await import("../src/lib/ads");
const catalog = await import("../src/lib/catalog");
const affiliate = await import("../src/lib/affiliates");
const leadLib = await import("../src/lib/leads");
const campaignLib = await import("../src/lib/campaigns");
const privacy = await import("../src/lib/privacy");
const { grantAppRole } = await import("../scripts/db-roles");

const shipping = { fullName: "T", phone: "+10000000", line1: "1 Test Street", city: "C", region: "R", country: "X" };
let vendorA: string, vendorB: string, productId: string;

before(async () => {
  const admin = postgres(`${base}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const client = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  await client.end();

  const make = async (n: string) => {
    const [u] = await db.insert(s.users).values({ email: `${n}@t.test`, name: n, passwordHash: "x", role: "vendor" }).returning();
    const [v] = await db.insert(s.vendors).values({ ownerId: u.id, name: n, slug: n }).returning();
    return v.id;
  };
  vendorA = await make("a");
  vendorB = await make("b");
  const [c] = await db.insert(s.categories).values({ name: "C", slug: "c" }).returning();
  const [p] = await db.insert(s.products).values({
    vendorId: vendorA, categoryId: c.id, name: "Widget", slug: "widget", description: "A test widget",
    priceCents: 5000, stock: 3, status: "active",
  }).returning();
  productId = p.id;
});

after(() => setTimeout(() => process.exit(process.exitCode ?? 0), 100));

const stock = async () => (await db.select().from(s.products).where(eq(s.products.id, productId)))[0].stock;
const place = (quantity = 1, couponCode?: string) =>
  orders.createOrder({ userId: null, email: "g@t.test", shipping, lines: [{ productId, quantity }], couponCode });

test("concurrent checkouts cannot oversell", async () => {
  const results = await Promise.allSettled([place(2), place(2), place(2)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await stock(), 1);
  const made = results.find((r) => r.status === "fulfilled")!;
  await orders.releaseOrder((made as PromiseFulfilledResult<Awaited<ReturnType<typeof place>>>).value.order.id);
  assert.equal(await stock(), 3);
});

test("underpayment is rejected and payment is applied only once", async () => {
  const { order, reference } = await place(1);
  await orders.markPaid(reference, { amountCents: 1, currency: order.currency });
  const get = async () => (await db.select().from(s.orders).where(eq(s.orders.id, order.id)))[0];
  assert.equal((await get()).status, "pending_payment");
  const paid = { amountCents: order.totalCents, currency: order.currency };
  await Promise.all([orders.markPaid(reference, paid), orders.markPaid(reference, paid)]);
  assert.equal((await get()).status, "paid");
  const [p] = await db.select().from(s.products).where(eq(s.products.id, productId));
  assert.equal(p.soldCount, 1);
});

test("a vendor cannot touch another vendor's shipment; earnings release once; refund reverses", async () => {
  const { order, reference } = await place(1);
  await orders.markPaid(reference, { amountCents: order.totalCents, currency: order.currency });
  const [f] = await db.select().from(s.fulfillments).where(eq(s.fulfillments.orderId, order.id));
  await assert.rejects(orders.advanceFulfillment({ fulfillmentId: f.id, status: "shipped", vendorId: vendorB }), /not found/);
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "shipped", vendorId: vendorA });
  assert.equal(await orders.vendorBalance(vendorA), 0);
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "delivered" });
  assert.equal(await orders.vendorBalance(vendorA), 4500);
  await assert.rejects(orders.advanceFulfillment({ fulfillmentId: f.id, status: "delivered" }));
  await orders.refundOrder(order.id);
  assert.equal(await orders.vendorBalance(vendorA), 0);
  await assert.rejects(orders.refundOrder(order.id), /no successful payment/);
});

test("a single-use coupon cannot be used twice", async () => {
  await db.update(s.products).set({ stock: 10 }).where(eq(s.products.id, productId));
  await db.insert(s.coupons).values({ code: "ONCE", kind: "percent", value: 10, maxUses: 1 });
  const first = await place(1, "once");
  assert.equal(first.order.discountCents, 500);
  await assert.rejects(place(1, "ONCE"), /fully used/);
});

test("account menu: reviews wait for delivery, replies are per customer, private coupons stay hidden", async () => {
  const [u] = await db.insert(s.users).values({ email: "buyer@t.test", name: "Buyer", passwordHash: "x" }).returning();
  const [other] = await db.insert(s.users).values({ email: "other@t.test", name: "Other", passwordHash: "x" }).returning();
  const { order, reference } = await orders.createOrder({ userId: u.id, email: u.email, shipping, lines: [{ productId, quantity: 1 }] });
  await orders.markPaid(reference, { amountCents: order.totalCents, currency: order.currency });
  assert.equal((await account.pendingReviews(u.id)).length, 0);
  const [f] = await db.select().from(s.fulfillments).where(eq(s.fulfillments.orderId, order.id));
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "shipped" });
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "delivered" });
  assert.equal((await account.pendingReviews(u.id)).length, 1);
  assert.equal((await account.pendingReviews(other.id)).length, 0);
  await db.insert(s.reviews).values({ productId, userId: u.id, rating: 5, body: "Great" });
  assert.equal((await account.pendingReviews(u.id)).length, 0);

  const [t] = await db.insert(s.tickets).values({ userId: u.id, email: u.email, name: u.name, subject: "Hi" }).returning();
  await db.insert(s.ticketMessages).values({ ticketId: t.id, body: "Question", createdAt: new Date(Date.now() - 1000) });
  assert.equal(await account.inboxWaiting(u.id), 0);
  await db.insert(s.ticketMessages).values({ ticketId: t.id, body: "Answer", fromStaff: true });
  assert.equal(await account.inboxWaiting(u.id), 1);
  assert.equal(await account.inboxWaiting(other.id), 0);

  await db.insert(s.coupons).values([{ code: "SECRET", kind: "percent", value: 5 }, { code: "OPEN", kind: "percent", value: 5, isPublic: true }]);
  assert.deepEqual((await account.publicVouchers()).map((c) => c.code), ["OPEN"]);
});

test("order history is limited to its own customer and filters by status", async () => {
  const [buyer] = await db.select().from(s.users).where(eq(s.users.email, "buyer@t.test"));
  const [other] = await db.select().from(s.users).where(eq(s.users.email, "other@t.test"));
  const mine = await account.customerOrders(buyer.id);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].items.length, 1);
  assert.equal((await account.customerOrders(buyer.id, ["pending_payment"])).length, 0);
  assert.equal((await account.customerOrders(other.id)).length, 0);
});

test("ads respect their switch, dates, and the promoted product's availability", async () => {
  const day = 86_400_000;
  await db.insert(s.ads).values([
    { name: "now", slot: "home_wide", title: "now" },
    { name: "off", slot: "home_wide", title: "off", active: false, priority: 9 },
    { name: "later", slot: "home_wide", title: "later", startsAt: new Date(Date.now() + day), priority: 9 },
    { name: "over", slot: "home_wide", title: "over", endsAt: new Date(Date.now() - day), priority: 9 },
    { name: "promo", slot: "promoted_rail", productId },
    { name: "promo twice", slot: "promoted_rail", productId },
  ]);
  assert.deepEqual((await adverts.bannerAds("home_wide", 10)).map((a) => a.title), ["now"]);
  await db.update(s.products).set({ stock: 5, status: "active" }).where(eq(s.products.id, productId));
  assert.equal((await adverts.promotedProducts("promoted_rail")).length, 1);
  await db.update(s.products).set({ stock: 0 }).where(eq(s.products.id, productId));
  assert.equal((await adverts.promotedProducts("promoted_rail")).length, 0);
});

test("a live sale price is charged at checkout and ends with the sale", async () => {
  await db.update(s.products).set({ stock: 20, status: "active" }).where(eq(s.products.id, productId));
  const [sale] = await db.insert(s.deals).values({ name: "BF", startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 60_000) }).returning();
  await db.insert(s.dealItems).values({ dealId: sale.id, productId, priceCents: 3000 });
  const during = await place(2);
  assert.equal(during.order.subtotalCents, 6000);
  assert.equal((await catalog.findProducts({ sale: true })).items[0].dealLabel, "Black Friday");
  await db.update(s.deals).set({ endsAt: new Date(Date.now() - 500) }).where(eq(s.deals.id, sale.id));
  const after = await place(1);
  assert.equal(after.order.subtotalCents, 5000);
  assert.equal((await catalog.findProducts({ sale: true })).total, 0);
});

test("audit and ledger rows cannot be rewritten, and the app account cannot change the schema", async () => {
  await db.insert(s.auditLogs).values({ actorEmail: "a@t.test", action: "test" });
  await assert.rejects(Promise.resolve(db.update(s.auditLogs).set({ action: "forged" })));
  await assert.rejects(Promise.resolve(db.delete(s.auditLogs)));
  await assert.rejects(Promise.resolve(db.delete(s.ledgerEntries)));

  const role = "marketly_app_test";
  const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  await grantAppRole(owner, role, "TestOnlyPassword1234");
  const url = new URL(process.env.DATABASE_URL!);
  url.username = role;
  url.password = "TestOnlyPassword1234";
  const app = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    assert.ok((await app`select count(*) from products`).length);
    await app`insert into audit_logs (actor_email, action) values ('a@t.test', 'by app')`;
    for (const statement of ["drop table products", "create table sneaky (id int)", "truncate orders cascade", "alter table audit_logs disable trigger all", "delete from audit_logs", "update ledger_entries set amount_cents = 1"]) {
      await assert.rejects(app.unsafe(statement), /permission denied|must be owner/, statement);
    }
  } finally {
    await app.end();
    await owner.unsafe(`drop owned by ${role}; drop role ${role}`);
    await owner.end();
  }
});

const customer = async (tag: string) =>
  (await db.insert(s.users).values({ email: `${tag}@t.test`, name: tag, passwordHash: "x" }).returning())[0];
const pay = async (made: Awaited<ReturnType<typeof place>>) =>
  orders.markPaid(made.reference, { amountCents: made.order.totalCents, currency: made.order.currency });
const orderRow = async (id: string) => (await db.select().from(s.orders).where(eq(s.orders.id, id)))[0];

test("affiliates earn on delivery, never on their own orders, and lose it on refund", async () => {
  await db.update(s.products).set({ stock: 20, status: "active" }).where(eq(s.products.id, productId));
  const sharer = await customer("sharer");
  const [aff] = await db.insert(s.affiliates).values({ userId: sharer.id, code: "SHAREABC", status: "approved", channel: "c", about: "a" }).returning();
  const buy = (email: string) => orders.createOrder({ userId: null, email, shipping, lines: [{ productId, quantity: 1 }], refCode: "SHAREABC" });

  assert.equal((await orderRow((await buy("sharer@t.test")).order.id)).affiliateId, null);

  const made = await buy("friend@t.test");
  assert.equal((await orderRow(made.order.id)).affiliateCommissionCents, 250); // 5% of 50.00
  await pay(made);
  assert.equal(await affiliate.affiliateBalance(aff.id), 0);
  const [f] = await db.select().from(s.fulfillments).where(eq(s.fulfillments.orderId, made.order.id));
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "shipped" });
  await orders.advanceFulfillment({ fulfillmentId: f.id, status: "delivered" });
  assert.equal(await affiliate.affiliateBalance(aff.id), 250);
  await orders.refundOrder(made.order.id);
  assert.equal(await affiliate.affiliateBalance(aff.id), 0);
  await assert.rejects(Promise.resolve(db.delete(s.affiliateLedger)));
});

test("a quiz voucher is issued once and only works for its own email", async () => {
  await db.update(s.products).set({ stock: 20 }).where(eq(s.products.id, productId));
  await leadLib.saveLead({ email: "lead@t.test", perk: "discount", answers: [] });
  const first = await leadLib.rewardLead("lead@t.test");
  const again = await leadLib.rewardLead("lead@t.test");
  assert.equal(first!.code, again!.code);
  await assert.rejects(place(1, first!.code), /different email/);
  const mine = await orders.createOrder({ userId: null, email: "lead@t.test", shipping, lines: [{ productId, quantity: 1 }], couponCode: first!.code });
  assert.equal(mine.order.discountCents, 250);
});

test("campaigns reach only confirmed subscribers and cannot be sent twice", async () => {
  await db.delete(s.newsletter);
  await db.insert(s.newsletter).values([
    { email: "yes@t.test", confirmedAt: new Date() },
    { email: "unconfirmed@t.test" },
    { email: "gone@t.test", confirmedAt: new Date(), unsubscribedAt: new Date() },
  ]);
  const [c] = await db.insert(s.campaigns).values({ name: "n", subject: "s", heading: "h", body: "hello there", productIds: [productId] }).returning();
  assert.equal(await campaignLib.queueCampaign(c.id), 1);
  assert.equal(await campaignLib.queueCampaign(c.id), null);
  assert.equal(await campaignLib.processCampaigns(), 1);
  assert.equal(await campaignLib.processCampaigns(), 0);
});

test("erasing a person removes their details but keeps the accounting records", async () => {
  await db.update(s.products).set({ stock: 20 }).where(eq(s.products.id, productId));
  const person = await customer("leaver");
  await db.insert(s.addresses).values({ userId: person.id, ...shipping });
  await db.insert(s.newsletter).values({ email: person.email, confirmedAt: new Date() });
  const made = await orders.createOrder({ userId: person.id, email: person.email, shipping, lines: [{ productId, quantity: 1 }] });
  await assert.rejects(privacy.erasePerson(person.email), /still in progress/);
  await orders.releaseOrder(made.order.id);
  await privacy.erasePerson(person.email);
  const kept = await orderRow(made.order.id);
  assert.equal(kept.email, "erased@deleted.invalid");
  assert.equal(kept.shipping.line1, "");
  assert.equal((await db.select().from(s.addresses).where(eq(s.addresses.userId, person.id))).length, 0);
  assert.equal((await db.select().from(s.newsletter).where(eq(s.newsletter.email, person.email))).length, 0);
  assert.equal((await db.select().from(s.users).where(eq(s.users.id, person.id)))[0].name, "Deleted user");
  await assert.rejects(privacy.erasePerson("a@t.test"), /Seller and staff/);

  // Signing up with someone else's address and deleting must not touch their guest records.
  const guest = await orders.createOrder({ userId: null, email: "victim@t.test", shipping, lines: [{ productId, quantity: 1 }] });
  await orders.releaseOrder(guest.order.id);
  await customer("victim");
  await privacy.erasePerson("victim@t.test", false);
  assert.equal((await orderRow(guest.order.id)).email, "victim@t.test");
});

test("an order with options reserves that option's stock and charges its price", async () => {
  const [base] = await db.select().from(s.products).where(eq(s.products.id, productId));
  const [p] = await db.insert(s.products).values({
    vendorId: base.vendorId, categoryId: base.categoryId, name: "Shirt", slug: "shirt", description: "A test shirt",
    priceCents: 2000, stock: 3, status: "active", optionNames: ["Size"], warrantyMonths: 6,
  }).returning();
  const [m, l] = await db.insert(s.productVariants).values([
    { productId: p.id, label: "M", values: ["M"], stock: 2 },
    { productId: p.id, label: "L", values: ["L"], stock: 1, extraCents: 500 },
  ]).returning();
  const left = async () => ({
    product: (await db.select().from(s.products).where(eq(s.products.id, p.id)))[0].stock,
    l: (await db.select().from(s.productVariants).where(eq(s.productVariants.id, l.id)))[0].stock,
  });
  const buy = (variantId: string | null, quantity = 1, id = p.id) =>
    orders.createOrder({ userId: null, email: "g@t.test", shipping, lines: [{ productId: id, variantId, quantity }] });

  await assert.rejects(buy(null), /Choose the size/);
  await assert.rejects(buy(l.id, 2), /Not enough stock/); // the product has 3, but only 1 in this size
  await assert.rejects(buy(m.id, 1, productId), /has changed/); // an option from another product
  assert.deepEqual(await left(), { product: 3, l: 1 });

  const { order } = await buy(l.id);
  assert.equal(order.subtotalCents, 2500);
  const [item] = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order.id));
  assert.equal(item.name, "Shirt (L)");
  assert.equal(item.warrantyMonths, 6);
  assert.deepEqual(await left(), { product: 2, l: 0 });

  await orders.releaseOrder(order.id);
  assert.deepEqual(await left(), { product: 3, l: 1 });
});

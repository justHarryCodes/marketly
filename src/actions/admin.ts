"use server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import {
  ads, dealItems, deals,
  authTokens, banners, categories, coupons, customerNotes, ledgerEntries, orders, payouts, products, returnRequests,
  reviews, settings, ticketMessages, tickets, users, vendorApplications, vendors,
} from "@/db/schema";
import { AD_SLOTS, SLOT_KEYS } from "@/lib/ad-slots";
import { audit } from "@/lib/audit";
import { requireAdminChange, requireStaffChange } from "@/lib/auth";
import { bustCache } from "@/lib/cache";
import { categoryTree } from "@/lib/catalog";
import { randomToken, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import {
  checkbox, email, fileBytes, optional, parse, password, run, text, UserError, uuid, type FormState,
} from "@/lib/forms";
import { sendMail } from "@/lib/mail";
import { parseRates } from "@/lib/currency";
import { toCents } from "@/lib/money";
import { advanceFulfillment, refundOrder, refundReturn, releaseOrder } from "@/lib/orders";
import { hashPassword } from "@/lib/password";
import { saveProduct } from "@/lib/product-save";
import { SETTING_DEFAULTS } from "@/lib/settings";
import { revokeSessions } from "@/lib/session";
import { saveImage } from "@/lib/storage";
import { slugify } from "@/lib/util";

const refresh = () => { revalidatePath("/", "layout"); void bustCache(); };
const cents = z.string().transform((v) => toCents(v || "0")).pipe(z.number("is not a number").int().min(0).max(100_000_000));

// ---------- Vendor applications ----------
async function issueInvite(applicationId: string, to: string, name: string) {
  const token = randomToken();
  // Only one live invite per application.
  await db.delete(authTokens).where(and(eq(authTokens.applicationId, applicationId), isNull(authTokens.usedAt)));
  await db.insert(authTokens).values({
    tokenHash: sha256(token), purpose: "vendor_invite", applicationId, expiresAt: new Date(Date.now() + 7 * 86_400_000),
  });
  const link = `${env.appUrl}/sell/invite?token=${token}`;
  await sendMail(to, "Your seller application is approved",
    `Hi ${name},\n\nCreate your seller account with this single-use link (valid for 7 days):\n${link}`);
  return link;
}

export async function reviewApplication(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      id: uuid, decision: z.enum(["approve", "reject", "reinvite"]), requiresKyc: checkbox, note: optional(500),
    }), form);
    const [app] = await db.select().from(vendorApplications).where(eq(vendorApplications.id, data.id));
    if (!app) throw new UserError("Application not found.");

    if (data.decision === "reinvite") {
      if (app.status !== "approved") throw new UserError("Only approved applications can be re-invited.");
      const [vendor] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.applicationId, app.id));
      if (vendor) throw new UserError("This seller already created their account.");
    } else {
      const status = data.decision === "approve" ? "approved" : "rejected";
      const changed = await db.update(vendorApplications)
        .set({ status, requiresKyc: data.requiresKyc, reviewNote: data.note ?? null, reviewedBy: admin.id, reviewedAt: new Date() })
        .where(and(eq(vendorApplications.id, app.id), eq(vendorApplications.status, "pending")))
        .returning();
      if (changed.length === 0) throw new UserError("This application was already reviewed.");
    }
    await audit(admin, `application.${data.decision}`, app.id, { business: app.businessName, requiresKyc: data.requiresKyc });
    refresh();
    if (data.decision === "reject") {
      await sendMail(app.email, "Your seller application", `Hi ${app.contactName},\n\nWe are unable to approve your application at this time.`);
      return { ok: "Application rejected." };
    }
    const link = await issueInvite(app.id, app.email, app.contactName);
    return { ok: "Invitation emailed. You can also copy the link (shown once):", link };
  });
}

// ---------- Vendors ----------
export async function updateVendor(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      id: uuid,
      status: z.enum(["active", "suspended"]),
      kycStatus: z.enum(["not_required", "required", "submitted", "verified", "rejected"]),
      kycNote: optional(500),
      commission: optional(10).transform((v) => (v === undefined ? null : Math.round(Number(v) * 100)))
        .pipe(z.number("is not a number").int().min(0).max(5000).nullable()),
    }), form);
    const [before] = await db.select().from(vendors).where(eq(vendors.id, data.id));
    if (!before) throw new UserError("Vendor not found.");
    if (data.commission !== before.commissionBps && admin.role !== "admin") throw new UserError("Only admins can change commission.");
    await db.update(vendors).set({
      status: data.status, kycStatus: data.kycStatus, kycNote: data.kycNote ?? null, commissionBps: data.commission,
    }).where(eq(vendors.id, data.id));
    if (data.status === "suspended") await revokeSessions(before.ownerId);
    await audit(admin, "vendor.update", data.id, { status: data.status, kyc: data.kycStatus, commission: data.commission });
    refresh();
    return { ok: "Vendor updated." };
  });
}

// ---------- Categories ----------
export async function saveCategory(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), name: text(2, 60), parentId: optional().pipe(uuid.optional()),
      description: optional(300), sortOrder: z.coerce.number().int().min(0).max(9999).default(0), active: checkbox,
    }), form);
    const all = await db.select().from(categories);
    // Refuse cycles in the category tree.
    for (let p = data.parentId, i = 0; p && i <= all.length; i++) {
      if (p === data.id) throw new UserError("A category cannot be inside itself.");
      p = all.find((c) => c.id === p)?.parentId ?? undefined;
    }
    const [image] = await fileBytes(form, "image");
    const values = {
      name: data.name, parentId: data.parentId ?? null, description: data.description ?? "",
      sortOrder: data.sortOrder, active: data.active,
      ...(image ? { imageKey: await saveImage(image, "categories") } : {}),
    };
    if (data.id) await db.update(categories).set(values).where(eq(categories.id, data.id));
    else {
      let slug = slugify(data.name);
      if (all.some((c) => c.slug === slug)) slug = `${slug}-${all.length + 1}`;
      await db.insert(categories).values({ ...values, slug });
    }
    await audit(admin, data.id ? "category.update" : "category.create", data.id, { name: data.name });
    refresh();
    redirect("/admin/categories?saved=1");
  });
}

export async function deleteCategory(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const { id } = parse(z.object({ id: uuid }), form);
    const [used] = await db.select({ id: products.id }).from(products).where(eq(products.categoryId, id)).limit(1);
    if (used) throw new UserError("Move or delete its products first, or just untick Active.");
    await db.delete(categories).where(eq(categories.id, id));
    await audit(admin, "category.delete", id);
    refresh();
    redirect("/admin/categories?saved=1");
  });
}

// ---------- Products ----------
export async function adminSaveProduct(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const { vendorId } = parse(z.object({ vendorId: uuid }), form);
    const [vendor] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, vendorId));
    if (!vendor) throw new UserError("Choose a seller.");
    const draft = form.get("draft") === "on";
    const id = await saveProduct(form, vendorId, () => (draft ? "draft" : "active"));
    await audit(admin, "product.save", id);
    refresh();
    redirect("/admin/products?saved=1");
  });
}

export async function moderateProduct(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      id: uuid, decision: z.enum(["approve", "reject", "archive", "feature", "unfeature"]), reason: optional(300),
    }), form);
    const [row] = await db.select({ kyc: vendors.kycStatus }).from(products)
      .innerJoin(vendors, eq(vendors.id, products.vendorId)).where(eq(products.id, data.id));
    if (!row) throw new UserError("Product not found.");
    if (data.decision === "approve" && row.kyc !== "not_required" && row.kyc !== "verified") {
      throw new UserError("This seller still needs ID verification.");
    }
    const patch = {
      approve: { status: "active" as const, rejectionReason: null },
      reject: { status: "rejected" as const, rejectionReason: data.reason ?? "Did not meet listing guidelines." },
      archive: { status: "archived" as const },
      feature: { featured: true },
      unfeature: { featured: false },
    }[data.decision];
    await db.update(products).set(patch).where(eq(products.id, data.id));
    await audit(admin, `product.${data.decision}`, data.id);
    refresh();
    return { ok: "Done." };
  });
}

// ---------- Orders, returns, payouts ----------
export async function adminFulfill(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      fulfillmentId: uuid, status: z.enum(["processing", "shipped", "delivered"]), tracking: optional(100),
    }), form);
    await advanceFulfillment(data);
    await audit(admin, `fulfillment.${data.status}`, data.fulfillmentId);
    refresh();
    return { ok: "Shipment updated." };
  });
}

export async function adminOrderAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requireStaffChange();
    const data = parse(z.object({ id: uuid, intent: z.enum(["refund", "cancel", "note"]), note: optional(1000) }), form);
    const admin = data.intent === "refund" ? await requireAdminChange() : await requireStaffChange();
    if (data.intent === "refund") await refundOrder(data.id);
    else if (data.intent === "cancel") await releaseOrder(data.id);
    else await db.update(orders).set({ adminNote: data.note ?? null }).where(eq(orders.id, data.id));
    await audit(admin, `order.${data.intent}`, data.id);
    refresh();
    return { ok: data.intent === "refund" ? "Order refunded." : data.intent === "cancel" ? "Unpaid order cancelled." : "Note saved." };
  });
}

export async function resolveReturn(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    await requireStaffChange();
    const data = parse(z.object({ id: uuid, decision: z.enum(["approve", "reject", "refund"]), note: optional(500) }), form);
    const admin = data.decision === "refund" ? await requireAdminChange() : await requireStaffChange();
    if (data.decision === "refund") await refundReturn(data.id);
    else {
      const changed = await db.update(returnRequests)
        .set({ status: data.decision === "approve" ? "approved" : "rejected", adminNote: data.note ?? null })
        .where(and(eq(returnRequests.id, data.id), eq(returnRequests.status, "requested")))
        .returning();
      if (changed.length === 0) throw new UserError("This return was already handled.");
    }
    await audit(admin, `return.${data.decision}`, data.id);
    refresh();
    return { ok: "Return updated." };
  });
}

export async function resolvePayout(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ id: uuid, decision: z.enum(["paid", "rejected"]), reference: optional(100) }), form);
    if (data.decision === "paid" && !data.reference) throw new UserError("Enter the bank transfer reference.");
    await db.transaction(async (tx) => {
      const [p] = await tx.update(payouts)
        .set({ status: data.decision, reference: data.reference ?? null, resolvedAt: new Date() })
        .where(and(eq(payouts.id, data.id), eq(payouts.status, "requested")))
        .returning();
      if (!p) throw new UserError("This payout was already handled.");
      if (data.decision === "rejected") {
        await tx.insert(ledgerEntries).values({ vendorId: p.vendorId, kind: "payout_reversal", amountCents: p.amountCents, refId: p.id });
      }
    });
    await audit(admin, `payout.${data.decision}`, data.id, { reference: data.reference });
    refresh();
    return { ok: "Payout updated." };
  });
}

// ---------- CRM: customers & support ----------
export async function updateCustomer(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({ id: uuid, intent: z.enum(["suspend", "activate", "note", "tags"]), note: optional(2000), tags: optional(200) }), form);
    const [target] = await db.select().from(users).where(eq(users.id, data.id));
    if (!target) throw new UserError("Customer not found.");
    if (data.intent === "note") {
      if (!data.note) throw new UserError("Write a note first.");
      await db.insert(customerNotes).values({ userId: target.id, authorId: admin.id, body: data.note });
    } else if (data.intent === "tags") {
      const tags = [...new Set((data.tags ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 10);
      await db.update(users).set({ tags }).where(eq(users.id, target.id));
    } else {
      if (target.id === admin.id) throw new UserError("You cannot suspend yourself.");
      if ((target.role === "admin" || target.role === "staff") && admin.role !== "admin") throw new UserError("Only admins can manage staff.");
      await db.update(users).set({ status: data.intent === "suspend" ? "suspended" : "active" }).where(eq(users.id, target.id));
      if (data.intent === "suspend") await revokeSessions(target.id);
    }
    await audit(admin, `customer.${data.intent}`, target.id);
    refresh();
    return { ok: "Saved." };
  });
}

export async function replyTicket(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({ id: uuid, body: optional(3000), status: z.enum(["open", "pending", "closed"]) }), form);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, data.id));
    if (!ticket) throw new UserError("Ticket not found.");
    if (data.body) {
      await db.insert(ticketMessages).values({ ticketId: ticket.id, fromStaff: true, body: data.body });
      await sendMail(ticket.email, `Re: ${ticket.subject}`, data.body);
    }
    await db.update(tickets).set({ status: data.status, updatedAt: new Date() }).where(eq(tickets.id, ticket.id));
    await audit(admin, "ticket.reply", ticket.id, { status: data.status });
    refresh();
    return { ok: data.body ? "Reply sent." : "Status updated." };
  });
}

// ---------- Marketing ----------
export async function saveCoupon(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "use 3-30 letters or numbers"),
      kind: z.enum(["percent", "amount", "shipping"]), value: optional(12), minSpend: cents,
      maxUses: optional(9).transform((v) => (v ? Number(v) : null)).pipe(z.number().int().min(1).nullable()),
      expiresAt: optional(10).transform((v) => (v ? new Date(`${v}T23:59:59Z`) : null)),
      isPublic: checkbox,
    }), form);
    const raw = Number(data.value ?? 0);
    const value = data.kind === "percent" ? Math.round(raw) : data.kind === "amount" ? toCents(raw) : 0;
    if (data.kind === "percent" && !(value >= 1 && value <= 90)) throw new UserError("Percentage must be between 1 and 90.");
    if (data.kind === "amount" && !(value > 0)) throw new UserError("Enter a discount amount.");
    const [added] = await db.insert(coupons).values({
      code: data.code, kind: data.kind, value, minSpendCents: data.minSpend, maxUses: data.maxUses, expiresAt: data.expiresAt, isPublic: data.isPublic,
    }).onConflictDoNothing().returning();
    if (!added) throw new UserError("That code already exists.");
    await audit(admin, "coupon.create", added.id, { code: data.code });
    refresh();
    return { ok: "Coupon created." };
  });
}

export async function toggleCoupon(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.update(coupons).set({ active: sql`not ${coupons.active}` }).where(eq(coupons.id, id));
  await audit(admin, "coupon.toggle", id);
  refresh();
}

export async function saveBanner(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), eyebrow: optional(60), title: text(3, 100), subtitle: optional(200),
      ctaLabel: text(2, 30), href: z.string().trim().regex(/^\/(?![/\\])\S*$/, "must be a path on this site, like /deals"),
      placement: z.enum(["hero", "promo"]), sortOrder: z.coerce.number().int().min(0).max(999).default(0), active: checkbox,
    }), form);
    const [image] = await fileBytes(form, "image");
    const values = {
      eyebrow: data.eyebrow ?? "", title: data.title, subtitle: data.subtitle ?? "", ctaLabel: data.ctaLabel,
      href: data.href, placement: data.placement, sortOrder: data.sortOrder, active: data.active,
      ...(image ? { imageKey: await saveImage(image, "banners") } : {}),
    };
    if (data.id) await db.update(banners).set(values).where(eq(banners.id, data.id));
    else await db.insert(banners).values(values);
    await audit(admin, "banner.save", data.id, { title: data.title });
    refresh();
    return { ok: "Banner saved." };
  });
}

export async function deleteBanner(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.delete(banners).where(eq(banners.id, id));
  await audit(admin, "banner.delete", id);
  refresh();
}

export async function toggleReview(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.transaction(async (tx) => {
    const [review] = await tx.select().from(reviews).where(eq(reviews.id, id)).for("update");
    if (!review) return;
    const hide = review.status === "published";
    const sign = hide ? -1 : 1;
    await tx.update(reviews).set({ status: hide ? "hidden" : "published" }).where(eq(reviews.id, id));
    await tx.update(products).set({
      ratingSum: sql`${products.ratingSum} + ${sign * review.rating}`,
      ratingCount: sql`${products.ratingCount} + ${sign}`,
    }).where(eq(products.id, review.productId));
  });
  await audit(admin, "review.toggle", id);
  refresh();
}

// ---------- Settings & staff (admins only) ----------
export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({
      storeName: text(2, 40), tagline: text(2, 120), supportEmail: email,
      shippingFee: cents, freeShipping: cents,
      commission: z.coerce.number().min(0).max(50), productApproval: checkbox, currencyRates: optional(400),
    }), form);
    const values: Partial<Record<keyof typeof SETTING_DEFAULTS, string>> = {
      store_name: data.storeName, tagline: data.tagline, support_email: data.supportEmail,
      shipping_fee_cents: String(data.shippingFee), free_shipping_cents: String(data.freeShipping),
      commission_bps: String(Math.round(data.commission * 100)), product_approval: String(data.productApproval),
      currency_rates: parseRates(data.currencyRates).map((c) => `${c.code}=${c.rate}`).join(","),
    };
    for (const [key, value] of Object.entries(values)) {
      await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    }
    await audit(admin, "settings.update", undefined, values);
    refresh();
    return { ok: "Settings saved." };
  });
}

export async function addStaff(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ name: text(2, 80), email, password, role: z.enum(["staff", "admin"]) }), form);
    const [user] = await db.insert(users)
      .values({ name: data.name, email: data.email, role: data.role, passwordHash: await hashPassword(data.password) })
      .onConflictDoNothing().returning();
    if (!user) throw new UserError("That email already has an account.");
    await audit(admin, "staff.create", user.id, { email: data.email, role: data.role });
    refresh();
    return { ok: "Account created. They set up two-factor authentication at first sign-in." };
  });
}

export async function manageStaff(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ id: uuid, intent: z.enum(["suspend", "activate", "reset2fa"]) }), form);
    if (data.id === admin.id) throw new UserError("Ask another admin to change your own account.");
    const patch = data.intent === "reset2fa"
      ? { totpEnabled: false, totpSecret: null, totpLastStep: null }
      : { status: data.intent === "suspend" ? ("suspended" as const) : ("active" as const) };
    await db.update(users).set(patch).where(eq(users.id, data.id));
    await revokeSessions(data.id);
    await audit(admin, `staff.${data.intent}`, data.id);
    refresh();
    return { ok: "Updated." };
  });
}

/** Shows or hides a coupon on customers' Vouchers page. */
export async function toggleCouponListing(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.update(coupons).set({ isPublic: sql`not ${coupons.isPublic}` }).where(eq(coupons.id, id));
  await audit(admin, "coupon.listing", id);
  refresh();
}

// ---------- Ads ----------
export async function saveAd(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireStaffChange();
    const day = (end: boolean) => optional(10).transform((v) => (v ? new Date(`${v}T${end ? "23:59:59" : "00:00:00"}Z`) : null)).pipe(z.date().nullable());
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), name: text(3, 80), slot: z.enum(SLOT_KEYS),
      title: optional(90), subtitle: optional(160), ctaLabel: optional(24),
      href: optional(200).pipe(z.string().regex(/^\/(?![/\\])\S*$/, "must be a path on this site, like /deals").optional()),
      product: optional(200), startsAt: day(false), endsAt: day(true),
      priority: z.coerce.number().int().min(0).max(100).default(0), active: checkbox,
    }), form);
    if (data.startsAt && data.endsAt && data.endsAt < data.startsAt) throw new UserError("The end date is before the start date.");

    const kind = AD_SLOTS[data.slot].kind;
    let productId: string | null = null;
    if (kind === "product") {
      const slug = data.product?.replace(/^.*\/p\//, "").split(/[/?#]/)[0];
      const [found] = slug ? await db.select({ id: products.id }).from(products).where(and(eq(products.slug, slug), eq(products.status, "active"))) : [];
      if (!found) throw new UserError("Choose a live product: paste its page link or pick it from the list.");
      productId = found.id;
    } else if (!data.title || !data.href) {
      throw new UserError("A banner needs a headline and a link.");
    }

    const [image] = await fileBytes(form, "image");
    const values = {
      name: data.name, slot: data.slot, title: data.title ?? "", subtitle: data.subtitle ?? "", ctaLabel: data.ctaLabel ?? "Shop now",
      href: data.href ?? "/", productId, startsAt: data.startsAt, endsAt: data.endsAt, priority: data.priority, active: data.active,
      ...(image ? { imageKey: await saveImage(image, "banners") } : {}),
    };
    if (data.id) await db.update(ads).set(values).where(eq(ads.id, data.id));
    else await db.insert(ads).values(values);
    await audit(admin, "ad.save", data.id, { name: data.name, slot: data.slot });
    refresh();
    return { ok: "Campaign saved." };
  });
}

export async function toggleAd(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.update(ads).set({ active: sql`not ${ads.active}` }).where(eq(ads.id, id));
  await audit(admin, "ad.toggle", id);
  refresh();
}

export async function deleteAd(form: FormData) {
  const admin = await requireStaffChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.delete(ads).where(eq(ads.id, id));
  await audit(admin, "ad.delete", id);
  refresh();
}

// ---------- Black Friday and other sales (admins only: sale prices change what sellers earn) ----------
const moment = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, "choose a date and time").transform((v) => new Date(`${v}:00Z`)).pipe(z.date("is not a real date"));
const percent = z.coerce.number().int().min(1, "must be 1 to 90").max(90, "must be 1 to 90");
const salePrice = (normal: number, off: number) => Math.max(1, Math.round((normal * (100 - off)) / 100));

export async function saveDeal(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({
      id: optional().pipe(uuid.optional()), name: text(3, 80), label: text(2, 24), startsAt: moment, endsAt: moment, active: checkbox,
    }), form);
    if (data.endsAt <= data.startsAt) throw new UserError("The sale must end after it starts.");
    const values = { name: data.name, label: data.label, startsAt: data.startsAt, endsAt: data.endsAt, active: data.active };
    if (data.id) await db.update(deals).set(values).where(eq(deals.id, data.id));
    else await db.insert(deals).values(values);
    await audit(admin, "deal.save", data.id, values);
    refresh();
    return { ok: "Sale saved." };
  });
}

export async function addDealProduct(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ dealId: uuid, product: text(2, 200), price: optional(12), off: optional(3) }), form);
    if (data.price && data.off) throw new UserError("Enter a sale price or a percentage, not both.");
    const slug = data.product.replace(/^.*\/p\//, "").split(/[/?#]/)[0];
    const [product] = await db.select({ id: products.id, priceCents: products.priceCents }).from(products)
      .where(and(eq(products.slug, slug), eq(products.status, "active")));
    if (!product) throw new UserError("Choose a live product from the list.");
    const price = data.price ? toCents(data.price) : data.off ? salePrice(product.priceCents, percent.parse(data.off)) : null;
    if (price !== null && !(price > 0 && price < product.priceCents)) throw new UserError("The sale price must be above zero and below the normal price.");
    await db.insert(dealItems).values({ dealId: data.dealId, productId: product.id, priceCents: price })
      .onConflictDoUpdate({ target: [dealItems.dealId, dealItems.productId], set: { priceCents: price } });
    await audit(admin, "deal.product", data.dealId, { productId: product.id, priceCents: price });
    refresh();
    return { ok: "Product added to the sale." };
  });
}

export async function addDealCategory(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const admin = await requireAdminChange();
    const data = parse(z.object({ dealId: uuid, categoryId: uuid, off: percent }), form);
    const ids = categoryTree(await db.select().from(categories), data.categoryId);
    const found = await db.select({ id: products.id, priceCents: products.priceCents }).from(products)
      .where(and(inArray(products.categoryId, ids), eq(products.status, "active"))).limit(500);
    if (!found.length) throw new UserError("That category has no live products.");
    await db.insert(dealItems)
      .values(found.map((p) => ({ dealId: data.dealId, productId: p.id, priceCents: salePrice(p.priceCents, data.off) })))
      .onConflictDoNothing(); // products already shortlisted keep the price chosen for them
    await audit(admin, "deal.category", data.dealId, { categoryId: data.categoryId, off: data.off, products: found.length });
    refresh();
    return { ok: `${found.length} products checked and added.` };
  });
}

export async function removeDealProduct(form: FormData) {
  const admin = await requireAdminChange();
  const data = parse(z.object({ dealId: uuid, productId: uuid }), form);
  await db.delete(dealItems).where(and(eq(dealItems.dealId, data.dealId), eq(dealItems.productId, data.productId)));
  await audit(admin, "deal.remove", data.dealId, { productId: data.productId });
  refresh();
}

export async function deleteDeal(form: FormData) {
  const admin = await requireAdminChange();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.delete(deals).where(eq(deals.id, id));
  await audit(admin, "deal.delete", id);
  refresh();
}

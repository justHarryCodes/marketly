"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { bustCache } from "@/lib/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { kycDocuments, ledgerEntries, payouts, products, vendors } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { fileBytes, optional, parse, run, text, UserError, uuid, type FormState } from "@/lib/forms";
import { toCents } from "@/lib/money";
import { advanceFulfillment, vendorBalance } from "@/lib/orders";
import { verifyPassword } from "@/lib/password";
import { saveProduct } from "@/lib/product-save";
import { rateLimit } from "@/lib/request";
import { getSettings } from "@/lib/settings";
import { saveDocument, saveImage } from "@/lib/storage";

// Every action re-derives the tenant from the session. IDs from the form are never trusted alone.
async function activeVendor() {
  const ctx = await requireVendor();
  if (ctx.vendor.status !== "active") throw new UserError("Your store is suspended. Contact support.");
  return ctx;
}

const verified = (kyc: string) => kyc === "not_required" || kyc === "verified";

export async function vendorSaveProduct(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { vendor } = await activeVendor();
    await rateLimit("product-save", vendor.id, 60, 3600);
    const { productApproval } = await getSettings();
    const draft = form.get("draft") === "on";
    await saveProduct(form, vendor.id, (existing, changed) => {
      if (draft) return "draft";
      if (!verified(vendor.kycStatus)) return "pending";
      if (existing?.status === "active" && !changed) return "active";
      return productApproval ? "pending" : "active";
    });
    revalidatePath("/", "layout");
    await bustCache();
    redirect("/vendor/products?saved=1");
  });
}

export async function vendorArchiveProduct(form: FormData) {
  const { vendor } = await activeVendor();
  const { id } = parse(z.object({ id: uuid }), form);
  await db.update(products).set({ status: "archived" }).where(and(eq(products.id, id), eq(products.vendorId, vendor.id)));
  revalidatePath("/", "layout");
    await bustCache();
}

export async function vendorFulfill(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { vendor } = await activeVendor();
    // Delivery releases earnings, so only marketplace staff can confirm it.
    const data = parse(z.object({ fulfillmentId: uuid, status: z.enum(["processing", "shipped"]), tracking: optional(100) }), form);
    await advanceFulfillment({ ...data, vendorId: vendor.id });
    revalidatePath("/vendor", "layout");
    return { ok: "Shipment updated." };
  });
}

export async function vendorSubmitKyc(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { vendor } = await activeVendor();
    await rateLimit("kyc", vendor.id, 10, 3600);
    if (vendor.kycStatus === "verified") throw new UserError("You are already verified.");
    const data = parse(z.object({ docType: z.enum(["national_id", "passport", "drivers_license", "business_registration", "proof_of_address"]) }), form);
    const [file] = await fileBytes(form, "document");
    if (!file) throw new UserError("Choose a file to upload.");
    const existing = await db.select({ id: kycDocuments.id }).from(kycDocuments).where(eq(kycDocuments.vendorId, vendor.id));
    if (existing.length >= 10) throw new UserError("Document limit reached. Contact support.");
    const saved = await saveDocument(file, vendor.id);
    await db.insert(kycDocuments).values({ vendorId: vendor.id, docType: data.docType, storageKey: saved.key, mimeType: saved.mime });
    // A voluntary upload must not block a seller who was never asked to verify.
    if (vendor.kycStatus !== "not_required") {
      await db.update(vendors).set({ kycStatus: "submitted", kycNote: null }).where(eq(vendors.id, vendor.id));
    }
    revalidatePath("/vendor", "layout");
    return { ok: "Document uploaded securely. We will review it shortly." };
  });
}

export async function vendorSaveStore(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { vendor } = await activeVendor();
    const data = parse(z.object({ name: text(2, 100), description: text(10, 2000) }), form);
    const [logo] = await fileBytes(form, "logo");
    await db.update(vendors)
      .set({ ...data, ...(logo ? { logoKey: await saveImage(logo, "logos") } : {}) })
      .where(eq(vendors.id, vendor.id));
    revalidatePath("/", "layout");
    await bustCache();
    return { ok: "Store updated." };
  });
}

export async function vendorSavePayoutDetails(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { user, vendor } = await activeVendor();
    await rateLimit("password-check", user.id, 8, 900);
    const data = parse(z.object({ details: text(10, 500), current: z.string().min(1).max(128) }), form);
    // Re-authenticate: changing where money goes is the highest-value action a seller has.
    if (!(await verifyPassword(user.passwordHash, data.current))) throw new UserError("Password is not correct.");
    await db.update(vendors).set({ payoutDetails: encrypt(data.details) }).where(eq(vendors.id, vendor.id));
    revalidatePath("/vendor/payouts");
    return { ok: "Payout details saved (encrypted)." };
  });
}

export async function vendorRequestPayout(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const { vendor } = await activeVendor();
    if (!verified(vendor.kycStatus)) throw new UserError("Complete ID verification before requesting a payout.");
    if (!vendor.payoutDetails) throw new UserError("Add your payout details first.");
    const { amount } = parse(z.object({ amount: z.string().transform(toCents).pipe(z.number().int().min(100, "must be at least 1.00")) }), form);
    await db.transaction(async (tx) => {
      // Row lock serialises concurrent requests so the balance cannot be spent twice.
      await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, vendor.id)).for("update");
      if (amount > (await vendorBalance(vendor.id, tx))) throw new UserError("That is more than your available balance.");
      const [p] = await tx.insert(payouts).values({ vendorId: vendor.id, amountCents: amount }).returning();
      await tx.insert(ledgerEntries).values({ vendorId: vendor.id, kind: "payout", amountCents: -amount, refId: p.id });
    });
    revalidatePath("/vendor/payouts");
    return { ok: "Payout requested." };
  });
}

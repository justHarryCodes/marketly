import "server-only";
import { and, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { categories, productVariants, products } from "../db/schema";
import { randomToken } from "./crypto";
import { fileBytes, optional, parse, text, UserError, uuid } from "./forms";
import { MAX_PRODUCT_IMAGES } from "./images";
import { toCents } from "./money";
import { parseSpecs } from "./specs";
import { saveImage } from "./storage";
import { slugify } from "./util";
import { parseVariants } from "./variants";

const price = z.string().transform(toCents).pipe(z.number("is not a number").int().min(1, "must be above zero").max(100_000_000));

const productSchema = z.object({
  id: optional().pipe(uuid.optional()),
  name: text(3, 150),
  brand: optional(80),
  categoryId: uuid,
  description: text(10, 5000),
  specs: optional(3000).transform(parseSpecs),
  price,
  compareAt: optional().transform((v) => (v ? toCents(v) : null)).pipe(z.number().int().min(1).nullable()),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  variants: z.string().max(12_000).optional(),
  warrantyMonths: z.coerce.number().int().min(0).max(120).default(0),
  warrantyTerms: optional(500),
});

/** Shared by vendor and admin screens. `vendorId` is the tenant the product belongs to. */
export async function saveProduct(form: FormData, vendorId: string, statusFor: (existing?: typeof products.$inferSelect, changed?: boolean) => typeof products.$inferSelect.status) {
  const data = parse(productSchema, form);
  const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, data.categoryId));
  if (!category) throw new UserError("Choose a category.");

  let existing: typeof products.$inferSelect | undefined;
  if (data.id) {
    [existing] = await db.select().from(products).where(and(eq(products.id, data.id), eq(products.vendorId, vendorId)));
    if (!existing) throw new UserError("Product not found.");
  }

  const { names, variants } = parseVariants(data.variants);
  const previous = existing
    ? await db.select().from(productVariants).where(and(eq(productVariants.productId, existing.id), eq(productVariants.active, true)))
    : [];

  const removed = new Set(form.getAll("removeImage").map(String));
  const kept = (existing?.images ?? []).filter((k) => !removed.has(k));
  const uploads = await fileBytes(form, "images");
  if (kept.length + uploads.length > MAX_PRODUCT_IMAGES) throw new UserError(`A product can have up to ${MAX_PRODUCT_IMAGES} images.`);
  // The chosen cover photo goes first.
  const main = String(form.get("mainImage") ?? "");
  kept.sort((a, b) => Number(b === main) - Number(a === main));
  const added: string[] = [];
  for (const bytes of uploads) added.push(await saveImage(bytes, "products"));
  const images = [...kept, ...added];
  if (images.length === 0) throw new UserError("Add at least one product image.");

  const warrantyMonths = data.warrantyMonths || null;
  const warrantyTerms = warrantyMonths ? data.warrantyTerms ?? null : null;
  const choices = (labels: string[]) => JSON.stringify([...labels].sort());

  // Changes to what shoppers see need re-approval; stock and price updates do not.
  const changed = !existing || existing.name !== data.name || existing.description !== data.description
    || existing.categoryId !== data.categoryId || added.length > 0
    || existing.warrantyMonths !== warrantyMonths || existing.warrantyTerms !== warrantyTerms
    || JSON.stringify(existing.optionNames) !== JSON.stringify(names)
    || choices(previous.map((v) => v.label)) !== choices(variants.map((v) => v.label))
    || JSON.stringify(existing.specs.map((s) => [s.name, s.value])) !== JSON.stringify(data.specs.map((s) => [s.name, s.value]));

  const values = {
    name: data.name, brand: data.brand ?? null, categoryId: data.categoryId, description: data.description,
    priceCents: data.price, compareAtCents: data.compareAt && data.compareAt > data.price ? data.compareAt : null,
    specs: data.specs, optionNames: names, warrantyMonths, warrantyTerms,
    stock: variants.length ? variants.reduce((sum, v) => sum + v.stock, 0) : data.stock, images, status: statusFor(existing, changed), updatedAt: new Date(),
  };

  return db.transaction(async (tx) => {
    let productId = existing?.id;
    if (productId) {
      await tx.update(products).set({ ...values, rejectionReason: null }).where(eq(products.id, productId));
    } else {
      const slug = `${slugify(data.name)}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
      [{ id: productId }] = await tx.insert(products).values({ ...values, slug, vendorId }).returning({ id: products.id });
    }
    // Choices are matched by their label, so carts and past orders keep pointing at the same row.
    for (const [position, v] of variants.entries()) {
      await tx.insert(productVariants).values({ ...v, productId, position })
        .onConflictDoUpdate({ target: [productVariants.productId, productVariants.label], set: { ...v, position, active: true } });
    }
    const labels = variants.map((v) => v.label);
    await tx.update(productVariants).set({ active: false, stock: 0 })
      .where(and(eq(productVariants.productId, productId), labels.length ? notInArray(productVariants.label, labels) : undefined));
    return productId;
  });
}

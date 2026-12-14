import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { productVariants, type categories, type products } from "@/db/schema";
import { mediaUrl } from "@/lib/util";
import { MAX_VARIANTS } from "@/lib/variants";
import type { FormState } from "@/lib/forms";
import { ActionForm, SubmitButton } from "./forms";
import { PhotoPicker } from "./photo-picker";
import { Check, Field, Select, TextArea } from "./ui";
import { VariantEditor } from "./variant-editor";

export function categoryOptions(all: Omit<typeof categories.$inferSelect, "createdAt">[]) {
  const walk = (parentId: string | null, depth: number): React.ReactNode[] =>
    all.filter((c) => c.parentId === parentId).flatMap((c) => [
      <option key={c.id} value={c.id}>{"— ".repeat(depth)}{c.name}</option>,
      ...(depth < 4 ? walk(c.id, depth + 1) : []),
    ]);
  return walk(null, 0);
}

export async function ProductForm({ action, product, categories: all, vendorOptions }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  product?: typeof products.$inferSelect;
  categories: Omit<typeof categories.$inferSelect, "createdAt">[];
  vendorOptions?: { id: string; name: string }[];
}) {
  const dollars = (c?: number | null) => (c ? (c / 100).toFixed(2) : "");
  // The page has already checked that this person may edit the product.
  const variants = product ? await db.select().from(productVariants)
    .where(and(eq(productVariants.productId, product.id), eq(productVariants.active, true))).orderBy(asc(productVariants.position)) : [];
  return (
    <ActionForm action={action} className="card grid max-w-3xl gap-4 sm:grid-cols-2">
      {product && <input type="hidden" name="id" value={product.id} />}
      {vendorOptions && (product ? <input type="hidden" name="vendorId" value={product.vendorId} /> : (
        <Select label="Seller" name="vendorId" required className="sm:col-span-2">
          {vendorOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </Select>
      ))}
      <Field label="Product name" name="name" required maxLength={150} defaultValue={product?.name} className="sm:col-span-2" />
      <Select label="Category" name="categoryId" required defaultValue={product?.categoryId}>{categoryOptions(all)}</Select>
      <Field label="Brand (optional)" name="brand" defaultValue={product?.brand ?? ""} />
      <Field label="Price" name="price" inputMode="decimal" required defaultValue={dollars(product?.priceCents)} />
      <Field label="Original price (optional)" name="compareAt" inputMode="decimal" defaultValue={dollars(product?.compareAtCents)} hint="Higher than the price shows a deal badge." />
      <Field label="Stock" name="stock" type="number" min={0} required defaultValue={product?.stock ?? 1} />
      <VariantEditor names={product?.optionNames ?? []} variants={variants.map((v) => ({ values: v.values, extraCents: v.extraCents, stock: v.stock }))} max={MAX_VARIANTS} />
      <Field label="Warranty in months (0 = none)" name="warrantyMonths" type="number" min={0} max={120} defaultValue={product?.warrantyMonths ?? 0} />
      <Field label="Warranty terms (optional)" name="warrantyTerms" maxLength={500} defaultValue={product?.warrantyTerms ?? ""} placeholder="What it covers and how to claim" />
      <TextArea label="Description" name="description" required maxLength={5000} defaultValue={product?.description} className="sm:col-span-2" rows={6} />
      <TextArea label="Specifications (one per line, Name: value)" name="specs" maxLength={3000} defaultValue={product?.specs.map((s) => `${s.name}: ${s.value}`).join("\n")} placeholder={["Screen size: 65 inches", "Power: 1700 W", "Material: Stainless steel"].join("\n")} className="sm:col-span-2" rows={5} />
      {!!product?.images.length && (
        <fieldset className="flex flex-wrap gap-3 sm:col-span-2">
          <legend className="mb-1 text-sm font-medium">Saved photos</legend>
          {product.images.map((key, i) => (
            <div key={key} className="grid justify-items-start gap-1 text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(key)} alt={`Photo ${i + 1}`} className="size-20 border border-line object-cover" />
              <label><input type="radio" name="mainImage" value={key} defaultChecked={i === 0} className="accent-brand" /> Main</label>
              <label><input type="checkbox" name="removeImage" value={key} className="accent-brand" /> Remove</label>
            </div>
          ))}
        </fieldset>
      )}
      <PhotoPicker existing={product?.images.length ?? 0} />
      <Check label="Save as draft (hidden from shoppers)" name="draft" defaultChecked={product?.status === "draft"} />
      <SubmitButton className="btn-primary sm:col-span-2">Save product</SubmitButton>
    </ActionForm>
  );
}

// Product options (colour, size, storage…) and warranty wording. No framework imports, so it can be tested.
import { z } from "zod";
import { text, UserError } from "./fields";
import { toCents } from "./money";

export const MAX_VARIANTS = 60;

const input = z.strictObject({
  names: z.array(text(1, 30)).max(2),
  rows: z.array(z.strictObject({
    values: z.array(text(1, 40).refine((v) => !v.includes("/"), "cannot contain /")).max(2),
    extra: z.string().max(12),
    stock: z.coerce.number().int().min(0).max(100_000),
  })).max(MAX_VARIANTS),
});

export type VariantInput = { label: string; values: string[]; extraCents: number; stock: number };

/** The editor posts its table as JSON. Everything in it is checked like any other field. */
export function parseVariants(raw: string | undefined): { names: string[]; variants: VariantInput[] } {
  const none = { names: [], variants: [] };
  if (!raw) return none;
  let json: unknown;
  try { json = JSON.parse(raw); } catch { throw new UserError("Could not read the product options."); }
  const { names, rows } = input.parse(json);
  if (!names.length && !rows.length) return none;
  if (!names.length) throw new UserError("Name the product option, for example Colour or Size.");
  if (!rows.length) throw new UserError("Add at least one choice for the product option.");
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) throw new UserError("The two option names must differ.");
  const variants = rows.map((r) => {
    if (r.values.length !== names.length) throw new UserError(`Every choice needs a ${names.join(" and a ")}.`);
    const extraCents = r.extra.trim() ? toCents(r.extra) : 0;
    if (!Number.isInteger(extraCents) || extraCents < 0 || extraCents > 100_000_000) throw new UserError("Extra price must be zero or more.");
    return { label: r.values.join(" / "), values: r.values, extraCents, stock: r.stock };
  });
  if (new Set(variants.map((v) => v.label.toLowerCase())).size !== variants.length) throw new UserError("Two choices are the same.");
  return { names, variants };
}

export const warrantyText = (months: number | null | undefined) =>
  !months ? null : months % 12 === 0 ? `${months / 12}-year warranty` : `${months}-month warranty`;

/** Carts are keyed by product, plus the variant when there is one. */
export const lineKey = (productId: string, variantId?: string | null) => (variantId ? `${productId}.${variantId}` : productId);
export function parseLineKey(key: string) {
  const [productId, variantId] = key.split(".");
  return { productId, variantId: variantId || null };
}

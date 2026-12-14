import "server-only";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "../db";
import { categories, products, vendors } from "../db/schema";
import { cached } from "./cache";
import { compareNow, dealLabel, onDeal, priceNow } from "./deal-sql";

export const getCategories = cache(() => cached("categories", 300, () =>
  db.select({
    id: categories.id, parentId: categories.parentId, name: categories.name, slug: categories.slug,
    description: categories.description, imageKey: categories.imageKey, sortOrder: categories.sortOrder, active: categories.active,
  }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sortOrder), asc(categories.name)),
));

/** A category plus all of its descendants. */
export function categoryTree(all: { id: string; parentId: string | null }[], rootId: string) {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const c of all) if (c.parentId === ids[i] && !ids.includes(c.id)) ids.push(c.id);
  }
  return ids;
}

export type ProductQuery = {
  q?: string; categoryIds?: string[]; vendorId?: string; deals?: boolean; featured?: boolean; sale?: boolean;
  min?: number; max?: number; sort?: string; page?: number; limit?: number;
};

export const cardFields = {
  id: products.id, name: products.name, slug: products.slug, priceCents: priceNow,
  compareAtCents: compareNow, dealLabel, images: products.images, stock: products.stock,
  ratingSum: products.ratingSum, ratingCount: products.ratingCount, soldCount: products.soldCount,
  optionNames: products.optionNames,
};
export type ProductCardData = {
  id: string; name: string; slug: string; priceCents: number; compareAtCents: number | null; images: string[];
  stock: number; ratingSum: number; ratingCount: number; soldCount: number; dealLabel: string | null;
  optionNames: string[];
};

export async function findProducts(query: ProductQuery) {
  const where: SQL[] = [eq(products.status, "active"), eq(vendors.status, "active")];
  if (query.categoryIds) where.push(inArray(products.categoryId, query.categoryIds));
  if (query.vendorId) where.push(eq(products.vendorId, query.vendorId));
  if (query.featured) where.push(eq(products.featured, true));
  if (query.deals) where.push(sql`${compareNow} > ${priceNow}`);
  if (query.sale) where.push(onDeal);
  if (query.min) where.push(sql`${priceNow} >= ${query.min}`);
  if (query.max) where.push(sql`${priceNow} <= ${query.max}`);
  const q = query.q?.trim().slice(0, 100);
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    where.push(sql`(to_tsvector('english', ${products.name} || ' ' || coalesce(${products.brand}, '') || ' ' || ${products.description}) @@ websearch_to_tsquery('english', ${q}) or ${products.name} ilike ${like})`);
  }
  const sorts: Record<string, SQL[]> = {
    price_asc: [asc(priceNow)],
    price_desc: [desc(priceNow)],
    newest: [desc(products.createdAt)],
    popular: [desc(products.soldCount), desc(products.featured), desc(products.createdAt)],
  };
  const order = sorts[query.sort ?? ""] ?? sorts.popular;

  const limit = query.limit ?? 24;
  const page = Math.min(Math.max(1, Math.floor(query.page || 1)), 500);
  const rows = await db
    .select({ ...cardFields, total: sql<string>`count(*) over()` })
    .from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(...where))
    .orderBy(...order, asc(products.id))
    .limit(limit)
    .offset((page - 1) * limit);
  const total = Number(rows[0]?.total ?? 0);
  return { items: rows as ProductCardData[], total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** The same search through Redis. Free-text searches are not cached, so nobody can fill Redis with them. */
export const cachedProducts = (query: ProductQuery) =>
  query.q ? findProducts(query) : cached(`products:${JSON.stringify(query)}`, 60, () => findProducts(query));

/** Active products for the given ids, in the order given. */
export async function productsByIds(ids: string[]): Promise<ProductCardData[]> {
  if (ids.length === 0) return [];
  const rows = await db.select(cardFields).from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId))
    .where(and(inArray(products.id, ids), eq(products.status, "active"), eq(vendors.status, "active")));
  const byId = new Map(rows.map((r) => [r.id, r as ProductCardData]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * "Customers also liked": items bought or wishlisted alongside this one, topped up with
 * popular items from the same and neighbouring categories while there is little history.
 */
export async function alsoLiked(productId: string, categoryId: string, limit = 12) {
  const related = await db.execute<{ id: string }>(sql`
    select id from (
      select b.product_id as id from order_items a
        join order_items b on b.order_id = a.order_id and b.product_id <> a.product_id
        join orders o on o.id = a.order_id and o.status in ('paid', 'processing', 'completed')
        where a.product_id = ${productId}
      union all
      select w2.product_id from wishlist w1
        join wishlist w2 on w2.user_id = w1.user_id and w2.product_id <> w1.product_id
        where w1.product_id = ${productId}
    ) t where id is not null group by id order by count(*) desc limit ${limit}`);
  const picked = await productsByIds(related.map((r) => r.id));

  const all = await getCategories();
  const parent = all.find((c) => c.id === categoryId)?.parentId;
  const pools: (string[] | undefined)[] = [[categoryId], parent ? categoryTree(all, parent) : undefined, undefined];
  const seen = new Set([productId, ...picked.map((p) => p.id)]);
  for (const categoryIds of pools) {
    if (picked.length >= limit) break;
    const { items } = await findProducts({ categoryIds, limit: limit + seen.size });
    for (const item of items) {
      if (picked.length < limit && !seen.has(item.id)) { picked.push(item); seen.add(item.id); }
    }
  }
  return picked;
}

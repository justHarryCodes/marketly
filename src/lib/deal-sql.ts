import { sql, type SQL } from "drizzle-orm";

// One definition of "the price right now", used by listings, the product page, the cart and checkout.
// The column names are written out so the sub-queries always point at the outer products row.
const live = sql.raw(`from deal_items di join deals d on d.id = di.deal_id
  where di.product_id = "products"."id" and d.active and now() between d.starts_at and d.ends_at`);

/** The lowest live sale price, never higher than the normal price (LEAST ignores nulls). */
export const priceNow: SQL<number> = sql<number>`least((select min(di.price_cents) ${live}), "products"."price_cents")`;

/** The struck-through price: the normal price while a sale price applies. */
export const compareNow: SQL<number | null> = sql<number | null>`case when ${priceNow} < "products"."price_cents"
  then greatest("products"."compare_at_cents", "products"."price_cents") else "products"."compare_at_cents" end`;

export const dealLabel: SQL<string | null> = sql<string | null>`(select d.label ${live} order by di.price_cents nulls last limit 1)`;
export const dealEndsAt: SQL<string | null> = sql<string | null>`(select d.ends_at::text ${live} order by di.price_cents nulls last limit 1)`;
export const onDeal: SQL = sql`exists (select 1 ${live})`;

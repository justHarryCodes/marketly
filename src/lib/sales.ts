import "server-only";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "../db";
import { dealItems, deals } from "../db/schema";

/** The sale running now that ends soonest, if it has any products. */
export const liveSale = cache(async () => {
  const now = new Date();
  const [sale] = await db.select().from(deals)
    .where(and(eq(deals.active, true), lte(deals.startsAt, now), gte(deals.endsAt, now), sql`exists (select 1 from ${dealItems} where ${dealItems.dealId} = ${deals.id})`))
    .orderBy(asc(deals.endsAt)).limit(1);
  return sale ?? null;
});

// A clearly named sample Black Friday sale so the tag can be seen. Does nothing if a sale exists.
import "./load-env";
import { count, eq, sql } from "drizzle-orm";
import { db } from "../src/db";
import { dealItems, deals, products } from "../src/db/schema";

const [existing] = await db.select({ n: count() }).from(deals);
if (existing.n === 0) {
  const [sale] = await db.insert(deals)
    .values({ name: "Sample Black Friday", startsAt: new Date(Date.now() - 3600_000), endsAt: new Date(Date.now() + 7 * 86_400_000) })
    .returning();
  const picked = await db.select({ id: products.id, price: products.priceCents }).from(products)
    .where(eq(products.status, "active")).orderBy(sql`random()`).limit(16);
  await db.insert(dealItems).values(picked.map((p) => ({ dealId: sale.id, productId: p.id, priceCents: Math.round(p.price * 0.8) })));
  console.log("Sample sale added (ends in 7 days).");
} else console.log("A sale already exists; nothing added.");
process.exit(0);

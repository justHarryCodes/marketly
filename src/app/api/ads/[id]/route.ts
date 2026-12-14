import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ads, products } from "@/db/schema";
import { limitByIp } from "@/lib/request";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const go = (location: string) => new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });

/** Counts an ad click, then sends the shopper on. The destination comes from our database, never from the URL. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return go("/");
  const [row] = await db.select({ href: ads.href, slug: products.slug }).from(ads)
    .leftJoin(products, eq(products.id, ads.productId)).where(eq(ads.id, id));
  if (!row) return go("/");
  try {
    await limitByIp(`ad:${id}`, 5, 600); // repeat clicks do not inflate the numbers
    await db.update(ads).set({ clicks: sql`${ads.clicks} + 1` }).where(eq(ads.id, id));
  } catch {
    /* over the limit: redirect without counting */
  }
  return go(row.slug ? `/p/${row.slug}` : row.href);
}

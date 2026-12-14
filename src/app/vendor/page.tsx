import { and, count, eq, inArray, lte, sql } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Stat } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orders, products } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { money } from "@/lib/money";
import { vendorBalance } from "@/lib/orders";

export default async function VendorHome() {
  const { vendor } = await requireVendor();
  const mine = eq(products.vendorId, vendor.id);
  const [[sales], [toShip], [live], [low], balance] = await Promise.all([
    db.select({ total: sql<string>`coalesce(sum(${fulfillments.subtotalCents}),0)`, n: count() }).from(fulfillments)
      .innerJoin(orders, eq(orders.id, fulfillments.orderId))
      .where(and(eq(fulfillments.vendorId, vendor.id), inArray(orders.status, ["paid", "processing", "completed"]))),
    db.select({ n: count() }).from(fulfillments).innerJoin(orders, eq(orders.id, fulfillments.orderId))
      .where(and(eq(fulfillments.vendorId, vendor.id), inArray(fulfillments.status, ["pending", "processing"]), inArray(orders.status, ["paid", "processing"]))),
    db.select({ n: count() }).from(products).where(and(mine, eq(products.status, "active"))),
    db.select({ n: count() }).from(products).where(and(mine, eq(products.status, "active"), lte(products.stock, 3))),
    vendorBalance(vendor.id),
  ]);
  return (
    <>
      <PageHead title={vendor.name} sub="Your store at a glance">
        <Link href={`/store/${vendor.slug}`} className="btn-outline">View storefront</Link>
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Sales" value={money(Number(sales.total))} hint={`${sales.n} paid shipments`} />
        <Stat label="To ship" value={toShip.n} href="/vendor/orders" />
        <Stat label="Available balance" value={money(balance)} hint="Released on delivery" href="/vendor/payouts" />
        <Stat label="Live products" value={live.n} href="/vendor/products" />
        <Stat label="Low stock" value={low.n} hint="3 or fewer left" href="/vendor/products" />
      </div>
    </>
  );
}

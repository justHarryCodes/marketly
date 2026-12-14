import { and, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Stat, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { fulfillments, orderItems, orders, products, users, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

const PAID = ["paid", "processing", "completed"] as const;

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  await requireStaff();
  const since = new Date(Date.now() - 13 * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const [[all], [commission], daily, [customers], [sellers], recent, top, low] = await Promise.all([
    db.select({ revenue: sql<string>`coalesce(sum(${orders.totalCents}),0)`, n: count() }).from(orders).where(inArray(orders.status, [...PAID])),
    db.select({ total: sql<string>`coalesce(sum(${fulfillments.commissionCents}),0)` }).from(fulfillments)
      .innerJoin(orders, eq(orders.id, fulfillments.orderId)).where(inArray(orders.status, [...PAID])),
    db.select({ day: sql<string>`to_char(${orders.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, total: sql<string>`sum(${orders.totalCents})` })
      .from(orders).where(and(inArray(orders.status, [...PAID]), gte(orders.createdAt, since))).groupBy(sql`1`),
    db.select({ n: count() }).from(users).where(eq(users.role, "customer")),
    db.select({ n: count() }).from(vendors).where(eq(vendors.status, "active")),
    db.select().from(orders).orderBy(desc(orders.createdAt)).limit(8),
    db.select({ name: orderItems.name, units: sql<string>`sum(${orderItems.quantity})` }).from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId)).where(inArray(orders.status, [...PAID]))
      .groupBy(orderItems.name).orderBy(sql`2 desc`).limit(5),
    db.select().from(products).where(and(eq(products.status, "active"), lte(products.stock, 3))).limit(6),
  ]);
  const byDay = new Map(daily.map((d) => [d.day, Number(d.total)]));
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { day, total: byDay.get(day) ?? 0 };
  });
  const max = Math.max(1, ...days.map((d) => d.total));
  const revenue = Number(all.revenue);

  return (
    <>
      <PageHead title="Dashboard">{(await searchParams).denied && <p className="text-sm text-red-700">That page is for admins only.</p>}</PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Revenue" value={money(revenue)} />
        <Stat label="Commission" value={money(Number(commission.total))} />
        <Stat label="Paid orders" value={all.n} href="/admin/orders" />
        <Stat label="Average order" value={money(all.n ? Math.round(revenue / all.n) : 0)} />
        <Stat label="Customers" value={customers.n} href="/admin/customers" />
        <Stat label="Active sellers" value={sellers.n} href="/admin/vendors" />
      </div>
      <section className="card mt-4">
        <h2>Sales, last 14 days</h2>
        <svg viewBox="0 0 560 170" className="mt-3 max-h-64 w-full" role="img" aria-label="Daily sales for the last 14 days">
          {days.map((d, i) => {
            const h = Math.round((d.total / max) * 125);
            return (
              <g key={d.day}>
                <rect x={i * 40 + 6} y={145 - h} width={28} height={Math.max(h, 2)} rx={4} fill={d.total ? "#c8102e" : "#e5e5e5"}><title>{`${d.day}: ${money(d.total)}`}</title></rect>
                <text x={i * 40 + 20} y={163} textAnchor="middle" fontSize="10" fill="#636363">{d.day.slice(8)}</text>
              </g>
            );
          })}
          <text x="6" y="10" fontSize="10" fill="#636363">{`Peak ${money(max === 1 ? 0 : max)}`}</text>
        </svg>
      </section>
      <div className="mt-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div>
          <h2 className="mb-2">Recent orders</h2>
          <Table head={["Order", "Customer", "Date", "Total", "Status"]} empty={!recent.length}>
            {recent.map((o) => (
              <tr key={o.id}><td><Link className="link" href={`/admin/orders/${o.id}`}>{o.number}</Link></td><td>{o.shipping.fullName}</td><td>{fmtDate(o.createdAt)}</td><td>{money(o.totalCents, o.currency)}</td><td><Status value={o.status} /></td></tr>
            ))}
          </Table>
        </div>
        <div className="grid content-start gap-4">
          <section className="card text-sm"><h2 className="mb-2">Best sellers</h2>{top.length ? top.map((t) => <p key={t.name} className="flex justify-between gap-3 py-1"><span>{t.name}</span><b>{t.units}</b></p>) : <p className="text-muted">No sales yet.</p>}</section>
          <section className="card text-sm"><h2 className="mb-2">Low stock</h2>{low.length ? low.map((p) => <p key={p.id} className="flex justify-between gap-3 py-1"><Link href={`/admin/products/${p.id}`}>{p.name}</Link><b>{p.stock}</b></p>) : <p className="text-muted">All stocked.</p>}</section>
        </div>
      </div>
    </>
  );
}

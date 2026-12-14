import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Pagination, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { orders, orderStatus } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate, label } from "@/lib/util";

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requireStaff();
  const params = await searchParams;
  const where: SQL[] = [];
  const status = orderStatus.enumValues.find((s) => s === params.status);
  if (status) where.push(eq(orders.status, status));
  if (params.q) {
    const like = `%${params.q.replace(/[\\%_]/g, "\\$&")}%`;
    where.push(or(ilike(orders.number, like), ilike(orders.email, like))!);
  }
  const page = Math.max(1, Number(params.page) || 1);
  const rows = await db.select({ o: orders, total: sql<string>`count(*) over()` }).from(orders)
    .where(and(...where)).orderBy(desc(orders.createdAt)).limit(30).offset((page - 1) * 30);
  return (
    <>
      <PageHead title="Orders"><a href="/api/admin/export/orders" className="btn-outline">Export CSV</a></PageHead>
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={params.q} placeholder="Order number or email" aria-label="Search orders" className="input max-w-72" />
        <select name="status" defaultValue={params.status ?? ""} aria-label="Status" className="input w-48">
          <option value="">All statuses</option>
          {orderStatus.enumValues.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <button className="btn-dark">Filter</button>
      </form>
      <Table head={["Order", "Customer", "Date", "Total", "Status"]} empty={!rows.length}>
        {rows.map(({ o }) => (
          <tr key={o.id}>
            <td><Link className="link" href={`/admin/orders/${o.id}`}>{o.number}</Link>{o.adminNote && <span title={o.adminNote}> 📝</span>}</td>
            <td>{o.shipping.fullName}<p className="text-xs text-muted">{o.email}{!o.userId && " · guest"}</p></td>
            <td>{fmtDate(o.createdAt)}</td><td>{money(o.totalCents, o.currency)}</td><td><Status value={o.status} /></td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} pages={Math.ceil(Number(rows[0]?.total ?? 0) / 30)} path="/admin/orders" params={params} />
    </>
  );
}

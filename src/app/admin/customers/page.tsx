import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Pagination, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { orders, users } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireStaff();
  const params = await searchParams;
  const where: SQL[] = [inArray(users.role, ["customer", "vendor"])];
  if (params.q) {
    const like = `%${params.q.replace(/[\\%_]/g, "\\$&")}%`;
    where.push(or(ilike(users.email, like), ilike(users.name, like), sql`${params.q.toLowerCase()} = any(${users.tags})`)!);
  }
  const page = Math.max(1, Number(params.page) || 1);
  const rows = await db.select({
    u: users, n: count(orders.id), spent: sql<string>`coalesce(sum(${orders.totalCents}),0)`, total: sql<string>`count(*) over()`,
  }).from(users)
    .leftJoin(orders, and(eq(orders.userId, users.id), inArray(orders.status, ["paid", "processing", "completed"])))
    .where(and(...where)).groupBy(users.id).orderBy(desc(users.createdAt)).limit(30).offset((page - 1) * 30);
  return (
    <>
      <PageHead title="Customers" />
      <form className="mb-3 flex gap-2"><input name="q" defaultValue={params.q} placeholder="Name, email or tag" aria-label="Search customers" className="input max-w-72" /><button className="btn-dark">Search</button></form>
      <Table head={["Customer", "Orders", "Lifetime value", "Joined", "Tags", "Status"]} empty={!rows.length}>
        {rows.map(({ u, n, spent }) => (
          <tr key={u.id}>
            <td><Link className="link" href={`/admin/customers/${u.id}`}>{u.name}</Link><p className="text-xs text-muted">{u.email}</p></td>
            <td>{n}</td><td>{money(Number(spent))}</td><td>{fmtDate(u.createdAt)}</td><td>{u.tags.join(", ")}</td><td><Status value={u.status} /></td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} pages={Math.ceil(Number(rows[0]?.total ?? 0) / 30)} path="/admin/customers" params={params} />
    </>
  );
}

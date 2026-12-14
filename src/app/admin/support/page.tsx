import { desc, sql } from "drizzle-orm";
import Link from "next/link";
import { PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/util";

export default async function Support() {
  await requireStaff();
  const list = await db.select().from(tickets).orderBy(sql`(${tickets.status} = 'closed')`, desc(tickets.updatedAt)).limit(200);
  return (
    <>
      <PageHead title="Support inbox" />
      <Table head={["Subject", "From", "Updated", "Status"]} empty={!list.length}>
        {list.map((t) => <tr key={t.id}><td><Link className="link" href={`/admin/support/${t.id}`}>{t.subject}</Link></td><td>{t.name} · {t.email}</td><td>{fmtDate(t.updatedAt)}</td><td><Status value={t.status} /></td></tr>)}
      </Table>
    </>
  );
}

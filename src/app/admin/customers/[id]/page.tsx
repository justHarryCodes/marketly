import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { updateCustomer } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Status, Table, TextArea } from "@/components/ui";
import { db } from "@/db";
import { customerNotes, orders, tickets, users } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user) notFound();
  const [history, notes, support] = await Promise.all([
    db.select().from(orders).where(eq(orders.userId, id)).orderBy(desc(orders.createdAt)).limit(50),
    db.select().from(customerNotes).where(eq(customerNotes.userId, id)).orderBy(desc(customerNotes.createdAt)),
    db.select().from(tickets).where(eq(tickets.userId, id)).orderBy(desc(tickets.createdAt)),
  ]);
  return (
    <>
      <PageHead title={user.name} sub={`${user.email} · ${user.role} · joined ${fmtDate(user.createdAt)} · last sign-in ${fmtDate(user.lastLoginAt)}`}><Status value={user.status} /></PageHead>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="grid content-start gap-4">
          <h2>Orders</h2>
          <Table head={["Order", "Date", "Total", "Status"]} empty={!history.length}>
            {history.map((o) => <tr key={o.id}><td><Link className="link" href={`/admin/orders/${o.id}`}>{o.number}</Link></td><td>{fmtDate(o.createdAt)}</td><td>{money(o.totalCents, o.currency)}</td><td><Status value={o.status} /></td></tr>)}
          </Table>
          <h2>Support tickets</h2>
          <Table head={["Subject", "Date", "Status"]} empty={!support.length}>
            {support.map((t) => <tr key={t.id}><td><Link className="link" href={`/admin/support/${t.id}`}>{t.subject}</Link></td><td>{fmtDate(t.createdAt)}</td><td><Status value={t.status} /></td></tr>)}
          </Table>
        </div>
        <div className="grid content-start gap-3">
          <ActionForm action={updateCustomer} className="card grid gap-2">
            <input type="hidden" name="id" value={user.id} />
            <Field label="Tags (comma separated)" name="tags" defaultValue={user.tags.join(", ")} />
            <SubmitButton name="intent" value="tags" className="btn-outline">Save tags</SubmitButton>
            {user.status === "active"
              ? <SubmitButton name="intent" value="suspend" className="btn-danger" confirm="Suspend this account and sign it out?">Suspend account</SubmitButton>
              : <SubmitButton name="intent" value="activate">Reactivate account</SubmitButton>}
          </ActionForm>
          <ActionForm key={notes.length} action={updateCustomer} className="card grid gap-2">
            <input type="hidden" name="id" value={user.id} />
            <TextArea label="Add a note" name="note" rows={3} />
            <SubmitButton name="intent" value="note">Add note</SubmitButton>
          </ActionForm>
          {notes.map((n) => <div key={n.id} className="card text-sm">{n.body}<p className="text-xs text-muted">{fmtDate(n.createdAt)}</p></div>)}
        </div>
      </div>
    </>
  );
}

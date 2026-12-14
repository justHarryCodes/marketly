import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { replyTicket } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PageHead, Select, Status, TextArea } from "@/components/ui";
import { db } from "@/db";
import { ticketMessages, tickets } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/util";

export default async function Ticket({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!ticket) notFound();
  const thread = await db.select().from(ticketMessages).where(eq(ticketMessages.ticketId, id)).orderBy(asc(ticketMessages.createdAt));
  return (
    <div className="max-w-2xl">
      <PageHead title={ticket.subject} sub={`${ticket.name} · ${ticket.email}`}><Status value={ticket.status} /></PageHead>
      <div className="grid gap-2">
        {thread.map((m) => (
          <div key={m.id} className={`card text-sm ${m.fromStaff ? "ml-8 bg-brand-soft" : "mr-8"}`}>
            <p className="whitespace-pre-line">{m.body}</p><p className="mt-1 text-xs text-muted">{m.fromStaff ? "Staff" : ticket.name} · {fmtDate(m.createdAt)}</p>
          </div>
        ))}
      </div>
      <ActionForm key={thread.length} action={replyTicket} className="card mt-4 grid gap-3">
        <input type="hidden" name="id" value={ticket.id} />
        <TextArea label="Reply (emailed to the customer)" name="body" />
        <Select label="Set status" name="status" defaultValue="pending"><option value="open">Open</option><option value="pending">Pending</option><option value="closed">Closed</option></Select>
        <SubmitButton>Send</SubmitButton>
      </ActionForm>
    </div>
  );
}

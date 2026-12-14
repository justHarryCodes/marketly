import { asc, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { replyToTicket } from "@/actions/shop";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Empty, PageHead, TextArea } from "@/components/ui";
import { db } from "@/db";
import { ticketMessages, tickets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/util";

export const metadata = { title: "Inbox" };

export default async function Inbox() {
  const user = await requireUser("/account/inbox");
  const threads = await db.select().from(tickets).where(eq(tickets.userId, user.id)).orderBy(desc(tickets.updatedAt)).limit(50);
  const messages = threads.length
    ? await db.select().from(ticketMessages).where(inArray(ticketMessages.ticketId, threads.map((t) => t.id))).orderBy(asc(ticketMessages.createdAt))
    : [];
  return (
    <>
      <PageHead title="Inbox" sub="Your conversations with support"><Link href="/help" className="btn-primary btn-sm">New message</Link></PageHead>
      {!threads.length && <Empty title="No messages yet">Send us a message from the help centre and replies appear here.</Empty>}
      <div className="grid grid-cols-1 gap-1">
        {threads.map((t) => {
          const thread = messages.filter((m) => m.ticketId === t.id);
          const replied = t.status !== "closed" && thread.at(-1)?.fromStaff;
          return (
            <details key={t.id} className="bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                {t.subject}
                {replied && <span className="ml-2 bg-brand px-1.5 text-xs text-white">New reply</span>}
                <span className="block text-xs font-normal text-muted">{fmtDate(t.updatedAt)}{t.status === "closed" && " · closed"}</span>
              </summary>
              <ul className="my-3 grid gap-2">
                {thread.map((m) => (
                  <li key={m.id} className={`max-w-[85%] p-2 text-sm whitespace-pre-line ${m.fromStaff ? "bg-brand-soft" : "justify-self-end bg-neutral-100"}`}>
                    <b className="block text-xs">{m.fromStaff ? "Support" : "You"} · {fmtDate(m.createdAt)}</b>{m.body}
                  </li>
                ))}
              </ul>
              <ActionForm action={replyToTicket} className="grid gap-2">
                <input type="hidden" name="id" value={t.id} />
                <TextArea label="Reply" name="body" required maxLength={3000} rows={3} />
                <SubmitButton>Send reply</SubmitButton>
              </ActionForm>
            </details>
          );
        })}
      </div>
    </>
  );
}

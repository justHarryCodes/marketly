import { asc, count, desc, eq, isNotNull } from "drizzle-orm";
import Link from "next/link";
import { deleteQuestion, saveQuestion, saveQuizSettings, updateLead } from "@/actions/growth-admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Check, Field, PageHead, Stat, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { leadQuestions, leads } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDate, label } from "@/lib/util";

const STATUSES = ["new", "contacted", "converted", "closed"];

function QuestionForm({ q }: { q?: typeof leadQuestions.$inferSelect }) {
  return (
    <ActionForm action={saveQuestion} className="grid gap-2 sm:grid-cols-2">
      {q && <input type="hidden" name="id" value={q.id} />}
      <Field label="Question" name="prompt" required defaultValue={q?.prompt} />
      <Field label="Answers (comma separated, 2 to 6)" name="options" required defaultValue={q?.options.join(", ")} />
      <Field label="Order" name="sortOrder" type="number" defaultValue={q?.sortOrder ?? 3} />
      <Check label="Active" name="active" defaultChecked={q?.active ?? true} />
      <SubmitButton className="btn-primary sm:col-span-2">{q ? "Save question" : "Add question"}</SubmitButton>
    </ActionForm>
  );
}

export default async function Leads({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireStaff();
  const { status } = await searchParams;
  const filter = status && STATUSES.includes(status) ? eq(leads.status, status) : undefined;
  const [list, questions, config, [all], [verified], [converted]] = await Promise.all([
    db.select().from(leads).where(filter).orderBy(desc(leads.createdAt)).limit(200),
    db.select().from(leadQuestions).orderBy(asc(leadQuestions.sortOrder)),
    getSettings(),
    db.select({ n: count() }).from(leads),
    db.select({ n: count() }).from(leads).where(isNotNull(leads.verifiedAt)),
    db.select({ n: count() }).from(leads).where(eq(leads.status, "converted")),
  ]);
  return (
    <>
      <PageHead title="Leads" sub="From the savings questions on the store">
        {user.role === "admin" && <a href="/api/admin/export/leads" className="btn-outline">Export CSV</a>}
      </PageHead>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Captured" value={all.n} />
        <Stat label="Email confirmed" value={verified.n} />
        <Stat label="Bought" value={converted.n} />
      </div>
      <nav className="mb-2 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/leads" className="link">All</Link>
        {STATUSES.map((s) => <Link key={s} href={`/admin/leads?status=${s}`} className="link">{label(s)}</Link>)}
      </nav>
      <Table head={["Email", "Wants", "Answers", "Voucher", "Status and note"]} empty={!list.length}>
        {list.map((l) => (
          <tr key={l.id}>
            <td>{l.email}<span className="block text-xs text-muted">{fmtDate(l.createdAt)} · {l.verifiedAt ? "confirmed" : "not confirmed"}</span></td>
            <td>{l.perk === "delivery" ? "Cheaper delivery" : "Money off"}<span className="block text-xs text-muted">{l.interest ?? "—"}</span></td>
            <td className="text-xs">{l.answers.map((a) => <span key={a.question} className="block"><span className="text-muted">{a.question}</span> {a.answer}</span>)}</td>
            <td className="text-xs">{l.couponCode ?? "—"}</td>
            <td>
              <Status value={l.status} />
              <form action={updateLead} className="mt-1 flex flex-wrap gap-1">
                <input type="hidden" name="id" value={l.id} />
                <select name="status" defaultValue={l.status} aria-label="Status" className="input w-32">{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                <input name="note" defaultValue={l.note ?? ""} placeholder="Note" aria-label="Note" maxLength={500} className="input w-40" />
                <SubmitButton className="btn-outline btn-sm">Save</SubmitButton>
              </form>
            </td>
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-2">Questions</h2>
      <p className="mb-2 text-sm text-muted">Visitors are always asked what they want to pay less for and what they are shopping for. These follow.</p>
      <div className="grid gap-3">
        {questions.map((q) => (
          <details key={q.id} className="card">
            <summary className="cursor-pointer font-semibold">{q.prompt}{!q.active && <span className="text-xs font-normal text-muted"> · off</span>}</summary>
            <div className="mt-3"><QuestionForm q={q} />
              <form action={deleteQuestion} className="mt-2"><input type="hidden" name="id" value={q.id} /><SubmitButton className="btn-danger btn-sm" confirm="Delete question?">Delete</SubmitButton></form>
            </div>
          </details>
        ))}
        <details className="card"><summary className="link cursor-pointer">Add a question</summary><div className="mt-3"><QuestionForm /></div></details>
      </div>

      {user.role === "admin" && (
        <>
          <h2 className="mt-8 mb-2">Popup and reward</h2>
          <ActionForm action={saveQuizSettings} className="card grid max-w-xl gap-2 sm:grid-cols-3">
            <Field label="Percent off reward" name="percent" type="number" min={1} max={50} defaultValue={config.leadPercent} />
            <Field label="Minimum spend" name="minSpend" inputMode="decimal" defaultValue={config.leadMinSpendCents / 100} />
            <Field label="Voucher lasts (days)" name="days" type="number" min={1} max={90} defaultValue={config.leadVoucherDays} />
            <div className="sm:col-span-3"><Check label="Open the questions for new visitors" name="popup" defaultChecked={config.leadPopup} /></div>
            <SubmitButton className="btn-primary sm:col-span-3">Save</SubmitButton>
          </ActionForm>
        </>
      )}
    </>
  );
}

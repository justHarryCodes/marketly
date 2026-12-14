import { desc, sql } from "drizzle-orm";
import { reviewApplication } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Check, Empty, PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { vendorApplications } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/util";

export default async function Applications() {
  await requireStaff();
  const list = await db.select().from(vendorApplications)
    .orderBy(sql`(${vendorApplications.status} = 'pending') desc`, desc(vendorApplications.createdAt)).limit(100);
  return (
    <>
      <PageHead title="Seller applications" sub="Approval sends a single-use invitation. Nobody can open a seller account without one." />
      {!list.length && <Empty title="No applications yet" />}
      <div className="grid gap-3">
        {list.map((a) => (
          <article key={a.id} className="card text-sm">
            <div className="flex flex-wrap justify-between gap-2"><h3>{a.businessName} <span className="font-normal text-muted">· {a.sector} · {a.country}</span></h3><Status value={a.status} /></div>
            <p className="mt-1">{a.contactName} · {a.email} · {a.phone} · applied {fmtDate(a.createdAt)}</p>
            {(a.website || a.registrationNumber) && <p className="text-muted">{a.website} {a.registrationNumber && `· Reg. ${a.registrationNumber}`}</p>}
            <p className="mt-2 whitespace-pre-line">{a.description}</p>
            {a.reviewNote && <p className="mt-2 text-muted">Note: {a.reviewNote}</p>}
            {a.status !== "rejected" && (
              <ActionForm action={reviewApplication} className="mt-3 flex flex-wrap items-center gap-3">
                <input type="hidden" name="id" value={a.id} />
                {a.status === "pending" ? (
                  <>
                    <Check label="Require ID verification" name="requiresKyc" />
                    <input name="note" placeholder="Internal note" aria-label="Internal note" className="input max-w-60" />
                    <SubmitButton name="decision" value="approve">Approve and invite</SubmitButton>
                    <SubmitButton name="decision" value="reject" className="btn-danger" confirm={`Reject ${a.businessName}?`}>Reject</SubmitButton>
                  </>
                ) : <SubmitButton name="decision" value="reinvite" className="btn-outline btn-sm">Send a new invitation</SubmitButton>}
              </ActionForm>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

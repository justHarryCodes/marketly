import { count, desc, isNotNull, sql } from "drizzle-orm";
import { handleDeletion, saveLegal } from "@/actions/growth-admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { deletionRequests, newsletter } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getSettings, SETTING_DEFAULTS } from "@/lib/settings";
import { fmtDate } from "@/lib/util";

export default async function PrivacyRequests() {
  await requireAdmin();
  const [list, [gone], config] = await Promise.all([
    db.select().from(deletionRequests).orderBy(sql`${deletionRequests.status} <> 'pending'`, desc(deletionRequests.createdAt)).limit(100),
    db.select({ n: count() }).from(newsletter).where(isNotNull(newsletter.unsubscribedAt)),
    getSettings(),
  ]);
  const company = config.legalCompany === config.storeName ? SETTING_DEFAULTS.legal_company : config.legalCompany;
  return (
    <>
      <PageHead title="Privacy requests" sub={`${gone.n} unsubscribed · complete deletion requests within 30 days`} />
      <div className="mb-6 grid gap-3">
        {!list.length && <p className="card text-sm">No deletion requests.</p>}
        {list.map((r) => (
          <section key={r.id} className="card text-sm">
            <p><b>{r.email}</b> <Status value={r.status} /> <span className="text-muted">{fmtDate(r.createdAt)}</span></p>
            {r.details && <p className="text-muted">{r.details}</p>}
            {r.status === "pending" && (
              <ActionForm action={handleDeletion} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton name="decision" value="erase" className="btn-danger btn-sm" confirm="Delete this person's data? This cannot be undone.">Delete their data</SubmitButton>
                <SubmitButton name="decision" value="reject" className="btn-outline btn-sm">Close without deleting</SubmitButton>
              </ActionForm>
            )}
          </section>
        ))}
      </div>
      <h2 className="mb-2">Business details for Terms and Privacy</h2>
      <ActionForm action={saveLegal} className="card grid max-w-xl gap-2">
        <Field label="Registered business name" name="company" defaultValue={company} />
        <Field label="Business address (also shown in campaign emails)" name="address" defaultValue={config.legalAddress} />
        <Field label="Country whose law applies" name="country" defaultValue={config.legalCountry} />
        <SubmitButton>Save</SubmitButton>
      </ActionForm>
    </>
  );
}

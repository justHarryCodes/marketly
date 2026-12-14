import { and, count, desc, eq, isNotNull, sql, sum } from "drizzle-orm";
import { resolvePayoutRequest, reviewAffiliate, saveAffiliateRate, saveAffiliateSettings } from "@/actions/growth-admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { affiliateLedger, affiliatePayouts, affiliates, orders, users } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { money } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { fmtDate } from "@/lib/util";

export default async function Affiliates() {
  const user = await requireStaff();
  const admin = user.role === "admin";
  const [config, list, balances, sales, payouts] = await Promise.all([
    getSettings(),
    db.select({ a: affiliates, name: users.name, email: users.email }).from(affiliates).innerJoin(users, eq(users.id, affiliates.userId))
      .orderBy(sql`${affiliates.status} <> 'pending'`, desc(affiliates.createdAt)).limit(200),
    db.select({ id: affiliateLedger.affiliateId, total: sum(affiliateLedger.amountCents) }).from(affiliateLedger).groupBy(affiliateLedger.affiliateId),
    db.select({ id: orders.affiliateId, n: count(), total: sum(orders.totalCents) }).from(orders)
      .where(and(isNotNull(orders.affiliateId), isNotNull(orders.paidAt))).groupBy(orders.affiliateId),
    db.select({ p: affiliatePayouts, a: affiliates, name: users.name }).from(affiliatePayouts)
      .innerJoin(affiliates, eq(affiliates.id, affiliatePayouts.affiliateId)).innerJoin(users, eq(users.id, affiliates.userId))
      .where(eq(affiliatePayouts.status, "requested")),
  ]);
  return (
    <>
      <PageHead title="Affiliates" sub="Commission comes out of the marketplace's share, never the seller's" />
      {admin && (
        <ActionForm action={saveAffiliateSettings} className="card mb-4 grid max-w-xl gap-2 sm:grid-cols-2">
          <Field label="Default rate % (max 30)" name="rate" inputMode="decimal" defaultValue={config.affiliateBps / 100} />
          <Field label="Minimum payout" name="minPayout" inputMode="decimal" defaultValue={config.affiliateMinPayoutCents / 100} />
          <SubmitButton className="btn-primary sm:col-span-2">Save</SubmitButton>
        </ActionForm>
      )}
      {admin && payouts.length > 0 && (
        <>
          <h2 className="mb-2">Payouts to send</h2>
          <div className="mb-4 grid gap-3">
            {payouts.map(({ p, a, name }) => (
              <ActionForm key={p.id} action={resolvePayoutRequest} className="card grid gap-2 text-sm">
                <input type="hidden" name="id" value={p.id} />
                <p><b>{name}</b> · {money(p.amountCents)} · {fmtDate(p.createdAt)}</p>
                <p className="whitespace-pre-wrap text-muted">{a.payoutDetails ? decrypt(a.payoutDetails) : "No bank details"}</p>
                <Field label="Bank transfer reference" name="reference" />
                <div className="flex gap-2">
                  <SubmitButton name="decision" value="paid" className="btn-primary btn-sm" confirm="Record as paid? Send the transfer first.">Mark paid</SubmitButton>
                  <SubmitButton name="decision" value="rejected" className="btn-danger btn-sm">Reject</SubmitButton>
                </div>
              </ActionForm>
            ))}
          </div>
        </>
      )}
      <Table head={["Affiliate", "Application", "Clicks", "Orders", "Balance", "Status", ""]} empty={!list.length}>
        {list.map(({ a, name, email }) => {
          const sold = sales.find((s) => s.id === a.id);
          return (
            <tr key={a.id}>
              <td>{name}<span className="block text-xs text-muted">{email} · {a.code}</span></td>
              <td className="max-w-xs text-xs"><b>{a.channel}</b><span className="block text-muted">{a.about}</span></td>
              <td>{a.clicks}</td>
              <td>{sold?.n ?? 0}<span className="block text-xs text-muted">{money(Number(sold?.total ?? 0))}</span></td>
              <td>{money(Number(balances.find((b) => b.id === a.id)?.total ?? 0))}</td>
              <td><Status value={a.status} /></td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {(["approved", "rejected", "suspended"] as const)
                    .filter((s) => s !== a.status && (s === "rejected" ? a.status === "pending" : s === "suspended" ? a.status === "approved" : true))
                    .map((s) => (
                      <form key={s} action={reviewAffiliate}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={s} />
                        <SubmitButton className={s === "approved" ? "btn-primary btn-sm" : "btn-outline btn-sm"}>{s === "approved" ? "Approve" : s === "rejected" ? "Reject" : "Suspend"}</SubmitButton>
                      </form>
                    ))}
                </div>
                {admin && (
                  <form action={saveAffiliateRate} className="mt-1 flex gap-1">
                    <input type="hidden" name="id" value={a.id} />
                    <input name="rate" inputMode="decimal" defaultValue={a.commissionBps === null ? "" : a.commissionBps / 100} placeholder="Own %" aria-label="Own commission rate" className="input w-20" />
                    <SubmitButton className="btn-outline btn-sm">Set</SubmitButton>
                  </form>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

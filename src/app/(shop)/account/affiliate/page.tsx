import { count, desc, eq, and, isNotNull, sum } from "drizzle-orm";
import Link from "next/link";
import { applyAffiliate, requestPayout, saveAffiliateBank } from "@/actions/growth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { ShareLinks } from "@/components/share";
import { Field, PageHead, Stat, Status, Table, TextArea } from "@/components/ui";
import { VerifyEmail } from "@/components/verify-email";
import { db } from "@/db";
import { affiliateLedger, affiliatePayouts, affiliates, orders } from "@/db/schema";
import { affiliateBalance } from "@/lib/affiliates";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { money } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { fmtDate, label } from "@/lib/util";

export const metadata = { title: "Affiliate" };

export default async function AffiliateDashboard() {
  const user = await requireUser("/account/affiliate");
  const [config, [mine]] = await Promise.all([
    getSettings(),
    db.select().from(affiliates).where(eq(affiliates.userId, user.id)),
  ]);

  if (user.role !== "customer") return <><PageHead title="Affiliate" /><p className="card text-sm">The programme is for customer accounts.</p></>;

  if (!mine || mine.status === "rejected") {
    return (
      <>
        <PageHead title="Become an affiliate" sub={`Earn up to ${config.affiliateBps / 100}% by sharing products`} />
        {mine && <p className="mb-2 bg-amber-50 p-3 text-sm">Your last application was not approved. You can apply again.</p>}
        {!user.emailVerifiedAt ? <VerifyEmail email={user.email} /> : (
          <ActionForm action={applyAffiliate} className="grid max-w-md gap-3 bg-white p-3">
            <Field label="Where will you share?" name="channel" required minLength={3} maxLength={200} placeholder="Instagram handle, website, WhatsApp group" />
            <TextArea label="Tell us about your audience" name="about" required minLength={20} maxLength={1000} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="agree" required className="mt-0.5 size-4 accent-brand" /><span>I accept the <Link href="/terms#affiliates" className="link">affiliate rules</Link> and will say that my links earn me money.</span></label>
            <SubmitButton>Send application</SubmitButton>
          </ActionForm>
        )}
      </>
    );
  }
  if (mine.status !== "approved") {
    return <><PageHead title="Affiliate" /><p className="card text-sm">{mine.status === "pending" ? "Your application is being reviewed. We will email you." : "Your affiliate account is suspended. Contact support."}</p></>;
  }

  const paid = and(eq(orders.affiliateId, mine.id), isNotNull(orders.paidAt));
  const [balance, [sales], [earned], history, payouts] = await Promise.all([
    affiliateBalance(mine.id),
    db.select({ n: count() }).from(orders).where(paid),
    db.select({ total: sum(affiliateLedger.amountCents) }).from(affiliateLedger)
      .where(and(eq(affiliateLedger.affiliateId, mine.id), eq(affiliateLedger.kind, "commission"))),
    db.select().from(affiliateLedger).where(eq(affiliateLedger.affiliateId, mine.id)).orderBy(desc(affiliateLedger.createdAt)).limit(30),
    db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, mine.id)).orderBy(desc(affiliatePayouts.createdAt)).limit(10),
  ]);
  const link = `${env.appUrl}/r/${mine.code}`;
  return (
    <div className="grid grid-cols-1 gap-1">
      <PageHead title="Affiliate" sub={`Your code: ${mine.code}`} />
      <div className="grid grid-cols-2 gap-1 lg:grid-cols-4">
        <Stat label="Clicks" value={mine.clicks} />
        <Stat label="Paid orders" value={sales.n} />
        <Stat label="Earned" value={money(Number(earned.total ?? 0))} hint="After delivery" />
        <Stat label="Available" value={money(balance)} />
      </div>
      <section className="bg-white p-3 text-sm">
        <p className="font-semibold">Your store link</p>
        <p className="mb-2 break-all text-muted">{link}</p>
        <ShareLinks url={link} text="Shop with my link" />
        <p className="mt-2 text-muted">To share one item, open it and use “Share and earn”. <Link href="/deals" className="link">Pick a deal</Link></p>
      </section>
      <section className="bg-white p-3">
        <h2 className="text-base">Payouts</h2>
        <ActionForm action={saveAffiliateBank} className="mt-2 grid max-w-md gap-2">
          <TextArea label={mine.payoutDetails ? "Replace bank details (saved, hidden)" : "Bank name, account name and number"} name="details" required minLength={10} maxLength={300} rows={2} />
          <Field label="Your password" name="current" type="password" required autoComplete="current-password" />
          <SubmitButton className="btn-outline">Save bank details</SubmitButton>
        </ActionForm>
        <ActionForm action={requestPayout} className="mt-3 grid max-w-md gap-2">
          <SubmitButton>Request payout of {money(balance)}</SubmitButton>
          <p className="text-xs text-muted">Minimum {money(config.affiliateMinPayoutCents)}.</p>
        </ActionForm>
        {payouts.length > 0 && (
          <ul className="mt-2 text-sm">{payouts.map((p) => <li key={p.id} className="flex justify-between border-t border-line py-1"><span>{fmtDate(p.createdAt)} · {money(p.amountCents)}</span><Status value={p.status} /></li>)}</ul>
        )}
      </section>
      <Table head={["Date", "Type", "Amount"]} empty={!history.length}>
        {history.map((h) => <tr key={h.id}><td>{fmtDate(h.createdAt)}</td><td>{label(h.kind)}</td><td>{money(h.amountCents)}</td></tr>)}
      </Table>
    </div>
  );
}

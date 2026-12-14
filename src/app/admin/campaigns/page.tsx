import { and, asc, count, desc, eq, isNotNull, sql, sum } from "drizzle-orm";
import { campaignAction, saveCampaign } from "@/actions/growth-admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, PageHead, Select, Status, TextArea } from "@/components/ui";
import { db } from "@/db";
import { campaigns, campaignSends, categories, orders, products } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { audienceSize, SEGMENTS } from "@/lib/campaigns";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

type Choice = { value: string; name: string };

function CampaignForm({ c, segments, items }: { c?: typeof campaigns.$inferSelect; segments: Choice[]; items: Choice[] }) {
  return (
    <ActionForm action={saveCampaign} className="grid gap-2 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Campaign name (internal)" name="name" required defaultValue={c?.name} />
      <Select label="Audience" name="segment" defaultValue={c?.segment ?? "all"}>{segments.map((s) => <option key={s.value} value={s.value}>{s.name}</option>)}</Select>
      <Field label="Email subject" name="subject" required maxLength={120} defaultValue={c?.subject} />
      <Field label="Headline" name="heading" required maxLength={120} defaultValue={c?.heading} />
      <TextArea label="Message" name="body" required minLength={10} maxLength={3000} defaultValue={c?.body} className="sm:col-span-2" />
      <Field label="Coupon code (optional)" name="couponCode" defaultValue={c?.couponCode ?? ""} />
      <label className="field"><span>Products to feature (up to 8; hold Ctrl)</span>
        <select name="productIds" multiple size={6} defaultValue={c?.productIds ?? []} className="input">{items.map((p) => <option key={p.value} value={p.value}>{p.name}</option>)}</select>
      </label>
      <SubmitButton className="btn-primary sm:col-span-2">{c ? "Save draft" : "Create draft"}</SubmitButton>
    </ActionForm>
  );
}

export default async function Campaigns() {
  const user = await requireStaff();
  const [list, cats, items, results, sales] = await Promise.all([
    db.select().from(campaigns).orderBy(desc(campaigns.createdAt)).limit(50),
    db.select().from(categories).where(eq(categories.active, true)).orderBy(asc(categories.name)),
    db.select({ value: products.id, name: products.name }).from(products).where(eq(products.status, "active")).orderBy(desc(products.soldCount), asc(products.name)).limit(300),
    db.select({ id: campaignSends.campaignId, status: campaignSends.status, n: count() }).from(campaignSends).groupBy(campaignSends.campaignId, campaignSends.status),
    db.select({ id: orders.campaignId, n: count(), total: sum(orders.totalCents) }).from(orders)
      .where(and(isNotNull(orders.campaignId), isNotNull(orders.paidAt), sql`${orders.status} <> 'refunded'`)).groupBy(orders.campaignId),
  ]);
  const segments = [
    ...Object.entries(SEGMENTS).map(([value, name]) => ({ value, name })),
    ...cats.filter((c) => !c.parentId).map((c) => ({ value: `interest:${c.slug}`, name: `Interested in ${c.name}` })),
  ];
  const sizes = new Map(await Promise.all(
    [...new Set(list.filter((c) => c.status === "draft").map((c) => c.segment))].map(async (s) => [s, await audienceSize(s)] as const),
  ));
  const total = await audienceSize("all");
  return (
    <>
      <PageHead title="Email campaigns" sub={`${total} confirmed subscribers · ${process.env.RESEND_API_KEY ? "sending through Resend" : "Resend is not set up"}`} />
      <details className="card mb-4" open={!list.length}><summary className="link cursor-pointer">New campaign</summary><div className="mt-3"><CampaignForm segments={segments} items={items} /></div></details>
      <div className="grid gap-3">
        {list.map((c) => {
          const n = (status: string) => results.find((r) => r.id === c.id && r.status === status)?.n ?? 0;
          const sold = sales.find((s) => s.id === c.id);
          return (
            <section key={c.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><b>{c.name}</b> <Status value={c.status} /><p className="text-xs text-muted">{c.subject} · {segments.find((s) => s.value === c.segment)?.name ?? c.segment} · {fmtDate(c.sentAt ?? c.createdAt)}</p></div>
                {c.status !== "draft" && (
                  <p className="text-sm">{n("sent")} sent · {n("failed")} failed · {n("pending")} waiting · {c.clicks} clicks · <b>{sold?.n ?? 0} orders, {money(Number(sold?.total ?? 0))}</b></p>
                )}
              </div>
              <ActionForm action={campaignAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={c.id} />
                <SubmitButton name="intent" value="test" className="btn-outline btn-sm">Send test to me</SubmitButton>
                {c.status === "draft" && user.role === "admin" && <SubmitButton name="intent" value="send" className="btn-primary btn-sm" confirm={`Email ${sizes.get(c.segment) ?? 0} people now? This cannot be undone.`}>Send to {sizes.get(c.segment) ?? 0}</SubmitButton>}
                {c.status === "sending" && user.role === "admin" && <SubmitButton name="intent" value="continue" className="btn-primary btn-sm">Send waiting now</SubmitButton>}
                {c.status === "draft" && <SubmitButton name="intent" value="delete" className="btn-danger btn-sm" confirm="Delete this draft?">Delete</SubmitButton>}
              </ActionForm>
              {c.status === "draft" && <details className="mt-2"><summary className="link cursor-pointer text-sm">Edit</summary><div className="mt-3"><CampaignForm c={c} segments={segments} items={items} /></div></details>}
            </section>
          );
        })}
      </div>
    </>
  );
}

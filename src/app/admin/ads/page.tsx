import { asc, desc, eq } from "drizzle-orm";
import { deleteAd, saveAd, toggleAd } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Check, Field, PageHead, Select, Stat, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { ads, products } from "@/db/schema";
import { AD_SLOTS, SLOT_KEYS, type AdSlot } from "@/lib/ad-slots";
import { requireStaff } from "@/lib/auth";
import { fmtDate, mediaUrl } from "@/lib/util";

export const metadata = { title: "Ads" };

type Ad = typeof ads.$inferSelect;

const state = (a: Ad, now: Date) =>
  !a.active ? "off" : a.startsAt && a.startsAt > now ? "pending" : a.endsAt && a.endsAt < now ? "closed" : "active";
const ctr = (clicks: number, views: number) => (views ? `${((clicks / views) * 100).toFixed(1)}%` : "—");
const dateValue = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? "";

function AdForm({ ad, slug }: { ad?: Ad; slug?: string }) {
  return (
    <ActionForm action={saveAd} className="grid gap-3 sm:grid-cols-2">
      {ad && <input type="hidden" name="id" value={ad.id} />}
      <Field label="Campaign name" name="name" required maxLength={80} defaultValue={ad?.name} />
      <Select label="Where it shows" name="slot" defaultValue={ad?.slot ?? "home_tiles"}>
        <optgroup label="Banner ads">{SLOT_KEYS.filter((k) => AD_SLOTS[k].kind === "banner").map((k) => <option key={k} value={k}>{AD_SLOTS[k].label}</option>)}</optgroup>
        <optgroup label="Promoted products">{SLOT_KEYS.filter((k) => AD_SLOTS[k].kind === "product").map((k) => <option key={k} value={k}>{AD_SLOTS[k].label}</option>)}</optgroup>
      </Select>
      <Field label="Product to promote" name="product" list="ad-products" defaultValue={slug} hint="Only for promoted product slots." className="sm:col-span-2" />
      <Field label="Headline (banners)" name="title" maxLength={90} defaultValue={ad?.title} />
      <Field label="Small text (banners)" name="subtitle" maxLength={160} defaultValue={ad?.subtitle} />
      <Field label="Button text" name="ctaLabel" maxLength={24} defaultValue={ad?.ctaLabel ?? "Shop now"} />
      <Field label="Link (banners)" name="href" defaultValue={ad?.href} placeholder="/deals" />
      <label className="field sm:col-span-2">
        <span>Banner picture (optional)</span>
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="input" />
        {ad?.imageKey && <span className="hint">A picture is saved. Choose a new one to replace it.</span>}
      </label>
      <Field label="Starts (optional)" name="startsAt" type="date" defaultValue={dateValue(ad?.startsAt)} />
      <Field label="Ends (optional)" name="endsAt" type="date" defaultValue={dateValue(ad?.endsAt)} />
      <Field label="Priority (0 to 100)" name="priority" type="number" min={0} max={100} defaultValue={ad?.priority ?? 0} hint="Higher shows first. Equal ones take turns." />
      <Check label="Switched on" name="active" defaultChecked={ad?.active ?? true} />
      <SubmitButton className="btn-primary sm:col-span-2">{ad ? "Save changes" : "Create campaign"}</SubmitButton>
    </ActionForm>
  );
}

export default async function AdsPage() {
  await requireStaff();
  const [rows, catalogue] = await Promise.all([
    db.select({ ad: ads, slug: products.slug, product: products.name }).from(ads)
      .leftJoin(products, eq(products.id, ads.productId)).orderBy(desc(ads.createdAt)),
    db.select({ slug: products.slug, name: products.name }).from(products).where(eq(products.status, "active")).orderBy(asc(products.name)).limit(1000),
  ]);
  const now = new Date();
  const live = rows.filter((r) => state(r.ad, now) === "active");
  const views = rows.reduce((n, r) => n + r.ad.impressions, 0);
  const clicks = rows.reduce((n, r) => n + r.ad.clicks, 0);
  return (
    <>
      <PageHead title="Ads" sub="Banners and promoted products across the store" />
      <datalist id="ad-products">{catalogue.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</datalist>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Live campaigns" value={live.length} />
        <Stat label="Times shown" value={views} />
        <Stat label="Clicks" value={clicks} />
        <Stat label="Click rate" value={ctr(clicks, views)} />
      </div>

      <details className="card mb-6" open={!rows.length}>
        <summary className="link cursor-pointer">New campaign</summary>
        <div className="mt-3"><AdForm /></div>
      </details>

      <h2 className="mb-2">Campaigns</h2>
      <div className="mb-6 grid gap-2">
        {rows.map(({ ad, slug, product }) => (
          <details key={ad.id} className="card">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3">
              {ad.imageKey && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(ad.imageKey)} alt="" className="size-12 object-cover" />
              )}
              <span className="min-w-0 flex-1">
                <b>{ad.name}</b>
                <span className="block text-xs text-muted">{AD_SLOTS[ad.slot as AdSlot]?.label ?? ad.slot}{product && ` · ${product}`} · {ad.startsAt || ad.endsAt ? `${fmtDate(ad.startsAt)} to ${fmtDate(ad.endsAt)}` : "no end date"}</span>
              </span>
              <span className="text-xs">{ad.impressions} shown · {ad.clicks} clicks · {ctr(ad.clicks, ad.impressions)}</span>
              <Status value={state(ad, now)} />
            </summary>
            <div className="mt-3"><AdForm ad={ad} slug={slug ?? undefined} /></div>
            <div className="mt-3 flex gap-2">
              <form action={toggleAd}><input type="hidden" name="id" value={ad.id} /><SubmitButton className="btn-outline btn-sm">{ad.active ? "Pause" : "Resume"}</SubmitButton></form>
              <form action={deleteAd}><input type="hidden" name="id" value={ad.id} /><SubmitButton className="btn-danger btn-sm" confirm="Delete this campaign and its numbers?">Delete</SubmitButton></form>
            </div>
          </details>
        ))}
        {!rows.length && <p className="text-sm text-muted">No campaigns yet.</p>}
      </div>

      <h2 className="mb-2">Ad slots</h2>
      <Table head={["Slot", "Where it shows", "Type", "Live now"]}>
        {SLOT_KEYS.map((k) => (
          <tr key={k}>
            <td><b>{AD_SLOTS[k].label}</b></td><td>{AD_SLOTS[k].where}</td>
            <td>{AD_SLOTS[k].kind === "banner" ? "Banner" : "Product"}</td><td>{live.filter((r) => r.ad.slot === k).length}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

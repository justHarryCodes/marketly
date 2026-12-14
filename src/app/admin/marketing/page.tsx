import { asc, count, desc } from "drizzle-orm";
import { deleteBanner, saveBanner, saveCoupon, toggleCoupon, toggleCouponListing } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Check, Field, PageHead, Select, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { banners, coupons, newsletter } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

function BannerForm({ b }: { b?: typeof banners.$inferSelect }) {
  return (
    <ActionForm action={saveBanner} className="grid gap-2 sm:grid-cols-2">
      {b && <input type="hidden" name="id" value={b.id} />}
      <Field label="Title" name="title" required defaultValue={b?.title} />
      <Field label="Eyebrow" name="eyebrow" defaultValue={b?.eyebrow} />
      <Field label="Subtitle" name="subtitle" defaultValue={b?.subtitle} />
      <Field label="Button text" name="ctaLabel" required defaultValue={b?.ctaLabel ?? "Shop now"} />
      <Field label="Link (path)" name="href" required defaultValue={b?.href ?? "/deals"} />
      <Select label="Placement" name="placement" defaultValue={b?.placement ?? "hero"}><option value="hero">Hero slider</option><option value="promo">Promo card</option></Select>
      <Field label="Sort order" name="sortOrder" type="number" defaultValue={b?.sortOrder ?? 0} />
      <label className="field"><span>Image</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="input" /></label>
      <Check label="Active" name="active" defaultChecked={b?.active ?? true} />
      <SubmitButton className="btn-primary sm:col-span-2">{b ? "Save banner" : "Add banner"}</SubmitButton>
    </ActionForm>
  );
}

export default async function Marketing() {
  await requireStaff();
  const [codes, slides, [subs]] = await Promise.all([
    db.select().from(coupons).orderBy(desc(coupons.createdAt)),
    db.select().from(banners).orderBy(asc(banners.sortOrder)),
    db.select({ n: count() }).from(newsletter),
  ]);
  return (
    <>
      <PageHead title="Marketing" sub={`${subs.n} newsletter subscribers`} />
      <h2 className="mb-2">Coupons</h2>
      <ActionForm action={saveCoupon} className="card mb-3 grid gap-2 sm:grid-cols-3">
        <Field label="Code" name="code" required />
        <Select label="Type" name="kind"><option value="percent">Percent off</option><option value="amount">Amount off</option><option value="shipping">Free delivery</option></Select>
        <Field label="Value (percent or amount)" name="value" inputMode="decimal" />
        <Field label="Minimum spend" name="minSpend" inputMode="decimal" defaultValue="0" />
        <Field label="Maximum uses" name="maxUses" type="number" min={1} />
        <Field label="Expires" name="expiresAt" type="date" />
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="isPublic" className="size-4 accent-brand" /> Show in every customer&apos;s Vouchers page</label>
        <SubmitButton className="btn-primary sm:col-span-3">Create coupon</SubmitButton>
      </ActionForm>
      <Table head={["Code", "Discount", "Min spend", "Used", "Expires", "Status", ""]} empty={!codes.length}>
        {codes.map((c) => (
          <tr key={c.id}>
            <td><b>{c.code}</b>{c.isPublic && <span className="block text-xs text-muted">In Vouchers</span>}</td><td>{c.kind === "percent" ? `${c.value}%` : c.kind === "amount" ? money(c.value) : "Free delivery"}</td>
            <td>{money(c.minSpendCents)}</td><td>{c.usedCount}{c.maxUses ? ` / ${c.maxUses}` : ""}</td><td>{fmtDate(c.expiresAt)}</td>
            <td><Status value={c.active ? "active" : "off"} /></td>
            <td className="flex gap-1"><form action={toggleCoupon}><input type="hidden" name="id" value={c.id} /><SubmitButton className="btn-outline btn-sm">{c.active ? "Disable" : "Enable"}</SubmitButton></form><form action={toggleCouponListing}><input type="hidden" name="id" value={c.id} /><SubmitButton className="btn-outline btn-sm">{c.isPublic ? "Unlist" : "List"}</SubmitButton></form></td>
          </tr>
        ))}
      </Table>
      <h2 className="mt-8 mb-2">Home page banners</h2>
      <div className="grid gap-3">
        {slides.map((b) => (
          <details key={b.id} className="card">
            <summary className="cursor-pointer font-semibold">{b.title} <span className="text-xs font-normal text-muted">· {b.placement}{!b.active && " · hidden"}</span></summary>
            <div className="mt-3"><BannerForm b={b} />
              <form action={deleteBanner} className="mt-2"><input type="hidden" name="id" value={b.id} /><SubmitButton className="btn-danger btn-sm" confirm="Delete banner?">Delete</SubmitButton></form>
            </div>
          </details>
        ))}
        <details className="card"><summary className="link cursor-pointer">Add a banner</summary><div className="mt-3"><BannerForm /></div></details>
      </div>
    </>
  );
}

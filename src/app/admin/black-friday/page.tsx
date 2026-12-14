import { asc, desc, eq } from "drizzle-orm";
import { addDealCategory, addDealProduct, deleteDeal, removeDealProduct, saveDeal } from "@/actions/admin";
import { DealTag } from "@/components/deal-tag";
import { ActionForm, SubmitButton } from "@/components/forms";
import { categoryOptions } from "@/components/product-form";
import { Check, Field, PageHead, Select, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { categories, dealItems, deals, products } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { money } from "@/lib/money";
import { fmtDate } from "@/lib/util";

export const metadata = { title: "Black Friday" };

const local = (d?: Date) => d?.toISOString().slice(0, 16) ?? "";

function DealForm({ deal }: { deal?: typeof deals.$inferSelect }) {
  return (
    <ActionForm action={saveDeal} className="grid gap-3 sm:grid-cols-2">
      {deal && <input type="hidden" name="id" value={deal.id} />}
      <Field label="Sale name" name="name" required maxLength={80} defaultValue={deal?.name} placeholder="Black Friday 2027" />
      <Field label="Text on the product tag" name="label" required maxLength={24} defaultValue={deal?.label ?? "Black Friday"} />
      <Field label="Starts (UTC)" name="startsAt" type="datetime-local" required defaultValue={local(deal?.startsAt)} />
      <Field label="Ends (UTC)" name="endsAt" type="datetime-local" required defaultValue={local(deal?.endsAt)} />
      <Check label="Switched on" name="active" defaultChecked={deal?.active ?? true} />
      <SubmitButton className="btn-primary sm:col-span-2">{deal ? "Save sale" : "Create sale"}</SubmitButton>
    </ActionForm>
  );
}

export default async function BlackFridayAdmin() {
  await requireAdmin();
  const [list, items, catalogue, allCategories] = await Promise.all([
    db.select().from(deals).orderBy(desc(deals.startsAt)),
    db.select({ item: dealItems, name: products.name, normal: products.priceCents }).from(dealItems)
      .innerJoin(products, eq(products.id, dealItems.productId)).orderBy(asc(products.name)),
    db.select({ slug: products.slug, name: products.name }).from(products).where(eq(products.status, "active")).orderBy(asc(products.name)).limit(1000),
    db.select().from(categories).orderBy(asc(categories.sortOrder)),
  ]);
  const now = new Date();
  return (
    <>
      <PageHead title="Black Friday" sub="Shortlist products, set sale prices and choose when they run"><DealTag label="Black Friday" className="text-sm" /></PageHead>
      <p className="card mb-4 text-sm">Shortlisted products show the tag only while the sale is running. A sale price is charged at checkout and sellers earn on that price. Prices go back to normal when the sale ends.</p>
      <datalist id="deal-products">{catalogue.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</datalist>
      <details className="card mb-6" open={!list.length}>
        <summary className="link cursor-pointer">New sale</summary>
        <div className="mt-3"><DealForm /></div>
      </details>
      <div className="grid gap-3">
        {list.map((d) => {
          const mine = items.filter((i) => i.item.dealId === d.id);
          const state = !d.active ? "off" : d.startsAt > now ? "pending" : d.endsAt < now ? "closed" : "active";
          return (
            <details key={d.id} className="card" open={state === "active"}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1"><b>{d.name}</b><span className="block text-xs text-muted">{fmtDate(d.startsAt)} to {fmtDate(d.endsAt)} · {mine.length} products</span></span>
                <Status value={state} />
              </summary>
              <div className="mt-4 grid gap-4">
                <ActionForm action={addDealProduct} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                  <input type="hidden" name="dealId" value={d.id} />
                  <Field label="Add a product" name="product" required list="deal-products" />
                  <Field label="Sale price" name="price" inputMode="decimal" />
                  <Field label="or % off" name="off" type="number" min={1} max={90} />
                  <SubmitButton>Add</SubmitButton>
                </ActionForm>
                <ActionForm action={addDealCategory} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
                  <input type="hidden" name="dealId" value={d.id} />
                  <Select label="Add a whole category" name="categoryId">{categoryOptions(allCategories)}</Select>
                  <Field label="% off" name="off" type="number" min={1} max={90} required />
                  <SubmitButton className="btn-dark">Add category</SubmitButton>
                </ActionForm>
                <Table head={["Product", "Normal", "Sale", ""]} empty={!mine.length}>
                  {mine.map(({ item, name, normal }) => (
                    <tr key={item.productId}>
                      <td>{name}</td><td>{money(normal)}</td><td>{item.priceCents ? money(item.priceCents) : "Tag only"}</td>
                      <td><form action={removeDealProduct}><input type="hidden" name="dealId" value={d.id} /><input type="hidden" name="productId" value={item.productId} /><SubmitButton className="btn-outline btn-sm">Remove</SubmitButton></form></td>
                    </tr>
                  ))}
                </Table>
                <details><summary className="link cursor-pointer text-sm">Edit dates and name</summary><div className="mt-3"><DealForm deal={d} /></div></details>
                <form action={deleteDeal}><input type="hidden" name="id" value={d.id} /><SubmitButton className="btn-danger btn-sm" confirm="Delete this sale?">Delete sale</SubmitButton></form>
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}

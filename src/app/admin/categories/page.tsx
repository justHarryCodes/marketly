import { asc, count, eq } from "drizzle-orm";
import Link from "next/link";
import { deleteCategory, saveCategory } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { categoryOptions } from "@/components/product-form";
import { Check, Field, PageHead, Select, Status, Table, TextArea } from "@/components/ui";
import { db } from "@/db";
import { categories, products } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { mediaUrl } from "@/lib/util";

export default async function AdminCategories({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string }> }) {
  await requireStaff();
  const { edit, saved } = await searchParams;
  const list = await db.select({ c: categories, n: count(products.id) }).from(categories)
    .leftJoin(products, eq(products.categoryId, categories.id)).groupBy(categories.id).orderBy(asc(categories.sortOrder), asc(categories.name));
  const all = list.map((r) => r.c);
  const current = all.find((c) => c.id === edit);
  return (
    <>
      <PageHead title="Categories" sub="Add any sector. New top-level categories appear in the store menu at once.">
        {saved && <p className="text-sm text-green-700">Saved.</p>}
      </PageHead>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="order-last min-w-0 xl:order-first">
          <Table head={["", "Name", "Parent", "Products", "Status", ""]} empty={!list.length}>
            {list.map(({ c, n }) => (
              <tr key={c.id}>
                <td>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(c.imageKey)} alt="" className="size-10 max-w-none object-contain" /></td>
                <td><b>{c.name}</b></td><td>{all.find((p) => p.id === c.parentId)?.name ?? "—"}</td><td>{n}</td>
                <td><Status value={c.active ? "active" : "hidden"} /></td>
                <td><Link href={`?edit=${c.id}`} className="link">Edit</Link></td>
              </tr>
            ))}
          </Table>
        </div>
        <div className="grid content-start gap-3">
          <ActionForm key={current?.id ?? `new-${list.length}`} action={saveCategory} className="card grid gap-3">
            <h2>{current ? `Edit ${current.name}` : "New category"}</h2>
            {current && <input type="hidden" name="id" value={current.id} />}
            <Field label="Name" name="name" required defaultValue={current?.name} />
            <Select label="Parent" name="parentId" defaultValue={current?.parentId ?? ""}>
              <option value="">None (top level)</option>{categoryOptions(all)}
            </Select>
            <TextArea label="Description" name="description" defaultValue={current?.description} rows={2} />
            <Field label="Sort order" name="sortOrder" type="number" min={0} defaultValue={current?.sortOrder ?? 0} />
            <label className="field"><span>Image</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="input" /></label>
            <Check label="Active (visible in store)" name="active" defaultChecked={current?.active ?? true} />
            <SubmitButton>{current ? "Save changes" : "Create category"}</SubmitButton>
            {current && <Link href="/admin/categories" className="btn-outline">Cancel</Link>}
          </ActionForm>
          {current && (
            <ActionForm action={deleteCategory}>
              <input type="hidden" name="id" value={current.id} />
              <SubmitButton className="btn-danger" confirm={`Delete ${current.name}?`}>Delete category</SubmitButton>
            </ActionForm>
          )}
        </div>
      </div>
    </>
  );
}

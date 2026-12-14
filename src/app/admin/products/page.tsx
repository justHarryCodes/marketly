import { and, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { moderateProduct } from "@/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PageHead, Pagination, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { products, productStatus, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { money } from "@/lib/money";
import { label, mediaUrl } from "@/lib/util";

export default async function AdminProducts({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requireStaff();
  const params = await searchParams;
  const where: SQL[] = [];
  const status = productStatus.enumValues.find((s) => s === params.status);
  if (status) where.push(eq(products.status, status));
  if (params.q) where.push(ilike(products.name, `%${params.q.replace(/[\\%_]/g, "\\$&")}%`));
  const page = Math.max(1, Number(params.page) || 1);
  const rows = await db.select({ p: products, vendor: vendors.name, total: sql<string>`count(*) over()` }).from(products)
    .innerJoin(vendors, eq(vendors.id, products.vendorId)).where(and(...where))
    .orderBy(sql`(${products.status} = 'pending') desc`, desc(products.createdAt)).limit(30).offset((page - 1) * 30);
  return (
    <>
      <PageHead title="Products"><Link href="/admin/products/new" className="btn-primary">Add product</Link></PageHead>
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={params.q} placeholder="Product name" aria-label="Search products" className="input max-w-72" />
        <select name="status" defaultValue={params.status ?? ""} aria-label="Status" className="input w-48">
          <option value="">All statuses</option>
          {productStatus.enumValues.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <button className="btn-dark">Filter</button>
      </form>
      <Table head={["", "Product", "Price", "Stock", "Status", "Moderate"]} empty={!rows.length}>
        {rows.map(({ p, vendor }) => (
          <tr key={p.id}>
            <td>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(p.images[0])} alt="" className="size-12 max-w-none object-contain" /></td>
            <td><Link href={`/admin/products/${p.id}`} className="link">{p.name}</Link><p className="text-xs text-muted">{vendor}</p></td>
            <td>{money(p.priceCents)}</td><td>{p.stock}</td><td><Status value={p.status} />{p.featured && " ⭐"}</td>
            <td>
              <ActionForm action={moderateProduct} className="flex flex-wrap gap-1">
                <input type="hidden" name="id" value={p.id} />
                {p.status !== "active" && <SubmitButton name="decision" value="approve" className="btn-primary btn-sm">Approve</SubmitButton>}
                {p.status === "pending" && <SubmitButton name="decision" value="reject" className="btn-danger btn-sm">Reject</SubmitButton>}
                {p.status === "active" && <SubmitButton name="decision" value={p.featured ? "unfeature" : "feature"} className="btn-outline btn-sm">{p.featured ? "Unfeature" : "Feature"}</SubmitButton>}
                {p.status === "active" && <SubmitButton name="decision" value="archive" className="btn-danger btn-sm">Archive</SubmitButton>}
              </ActionForm>
            </td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} pages={Math.ceil(Number(rows[0]?.total ?? 0) / 30)} path="/admin/products" params={params} />
    </>
  );
}

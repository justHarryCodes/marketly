import { asc, eq } from "drizzle-orm";
import { adminSaveProduct } from "@/actions/admin";
import { ProductForm } from "@/components/product-form";
import { Empty, PageHead } from "@/components/ui";
import { db } from "@/db";
import { categories, vendors } from "@/db/schema";
import { requireStaff } from "@/lib/auth";

export default async function NewProduct() {
  await requireStaff();
  const [sellers, cats] = await Promise.all([
    db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(eq(vendors.status, "active")).orderBy(asc(vendors.name)),
    db.select().from(categories).orderBy(asc(categories.sortOrder)),
  ]);
  return (
    <>
      <PageHead title="Add product" />
      {sellers.length ? <ProductForm action={adminSaveProduct} categories={cats} vendorOptions={sellers} /> : <Empty title="Approve a seller first" />}
    </>
  );
}

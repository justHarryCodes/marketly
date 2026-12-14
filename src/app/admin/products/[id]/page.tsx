import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminSaveProduct } from "@/actions/admin";
import { ProductForm } from "@/components/product-form";
import { PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { categories, products } from "@/db/schema";
import { requireStaff } from "@/lib/auth";

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [product] = await db.select().from(products).where(eq(products.id, id));
  if (!product) notFound();
  const cats = await db.select().from(categories).orderBy(asc(categories.sortOrder));
  return (
    <>
      <PageHead title="Edit product" sub="Saving publishes the product unless you tick draft."><Status value={product.status} /></PageHead>
      <ProductForm action={adminSaveProduct} product={product} categories={cats} vendorOptions={[]} />
    </>
  );
}

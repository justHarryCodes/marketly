import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { vendorSaveProduct } from "@/actions/vendor";
import { ProductForm } from "@/components/product-form";
import { PageHead, Status } from "@/components/ui";
import { db } from "@/db";
import { products } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { getCategories } from "@/lib/catalog";

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { vendor } = await requireVendor();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [product] = await db.select().from(products).where(and(eq(products.id, id), eq(products.vendorId, vendor.id)));
  if (!product) notFound();
  return (
    <>
      <PageHead title="Edit product"><Status value={product.status} /></PageHead>
      <ProductForm action={vendorSaveProduct} product={product} categories={await getCategories()} />
    </>
  );
}

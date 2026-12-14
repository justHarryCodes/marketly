import { vendorSaveProduct } from "@/actions/vendor";
import { ProductForm } from "@/components/product-form";
import { PageHead } from "@/components/ui";
import { requireVendor } from "@/lib/auth";
import { getCategories } from "@/lib/catalog";

export default async function NewProduct() {
  await requireVendor();
  return (
    <>
      <PageHead title="Add product" sub="New listings are reviewed before they appear in the store." />
      <ProductForm action={vendorSaveProduct} categories={await getCategories()} />
    </>
  );
}

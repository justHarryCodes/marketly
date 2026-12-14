import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { vendorArchiveProduct } from "@/actions/vendor";
import { SubmitButton } from "@/components/forms";
import { PageHead, Status, Table } from "@/components/ui";
import { db } from "@/db";
import { products } from "@/db/schema";
import { requireVendor } from "@/lib/auth";
import { money } from "@/lib/money";
import { mediaUrl } from "@/lib/util";

export default async function VendorProducts() {
  const { vendor } = await requireVendor();
  const list = await db.select().from(products).where(eq(products.vendorId, vendor.id)).orderBy(desc(products.createdAt)).limit(500);
  return (
    <>
      <PageHead title="Products"><Link href="/vendor/products/new" className="btn-primary">Add product</Link></PageHead>
      <Table head={["", "Product", "Price", "Stock", "Status", ""]} empty={!list.length}>
        {list.map((p) => (
          <tr key={p.id}>
            <td>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(p.images[0])} alt="" className="size-12 object-contain" /></td>
            <td><Link href={`/vendor/products/${p.id}`} className="link">{p.name}</Link>{p.rejectionReason && <p className="text-xs text-red-700">{p.rejectionReason}</p>}</td>
            <td>{money(p.priceCents)}</td><td>{p.stock}</td><td><Status value={p.status} /></td>
            <td>{p.status !== "archived" && (
              <form action={vendorArchiveProduct}><input type="hidden" name="id" value={p.id} /><SubmitButton className="btn-danger btn-sm" confirm="Remove this product from sale?">Archive</SubmitButton></form>
            )}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
